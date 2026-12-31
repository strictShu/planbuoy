package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/validation"
)

func TestArchitectureReports(t *testing.T) {
	s, req, grant := sourceFixture(t)
	var g struct {
		IDs   [][2]uint64
		State [2]uint64
	}
	raw, err := os.ReadFile(grant)
	var fields map[string]any
	if err != nil || json.Unmarshal(raw, &g) != nil || json.Unmarshal(raw, &fields) != nil {
		t.Fatal("invalid test pairing")
	}
	root, err := os.Stat(req.Root)
	if err != nil {
		t.Fatal(err)
	}
	write := func(path string, data []byte) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	key := roundDigest(req.Root, g.IDs[0], birthTime(root), g.IDs[2])
	fields["key"], fields["exe"], fields["created"] = key, menuBinary(), false
	fields["ids"], fields["state"] = g.IDs, g.State
	write(grant, mapJSON(t, fields))
	project := req.Project
	workspace := map[string]any{
		"allowCLI": true, "allowTasks": true, "projects": []string{project},
		"engineering": map[string]continuity.Project{validation.LookupKey(key): {Project: project, Threads: map[string]string{}}},
		"continuity":  continuity.Selection{Projects: map[string]string{project: "main"}},
		"tasks":       []continuity.Task{{ID: "main", Title: "示例", Date: 1, Project: project, Status: "进行中"}},
	}
	version, err := s.repo.Version()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Save(string(mapJSON(t, workspace)), version); err != nil {
		t.Fatal(err)
	}
	state, err := os.Stat(filepath.Dir(grant))
	if err != nil {
		t.Fatal(err)
	}
	scope := roundDigest("round-v1", roundDigest(g.State, g.IDs[:3], key, false), birthTime(state), project, "main")
	base := filepath.Dir(filepath.Dir(grant))
	pointer := filepath.Join(base, "archify-"+scope+".json")
	stamp := time.Unix(1700000000, 0).UTC()
	generated := stamp.Format(time.RFC3339)
	html := []byte("<html><head>" + reportCSP + "</head><body>sample</body></html>")
	pages := []string{"index.html", "product/index.html", "tech/index.html", "audit/index.html"}
	var sums strings.Builder
	for _, page := range pages {
		sums.WriteString(validation.Digest(html) + "  " + page + "\n")
	}
	digest := validation.Digest([]byte(sums.String()))
	dir := filepath.Join(base, "archify-"+scope+"-"+roundDigest(digest, generated))
	for _, page := range pages {
		write(filepath.Join(dir, page), html)
	}
	manifest := filepath.Join(dir, "SHA256SUMS")
	write(manifest, []byte(sums.String()))
	if err := os.Chtimes(manifest, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	bind := func(owner string) {
		write(pointer, mapJSON(t, map[string]string{"scope": owner, "generatedAt": generated, "manifest": digest}))
	}
	bind("different")
	if s.ArchitectureReports(project).GeneratedAt != "" {
		t.Fatal("wrong scope")
	}
	bind(scope)
	if s.ArchitectureReports(project).GeneratedAt != generated || s.ArchitectureReports("其他项目").GeneratedAt != "" {
		t.Fatal("metadata escaped its pairing or could not load")
	}
	for _, kind := range []string{"product", "tech", "audit"} {
		if _, path := s.architectureReport(project, kind); path != filepath.Join(dir, kind, "index.html") {
			t.Fatalf("wrong target for %s", kind)
		}
	}
	for _, invalid := range []string{"", "../product", "/audit", "https://example.org", "features"} {
		if s.OpenArchitectureReport(project, invalid) {
			t.Fatal("unexpected launch")
		}
	}
	audit := filepath.Join(dir, "audit/index.html")
	write(audit, []byte("modified"))
	if _, path := s.architectureReport(project, "product"); path != "" {
		t.Fatal("accepted tampered linked page")
	}
	if err := os.Remove(audit); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(dir, "index.html"), audit); err != nil {
		t.Fatal(err)
	}
	if _, path := s.architectureReport(project, "audit"); path != "" {
		t.Fatal("accepted symlink")
	}
	write(manifest, []byte("modified"))
	if s.ArchitectureReports(project).GeneratedAt != "" {
		t.Fatal("accepted tampered manifest")
	}
	write(manifest, []byte(sums.String()))
	if err := os.Chtimes(manifest, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(grant); err != nil {
		t.Fatal(err)
	}
	if s.ArchitectureReports(project).GeneratedAt != "" {
		t.Fatal("revoked grant")
	}
}
