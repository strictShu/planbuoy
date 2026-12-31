package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/knowledge"
	"planbuoy.local/desktop/internal/menu"
	"planbuoy.local/desktop/internal/validation"
)

const reportCSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">`

// The installer publishes this private pointer last, outside the HTML tree.
// Its scope follows the grant incarnation, not the executable's inode.
type reportInstallation struct {
	Scope       string
	Manifest    string
	GeneratedAt string
}

func (s *Store) ArchitectureReports(project string) ArchitectureReportInfo {
	info, _ := s.architectureReport(project, "")
	return info
}

func (s *Store) OpenArchitectureReport(project, kind string) bool {
	switch kind {
	case "product", "tech", "audit":
		_, path := s.architectureReport(project, kind)
		return path != "" && openReportInBrowser(path)
	default:
		return false
	}
}

func (s *Store) architectureReport(project, kind string) (ArchitectureReportInfo, string) {
	var empty ArchitectureReportInfo
	if !validation.ValidProject(project) {
		return empty, ""
	}
	slot, err := s.library().SourceSlot(project)
	if err != nil || slot == "" {
		return empty, ""
	}
	snap, err := s.LoadAfter(0)
	var w menu.State
	if err != nil || json.Unmarshal([]byte(snap.Data), &w) != nil || !w.AllowCLI || !w.AllowTasks {
		return empty, ""
	}
	p := w.Engineering[slot]
	if p.Project != project || p.Threads == nil || !continuity.ValidRelation(&w.Workspace, p) {
		return empty, ""
	}
	// roundSource rechecks library authorization, grant, DB and running binary.
	src := s.roundSource(&w, slot, p)
	if src.scope == "" {
		return empty, ""
	}
	info, path := src.readArchitectureSnapshot(kind)
	version, err := s.repo.Version()
	if err != nil || version != snap.Version || src.watch.changed() {
		return empty, ""
	}
	return info, path
}

func (src roundSource) readArchitectureSnapshot(kind string) (ArchitectureReportInfo, string) {
	var empty ArchitectureReportInfo
	index, ok := src.read("archify", 1024)
	var install reportInstallation
	if !ok || json.Unmarshal(index, &install) != nil || install.Scope != src.scope || !roundHex.MatchString(install.Manifest) {
		return empty, ""
	}
	generated, err := time.Parse(time.RFC3339, install.GeneratedAt)
	if err != nil {
		return empty, ""
	}
	watch := src.watch
	dir := filepath.Join(src.base, "archify-"+src.scope+"-"+roundDigest(install.Manifest, install.GeneratedAt))
	if st := watch.track(dir); !knowledge.PrivateItem(st) || !st.IsDir() {
		return empty, ""
	}
	read := func(name string, limit int64) ([]byte, os.FileInfo) {
		path := filepath.Join(dir, name)
		before := watch.track(path)
		data, st := knowledge.ReadProtected(path, limit)
		if before == nil || !knowledge.PrivateItem(st) || !os.SameFile(before, st) {
			return nil, nil
		}
		return data, st
	}
	raw, st := read("SHA256SUMS", 16384)
	if st == nil || validation.Digest(raw) != install.Manifest || st.ModTime().Unix() != generated.Unix() {
		return empty, ""
	}
	info := ArchitectureReportInfo{GeneratedAt: st.ModTime().UTC().Format(time.RFC3339)}
	if kind == "" {
		return info, ""
	}
	target := kind + "/index.html"
	var selected string
	// Validate the whole linked set on demand. File names come exclusively
	// from the verified manifest, never from a WebView-supplied path.
	seen := map[string]bool{}
	for line := range strings.Lines(string(raw)) {
		sum, name, ok := strings.Cut(strings.TrimSuffix(line, "\n"), "  ")
		if !ok || !roundHex.MatchString(sum) || !filepath.IsLocal(name) || filepath.Clean(name) != name || seen[name] {
			return empty, ""
		}
		seen[name] = true
		switch name {
		case "index.html", "features/tree.html", "product/index.html", "audit/index.html", "tech/index.html",
			"tech/current.architecture.json", "tech/diagnostics.json":
		default:
			if !strings.HasPrefix(name, "licenses/archify/") {
				return empty, ""
			}
		}
		for parent := filepath.Dir(name); parent != "."; parent = filepath.Dir(parent) {
			path := filepath.Join(dir, parent)
			if _, tracked := watch[path]; !tracked {
				if d := watch.track(path); !knowledge.PrivateItem(d) || !d.IsDir() {
					return empty, ""
				}
			}
		}
		data, file := read(name, 8<<20)
		if file == nil || validation.Digest(data) != sum {
			return empty, ""
		}
		if strings.HasSuffix(name, ".html") && !bytes.Contains(data, []byte(reportCSP)) {
			return empty, ""
		}
		if name == target {
			selected = filepath.Join(dir, name)
		}
	}
	if selected == "" || !seen["index.html"] || !seen["product/index.html"] || !seen["tech/index.html"] || !seen["audit/index.html"] {
		return empty, ""
	}
	return info, selected
}
