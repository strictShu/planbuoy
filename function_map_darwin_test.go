package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/validation"
)

func mapJSON(t *testing.T, value any) []byte {
	t.Helper()
	b, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestFunctionMap(t *testing.T) {
	s, r, grant := sourceFixture(t)
	var g struct {
		IDs   [][2]uint64
		State [2]uint64
	}
	raw, err := os.ReadFile(grant)
	if err != nil || json.Unmarshal(raw, &g) != nil {
		t.Fatal("fixture grant")
	}
	save := func(path string, v any) {
		t.Helper()
		if err := os.WriteFile(path, mapJSON(t, v), 0600); err != nil {
			t.Fatal(err)
		}
	}
	root, err := os.Stat(r.Root)
	if err != nil {
		t.Fatal(err)
	}
	key := roundDigest(r.Root, g.IDs[0], birthTime(root), g.IDs[2])
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatal(err)
	}
	fields["created"] = mapJSON(t, false)
	fields["key"] = mapJSON(t, key)
	fields["exe"] = mapJSON(t, menuBinary())
	save(grant, fields)
	dir := filepath.Dir(grant)
	info, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	owner := roundDigest(g.State, g.IDs[:3], key, false)
	scope := roundDigest("round-v1", owner, birthTime(info), r.Project, "main")
	round := filepath.Join(filepath.Dir(dir), "round-"+scope+".json")
	plan := filepath.Join(filepath.Dir(dir), "plan-"+scope+".json")
	threads := map[string]string{validation.LookupKey("goal-"+validation.Digest([]byte("核对")), ""): "valid",
		validation.LookupKey("other"): "other", validation.LookupKey("session"): "session", "bad": "extra"}
	tasks := []continuity.Task{
		{ID: "main", Title: "主线", Project: r.Project, Date: 1, Status: "进行中"},
		{ID: "valid", Title: "核对", Project: r.Project, Date: 1, Status: "已完成"},
		{ID: "session", Title: "核对", Project: r.Project, Date: 1, Intent: "临时插单"},
		{ID: "other", Title: "核对", Project: "其他", Date: 1},
		{ID: "extra", Title: "未关联", Project: r.Project, Date: 1},
	}
	workspace := map[string]any{"allowCLI": true, "allowTasks": true, "projects": []string{r.Project},
		"engineering": map[string]continuity.Project{validation.LookupKey(key): {Project: r.Project, Threads: threads}},
		"continuity":  continuity.Selection{Projects: map[string]string{r.Project: "main"}}, "tasks": tasks}
	commit := func() {
		t.Helper()
		v, err := s.repo.Version()
		if err != nil {
			t.Fatal(err)
		}
		if err := s.Save(string(mapJSON(t, workspace)), v); err != nil {
			t.Fatal(err)
		}
	}
	commit()
	empty := func(project string) {
		t.Helper()
		if view := s.FunctionMap(project); !reflect.DeepEqual(view, emptyFunctionMap(project)) {
			t.Fatalf("unexpected data: %+v", view)
		}
	}
	empty("其他")
	if v := s.FunctionMap(r.Project); !slices.Equal(v.Bound, []string{"main", "valid", "session"}) || v.Version != 0 || v.Reviewed {
		t.Fatalf("bound %+v", v)
	}
	row := map[string]any{"title": "复查", "path": []string{"分支", "分组"}, "priority": "P1", "role": "step", "objective": "核对", "binding": roundDigest(scope, "valid")}
	current := map[string]any{"scope": scope, "version": 2, "items": []any{row}}
	save(round, current)
	v := s.FunctionMap(r.Project)
	if len(v.Round) != 1 || v.Round[0].TaskID != "valid" || v.Round[0].Role != "step" || v.Reviewed {
		t.Fatalf("assignment %+v", v)
	}
	before := snapshot(t, s)
	// Map keys are sorted by encoding/json, matching the producer's fingerprint.
	fp := validation.Digest(mapJSON(t, current))
	structure := map[string]any{"本轮路径": [][]string{{"分支", "分组", "复查", "P1"}}, "功能树": []any{[]any{"分支", "分组", []string{"细项"}}}}
	event := map[string]any{"action": "lock", "version": 2, "structure": structure, "decidedBy": "本人", "before": validation.Digest(nil), "after": fp,
		"decisions": map[string]any{"复查": map[string]string{"decision": "搁置"}}}
	book := map[string]any{"owner": scope, "schema": 1, "events": []any{event}}
	save(plan, book)
	v = s.FunctionMap(r.Project)
	if len(v.Round) != 1 || v.Round[0].Decision != "搁置" || v.Reviewed ||
		!reflect.DeepEqual(v.Groups, []FunctionGroup{{Branch: "分支", Name: "分组", Items: []string{"细项"}}}) {
		t.Fatalf("identity %+v", v)
	}
	if !v.applyJournal(mapJSON(t, book), scope, fp, true) || !v.Reviewed || len(v.Groups) != 1 || !slices.Equal(v.Groups[0].Items, []string{"细项"}) {
		t.Fatalf("baseline %+v", v)
	}
	encoded := string(mapJSON(t, v))
	if !strings.Contains(encoded, `"taskId":"valid"`) || strings.Contains(encoded, scope) || strings.Contains(encoded, r.Root) || strings.Contains(encoded, "objective") {
		t.Fatal(encoded)
	}
	book["events"] = []any{event, map[string]any{"action": "decide", "version": 3, "before": fp}}
	save(plan, book)
	if v = s.FunctionMap(r.Project); len(v.Round) != 1 || v.Round[0].Decision != "搁置" {
		t.Fatal("uncommitted decision")
	}
	book["events"] = []any{event}
	tree := structure["功能树"]
	for _, invalid := range []any{
		[]any{[]any{"分支", "分组", []string{"细项"}}, []any{"分支", "分组", []string{"重复"}}},
		[]any{[]any{"分支", "分组", []string{"私有草稿"}}},
		[]any{[]any{"分支", "分组", nil}},
		[]any{[]any{"分支", "分组"}},
	} {
		structure["功能树"] = invalid
		save(plan, book)
		empty(r.Project)
	}
	delete(structure, "功能树")
	if !v.applyJournal(mapJSON(t, book), scope, fp, true) || v.Reviewed || v.Groups == nil || len(v.Groups) != 0 {
		t.Fatalf("missing tree retained historical evidence %+v", v)
	}
	structure["功能树"] = tree
	event["version"] = 4
	save(plan, book)
	empty(r.Project)
	event["version"] = 2
	structure["本轮路径"] = [][]string{{"分支", "分组", "复查", "P2"}}
	save(plan, book)
	empty(r.Project)
	structure["本轮路径"] = [][]string{{"分支", "分组", "复查", "P1"}}
	book["owner"] = validation.Digest(nil)
	save(plan, book)
	empty(r.Project)
	if err := os.Remove(plan); err != nil {
		t.Fatal(err)
	}
	row["binding"] = roundDigest(scope, "session")
	save(round, current)
	if v = s.FunctionMap(r.Project); len(v.Round) != 1 || v.Round[0].TaskID != "" || v.Round[0].Role != "" {
		t.Fatalf("bad binding %+v", v)
	}
	current["scope"] = validation.Digest(nil)
	save(round, current)
	empty(r.Project)
	current["scope"] = scope
	row["title"] = "私有草稿"
	save(round, current)
	empty(r.Project)
	row["title"] = "复查"
	row["Title"] = "复查"
	save(round, current)
	empty(r.Project)
	delete(row, "Title")
	save(round, current)
	if err := os.Chmod(round, 0644); err != nil {
		t.Fatal(err)
	}
	empty(r.Project)
	if err := os.Chmod(round, 0600); err != nil {
		t.Fatal(err)
	}
	if after := snapshot(t, s); after != before {
		t.Fatal("projection wrote workspace")
	}
	workspace["allowCLI"] = false
	commit()
	empty(r.Project)
	workspace["allowCLI"] = true
	workspace["allowTasks"] = false
	commit()
	empty(r.Project)
	workspace["allowTasks"] = true
	commit()
	if got := s.FunctionMap(r.Project); got.Version != 2 {
		t.Fatal("round did not recover")
	}
	if err := os.Remove(grant); err != nil {
		t.Fatal(err)
	}
	empty(r.Project)
}

func TestFunctionMapEmpty(t *testing.T) {
	if got := string(mapJSON(t, emptyFunctionMap("测试"))); got != `{"project":"测试","version":0,"reviewed":false,"groups":[],"round":[],"bound":[]}` {
		t.Fatal(got)
	}
}
