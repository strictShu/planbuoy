package main

import (
	"bytes"
	"encoding/json"
	"encoding/json/jsontext"
	jsonv2 "encoding/json/v2"
	"os"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/knowledge"
	"planbuoy.local/desktop/internal/menu"
	"planbuoy.local/desktop/internal/validation"
)

// Same digest of (project, main task) as the sidebar's SELF_PROJECT.
// Only this identity may use PlanBuoy's historical evidence. Other projects
// can still display their own confirmed structure.
const reviewedProject = "8818db2d2cbcee0766b722bc2353c88a17fc994ae1917a0fbe820b1f6df0d0c7"

func (s *Store) FunctionMap(project string) FunctionMapView {
	empty := emptyFunctionMap(project)
	if !validation.ValidProject(project) {
		return empty
	}
	// LoadAfter never imports an older preview into an empty workspace.
	snap, err := s.LoadAfter(0)
	var w menu.State
	if err != nil || json.Unmarshal([]byte(snap.Data), &w) != nil || !w.AllowCLI || !w.AllowTasks {
		return empty
	}
	slot, err := s.repo.SourceSlot(project)
	if err != nil || slot == "" {
		return empty
	}
	p := w.Engineering[slot]
	if p.Project != project || p.Threads == nil || !continuity.ValidRelation(&w.Workspace, p) {
		return empty
	}
	src := s.roundSource(&w, slot, p)
	if src.scope == "" {
		return empty
	}
	view, ok := src.projectMap(&w, p)
	version, err := s.repo.Version()
	if !ok || err != nil || version != snap.Version || src.watch.changed() {
		return empty
	}
	return view
}

// A session binding makes a task visible. Only the main task or an exact
// objective binding can additionally associate it with a planned feature.
func (src roundSource) projectMap(w *menu.State, p continuity.Project) (FunctionMapView, bool) {
	view := emptyFunctionMap(p.Project)
	ids := map[string]bool{src.main: true}
	for slot, id := range p.Threads {
		if roundHex.MatchString(slot) {
			ids[id] = true
		}
	}
	seen := map[string]bool{}
	targets := map[string]string{}
	for _, t := range w.Tasks {
		if !ids[t.ID] {
			continue
		}
		if seen[t.ID] {
			return view, false
		}
		seen[t.ID] = true
		if t.Demo || t.Project != p.Project || t.Date <= 0 || !validation.SafeLabel(t.ID) {
			continue
		}
		view.Bound = append(view.Bound, t.ID)
		goal := validation.LookupKey("goal-"+validation.Digest([]byte(t.Title)), "")
		if t.Intent == "临时插单" || (t.ID != src.main && p.Threads[goal] != t.ID) {
			continue
		}
		if _, exists := targets[t.Title]; exists {
			targets[t.Title] = ""
		} else {
			targets[t.Title] = t.ID
		}
	}
	raw, ok := src.read("round", 65536)
	if !ok {
		return view, false
	}
	if raw == nil {
		return view, true
	}
	data := parseRound(raw, src.scope)
	if data == nil || data.Version > 1<<53-1 {
		return view, false
	}
	// The producer sorts object keys and emits compact UTF-8. Round keys are
	// ASCII, and the only number is the exact integer version.
	canonical := jsontext.Value(raw)
	// The legacy menu decoder accepts case aliases and null fields. Require
	// exactly the producer's field names and optional binding tuple here.
	encoded, err := json.Marshal(data)
	expected := jsontext.Value(encoded)
	if err != nil || canonical.Canonicalize() != nil || expected.Canonicalize() != nil || !bytes.Equal(expected, canonical) {
		return view, false
	}
	view.Version = data.Version
	for _, item := range data.Items {
		if !mapLabel(item.Title) || !mapLabel(item.Path[0]) || !mapLabel(item.Path[1]) || (item.Objective != "" && !mapLabel(item.Objective)) {
			return view, false
		}
		row := FunctionAssignment{Title: item.Title, Priority: item.Priority, Path: item.Path}
		if id := targets[item.Objective]; id != "" && roundDigest(src.scope, id) == item.Binding {
			row.Role, row.TaskID = item.Role, id
		}
		view.Round = append(view.Round, row)
	}
	plan, ok := src.read("plan", 8<<20)
	if !ok || plan == nil {
		return view, ok
	}
	ok = view.applyJournal(plan, src.scope, validation.Digest(canonical), roundDigest(p.Project, src.main) == reviewedProject)
	return view, ok
}

func (src roundSource) read(kind string, limit int64) ([]byte, bool) {
	path := src.path(kind)
	if src.watch.track(path) == nil {
		_, err := os.Lstat(path)
		return nil, os.IsNotExist(err)
	}
	raw, st := knowledge.ReadProtected(path, limit)
	return raw, knowledge.PrivateItem(st) && os.SameFile(src.watch[path], st)
}

var privateLabel = regexp.MustCompile(`(?i)[@]|PB-[a-z0-9]+|接续-[a-f0-9]{8}|密钥|密码|私钥|凭据|令牌|私有草稿|秘密草稿|聊天原文|ghp_|(?:password|token|api[_-]?key)\s*[:=]|sk-|bearer\s|PRIVATE_|[a-z0-9_=+-]{32,}|\d{15,}`)

func mapLabel(s string) bool {
	return validation.SafeLabel(s) && utf8.RuneCountInString(s) <= 64 && !privateLabel.MatchString(s) &&
		strings.IndexFunc(s, func(r rune) bool { return unicode.Is(unicode.C, r) || r == '`' }) < 0
}

type planBaseline struct {
	Paths [][]string         `json:"本轮路径"`
	Tree  [][]jsontext.Value `json:"功能树"`
}
type planEvent struct {
	Version   int64         `json:"version"`
	Before    string        `json:"before"`
	After     string        `json:"after"`
	Action    string        `json:"action"`
	DecidedBy string        `json:"decidedBy"`
	Structure *planBaseline `json:"structure"`
	Decisions map[string]struct {
		Decision string `json:"decision"`
	} `json:"decisions"`
}

func (v *FunctionMapView) applyJournal(raw []byte, scope, fingerprint string, self bool) bool {
	var book struct {
		Schema int         `json:"schema"`
		Owner  string      `json:"owner"`
		Events []planEvent `json:"events"`
	}
	if jsonv2.Unmarshal(raw, &book) != nil || book.Schema != 1 || book.Owner != scope || len(book.Events) == 0 {
		return false
	}
	events := book.Events
	last := events[len(events)-1]
	// plan is replaced before round. Ignore exactly one prepared, uncommitted event.
	if last.Before == fingerprint && last.Version == v.Version+1 {
		events = events[:len(events)-1]
		if len(events) == 0 {
			return true
		}
		last = events[len(events)-1]
	}
	if last.Version != v.Version || last.After != fingerprint || len(last.Decisions) != len(v.Round) {
		return false
	}
	var baseline *planBaseline
	for i, event := range events {
		if !roundHex.MatchString(event.Before) || !roundHex.MatchString(event.After) || event.Version <= 0 {
			return false
		}
		if i > 0 && (event.Version != events[i-1].Version+1 || event.Before != events[i-1].After) {
			return false
		}
		switch event.Action {
		case "lock", "amend":
			if event.Structure == nil || !mapLabel(event.DecidedBy) {
				return false
			}
			baseline = event.Structure
		case "decide", "apply":
			if event.Structure != nil {
				return false
			}
		default:
			return false
		}
	}
	if baseline == nil || len(baseline.Paths) != len(v.Round) {
		return false
	}
	paths := map[string][]string{}
	for _, path := range baseline.Paths {
		if len(path) != 4 {
			return false
		}
		paths[path[2]] = path
	}
	for i, row := range v.Round {
		path := paths[row.Title]
		if path == nil || path[0] != row.Path[0] || path[1] != row.Path[1] || path[3] != row.Priority {
			return false
		}
		switch d := last.Decisions[row.Title].Decision; d {
		case "纳入", "搁置", "放弃", "恢复":
			v.Round[i].Decision = d
		default:
			return false
		}
	}
	groups := make([]FunctionGroup, 0, len(baseline.Tree))
	names := map[[2]string]bool{}
	for _, entry := range baseline.Tree {
		var g FunctionGroup
		if len(entry) != 3 || jsonv2.Unmarshal(entry[0], &g.Branch) != nil || jsonv2.Unmarshal(entry[1], &g.Name) != nil || jsonv2.Unmarshal(entry[2], &g.Items) != nil ||
			!mapLabel(g.Branch) || !mapLabel(g.Name) || g.Items == nil {
			return false
		}
		key := [2]string{g.Branch, g.Name}
		if names[key] {
			return false
		}
		names[key] = true
		for _, leaf := range g.Items {
			if !mapLabel(leaf) {
				return false
			}
		}
		groups = append(groups, g)
	}
	v.Groups = groups
	v.Reviewed = self && len(groups) > 0
	return true
}
