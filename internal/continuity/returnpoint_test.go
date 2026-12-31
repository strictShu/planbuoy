package continuity

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestScopedRouteAndSelection(t *testing.T) {
	a := Task{ID: "A", Project: "P", Date: 101}
	ph := []Phase{{Code: "R", Steps: []Step{{Code: "R1", TaskID: a.ID}}}}
	w := Workspace{Tasks: []Task{a}, scopeProject: "P", scoped: &Continuation{Current: "A", Version: 5, Stack: []Frame{}},
		Plans: []Plan{{Project: "Q", Title: "foreign", Phases: ph}, {Project: "P", Title: "example", Demo: true, Phases: ph}, {Project: "P", Title: "actual", Phases: ph, Cursor: "M"}}}
	out := w.Result(&a).Result
	if strings.Contains(out, "foreign") || strings.Contains(out, "example") || !strings.Contains(out, "actual") || !strings.Contains(out, "上次断点　R1") || w.Plans[2].Cursor != "M" {
		t.Fatal(out)
	}
	var root Fields
	if err := json.Unmarshal([]byte(`{"tasks":[{"id":"A","project":"P","date":101},{"id":"D","project":"P","date":110}],"engineering":{"k":{"project":"P","threads":{},"continuation":{"current":"A","version":5,"stack":[]}}},"continuity":{"current":"D","stack":[]}}`), &root); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := SyncSelection(root, "", "save"); err != nil {
			t.Fatal(err)
		}
		var bs map[string]Project
		if err := json.Unmarshal(root["engineering"], &bs); err != nil {
			t.Fatal(err)
		}
		if got := bs["k"].Continuation; got == nil || got.Current != "D" || got.Version != 6 || len(got.Stack) != 0 {
			t.Fatal(got)
		}
	}
}
