package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/knowledge"
	"planbuoy.local/desktop/internal/menu"
	"planbuoy.local/desktop/internal/validation"
)

// Match pb-round's compact UTF-8 JSON, including Python's float spelling.
func roundDigest(parts ...any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if enc.Encode(parts) != nil {
		return ""
	}
	return validation.Digest(bytes.TrimSuffix(buf.Bytes(), []byte("\n")))
}

func birthTime(info os.FileInfo) json.Number {
	t := info.Sys().(*syscall.Stat_t).Birthtimespec
	s := strconv.FormatFloat(float64(t.Sec)+float64(t.Nsec)/1e9, 'f', -1, 64)
	if !strings.Contains(s, ".") {
		s += ".0"
	}
	return json.Number(s)
}

var menuBinary = sync.OnceValue(func() string {
	path, err := os.Executable()
	if err != nil {
		return ""
	}
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := sha256.New()
	if _, err = io.Copy(h, f); err != nil {
		return ""
	}
	return fmt.Sprintf("%x", h.Sum(nil))
})

// Poll only filesystem metadata while the panel is visible. Atomic replacement,
// removal and permission changes invalidate the projection even at the same DB version.
type roundWatch map[string]os.FileInfo

func (watch roundWatch) track(path string) os.FileInfo {
	info, _ := os.Lstat(path)
	watch[path] = info
	return info
}
func (watch roundWatch) changed() bool {
	for path, old := range watch {
		now, _ := os.Lstat(path)
		if old == nil || now == nil {
			if old != now {
				return true
			}
			continue
		}
		if !os.SameFile(old, now) || old.Mode() != now.Mode() || knowledge.PrivateItem(old) != knowledge.PrivateItem(now) ||
			(!old.IsDir() && (old.Size() != now.Size() || !old.ModTime().Equal(now.ModTime()))) {
			return true
		}
	}
	return false
}

var roundHex = regexp.MustCompile("^[a-f0-9]{64}$")

func (s *Store) menuRound(w *menu.State, slot string, p continuity.Project) menu.Round {
	var out menu.Round
	source := s.roundSource(w, slot, p)
	if source.watch != nil {
		out.Changed = source.watch.changed
	}
	if source.scope == "" {
		return out
	}
	path := source.path("round")
	source.watch.track(path)
	raw, st := knowledge.ReadProtected(path, 65536)
	if knowledge.PrivateItem(st) && !source.watch.changed() {
		out.Active = roundTasks(raw, source.scope, w, p, source.main)
	}
	return out
}

type roundSource struct {
	base, scope, main string
	watch             roundWatch
}

func (r roundSource) path(kind string) string {
	return filepath.Join(r.base, kind+"-"+r.scope+".json")
}

// Both projections use the same grant, binary and project incarnation.
func (s *Store) roundSource(w *menu.State, slot string, p continuity.Project) (out roundSource) {
	main := continuity.InProject(&w.Workspace, p, w.Continuity.Projects[p.Project])
	count := 0
	for _, project := range w.Projects {
		if project == p.Project {
			count++
		}
	}
	home, err := os.UserHomeDir()
	if err != nil || main == nil || main.Date <= 0 || count != 1 || !roundHex.MatchString(slot) || s.dir != filepath.Join(home, "Library/Application Support/PlanBuoy Preview 0.9.2") {
		return out
	}
	out.watch = roundWatch{}
	watch := out.watch
	base := filepath.Join(home, "Library/Application Support/PlanBuoy Codex")
	if info := watch.track(base); !knowledge.PrivateItem(info) || !info.IsDir() {
		return out
	}
	// The knowledge binding is a direct locator when present. Older paired
	// projects have only a private grant, indexed by the root path digest.
	var states []string
	if b, e := s.library().ReadBinding(slot, p.Project); e == nil && s.library().Authorized(b, slot) {
		states = []string{validation.Digest([]byte(b.Root))}
	} else {
		entries, _ := os.ReadDir(base)
		for _, entry := range entries {
			if entry.IsDir() && roundHex.MatchString(entry.Name()) {
				states = append(states, entry.Name())
			}
		}
	}
	for _, name := range states {
		state := filepath.Join(base, name)
		info := watch.track(state)
		if !knowledge.PrivateItem(info) || !info.IsDir() {
			continue
		}
		file := filepath.Join(state, "grant.json")
		watch.track(file)
		data, fi := knowledge.ReadProtected(file, 65536)
		var g struct {
			Key, Root, Project, Binary, Exe string
			State                           [2]uint64
			IDs                             [][2]uint64
			Created                         *bool
		}
		if !knowledge.PrivateItem(fi) || json.Unmarshal(data, &g) != nil || validation.LookupKey(g.Key) != slot {
			continue
		}
		exe, e := os.Executable()
		if e != nil || g.Project != p.Project || g.Created == nil || len(g.IDs) != 4 || name != validation.Digest([]byte(g.Root)) ||
			!s.library().Authorized(knowledge.Binding{Root: g.Root, Project: p.Project}, slot) ||
			!knowledge.SameItem(exe, g.IDs[3], false) || g.Exe == "" || g.Exe != menuBinary() {
			return out
		}
		root := watch.track(g.Root)
		watch.track(g.Binary)
		watch.track(s.dir)
		db := filepath.Join(s.dir, "planbuoy.db")
		dbInfo := watch.track(db)
		if root == nil || dbInfo == nil || dbInfo.Mode().Perm()&0022 != 0 || g.Key != roundDigest(g.Root, g.IDs[0], birthTime(root), g.IDs[2]) {
			return out
		}
		project := roundDigest(g.State, g.IDs[:3], g.Key, *g.Created)
		scope := roundDigest("round-v1", project, birthTime(info), p.Project, main.ID)
		out.base, out.scope, out.main = base, scope, main.ID
		return out
	}
	return out
}

var roundPriority = regexp.MustCompile("^P[0-9]$")

type roundData struct {
	Scope   string `json:"scope"`
	Version int64  `json:"version"`
	Items   []struct {
		Priority  string   `json:"priority"`
		Title     string   `json:"title"`
		Path      []string `json:"path"`
		Objective string   `json:"objective,omitempty"`
		Role      string   `json:"role,omitempty"`
		Binding   string   `json:"binding,omitempty"`
	} `json:"items"`
}

func parseRound(raw []byte, scope string) *roundData {
	var data roundData
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if !json.Valid(raw) || decoder.Decode(&data) != nil || data.Scope != scope || data.Version <= 0 || data.Items == nil || len(data.Items) > 32 {
		return nil
	}
	titles, targets := map[string]bool{}, map[string]bool{}
	for _, item := range data.Items {
		if !roundPriority.MatchString(item.Priority) || titles[item.Title] || len(item.Path) != 2 || !validation.SafeLabel(item.Title) || !validation.SafeLabel(item.Path[0]) || !validation.SafeLabel(item.Path[1]) {
			return nil
		}
		titles[item.Title] = true
		if item.Objective == "" && item.Role == "" && item.Binding == "" {
			continue
		}
		if !validation.SafeLabel(item.Objective) || targets[item.Objective] || (item.Role != "step" && item.Role != "delivery") || !roundHex.MatchString(item.Binding) {
			return nil
		}
		targets[item.Objective] = true
	}
	return &data
}

func roundTasks(raw []byte, scope string, w *menu.State, p continuity.Project, main string) []*continuity.Task {
	data := parseRound(raw, scope)
	if data == nil {
		return nil
	}
	tasks := map[string]*continuity.Task{}
	ids := map[string]bool{}
	for i := range w.Tasks {
		t := &w.Tasks[i]
		if ids[t.ID] {
			return nil
		}
		ids[t.ID] = true
		if t.Project != p.Project || t.Demo {
			continue
		}
		if _, exists := tasks[t.Title]; exists {
			tasks[t.Title] = nil
		} else {
			tasks[t.Title] = t
		}
	}
	var active []*continuity.Task
	for _, item := range data.Items {
		if item.Objective == "" {
			continue
		}
		t := tasks[item.Objective]
		if t == nil || t.ID == "" || t.Date <= 0 || t.Status != "进行中" || roundDigest(scope, t.ID) != item.Binding {
			continue
		}
		if t.ID == main || p.Threads[validation.LookupKey("goal-"+validation.Digest([]byte(t.Title)), "")] == t.ID {
			active = append(active, t)
		}
	}
	return active
}
