package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestReturnPoint(t *testing.T) {
	dir := t.TempDir()
	s := testStore(t, dir)
	if err := s.Save(emptyWorkspace, 0); err != nil {
		t.Fatal(err)
	}
	type row struct {
		Task, Title, Next, Summary string
		Version                    int64
		Continuation               *continuation
	}
	call := func(r agentRequest) row {
		t.Helper()
		out := exchange(t, s, r)
		var result row
		if out.Error != "" || json.Unmarshal([]byte(out.Result), &result) != nil || result.Task == "" || strings.Contains(out.Result, "草稿秘密") {
			t.Fatal(r, out)
		}
		return result
	}
	deny := func(r agentRequest) {
		t.Helper()
		snap := snapshot(t, s)
		if exchange(t, s, r).Error == "" || snapshot(t, s) != snap {
			t.Fatal("unexpected write", r)
		}
	}
	start := func(key, name string) row {
		return call(agentRequest{Action: "start", Key: key, Project: key, Session: name, Title: name, Agent: "Codex"})
	}
	m, a, b, c, d, x := start("K", "M"), start("K", "A"), start("K", "B"), start("K", "C"), start("K", "D"), start("X", "X")
	read := func() *continuation {
		t.Helper()
		r := call(agentRequest{Action: "key-resume", Key: "K"})
		if r.Task != m.Task {
			t.Fatal("main moved")
		}
		return r.Continuation
	}
	if read() != nil {
		t.Fatal("inferred relation")
	}
	move := func(op string, v int64, src, dst row) agentRequest {
		return agentRequest{Action: "key-" + op, Key: "K", ContinuationVersion: &v, From: src.Task, FromVersion: src.Version, Task: dst.Task, Version: dst.Version}
	}
	report := func(r row) row {
		return call(agentRequest{Action: "key-report", Key: "K", Session: r.Title, Task: r.Task, Version: r.Version, Agent: "Claude Code", Note: "补充结论", Next: "等待真实事件", Status: "进行中"})
	}
	if err := s.SavePrivate(a.Task, "草稿秘密"); err != nil {
		t.Fatal(err)
	}
	bad := move("focus", 0, row{}, a)
	bad.ContinuationVersion = nil
	deny(bad)
	deny(move("focus", 0, row{}, x))
	call(move("focus", 0, row{}, a))
	deny(move("interrupt", 1, m, b))
	call(move("interrupt", 1, a, b))
	call(move("interrupt", 2, b, c))
	deny(move("interrupt", 3, c, a))
	deny(move("return", 3, c, a))
	before := read()
	if before.Current != c.Task || len(before.Stack) != 2 || before.Stack[0].Task != b.Task || before.Stack[1].Task != a.Task {
		t.Fatal(before)
	}
	oldA, oldB := a, b
	b = report(b)
	a = report(a)
	deny(move("return", 3, c, oldB))
	req := move("return", 3, c, b)
	s.Editing(b.Task)
	deny(req)
	s.Editing("")
	results := make(chan bool, 2)
	for i := 0; i < 2; i++ {
		go func() { _, ok := s.handle(req); results <- ok }()
	}
	if <-results == <-results {
		t.Fatal("must pop once")
	}
	deny(req)
	if p := read(); p.LeftVersion != oldB.Version || p.From != c.Task || p.Current != b.Task || p.Version != 4 {
		t.Fatal(p)
	}
	deny(move("return", 4, oldB, a))
	deny(move("return", 4, b, oldA))
	snap := snapshot(t, s)
	if _, err := s.Continue("return", b.Task, "", snap.Version); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Continue("return", b.Task, "", snap.Version); err == nil {
		t.Fatal("stale desktop")
	}
	report(c)
	s.db.Close()
	s = testStore(t, dir)
	if p := read(); p.From != b.Task || p.LeftVersion != oldA.Version || p.Current != a.Task || p.Version != 5 || len(p.Stack) != 0 {
		t.Fatal(p)
	}
	if r := call(agentRequest{Action: "key-resume", Key: "K", Session: "A"}); r.Next != "等待真实事件" || !strings.Contains(r.Summary, "离开后有更新") {
		t.Fatal(r)
	}
	if _, err := s.Continue("now", b.Task, "", snapshot(t, s).Version); err != nil {
		t.Fatal(err)
	}
	if p := read(); p.Current != b.Task || p.Version != 6 || p.Stack[0].Version != a.Version {
		t.Fatal(p)
	}
	call(move("focus", 6, row{}, d))
	report(b)
	deny(move("return", 6, b, a))
	if p := read(); p.Current != d.Task || p.Version != 7 || len(p.Stack) != 0 {
		t.Fatal(p)
	}
	snap = snapshot(t, s)
	if err := s.Save(strings.Replace(snap.Data, `"allowTasks":true`, `"allowTasks":false`, 1), snap.Version); err != nil {
		t.Fatal(err)
	}
	deny(move("focus", 7, row{}, a))
}

func TestScopedRouteAndSelection(t *testing.T) {
	a := task{ID: "A", Project: "P", Date: 101}
	ph := []phase{{Code: "R", Steps: []step{{Code: "R1", TaskID: a.ID}}}}
	w := workspace{Tasks: []task{a}, scopeProject: "P", scoped: &continuation{Current: "A", Version: 5, Stack: []frame{}},
		Plans: []plan{{Project: "Q", Title: "foreign", Phases: ph}, {Project: "P", Title: "example", Demo: true, Phases: ph}, {Project: "P", Title: "actual", Phases: ph, Cursor: "M"}}}
	out := w.result(&a).Result
	if strings.Contains(out, "foreign") || strings.Contains(out, "example") || !strings.Contains(out, "actual") || !strings.Contains(out, "上次断点　R1") || w.Plans[2].Cursor != "M" {
		t.Fatal(out)
	}
	var root fields
	if err := json.Unmarshal([]byte(`{"tasks":[{"id":"A","project":"P","date":101},{"id":"D","project":"P","date":110}],"engineering":{"k":{"project":"P","threads":{},"continuation":{"current":"A","version":5,"stack":[]}}},"continuity":{"current":"D","stack":[]}}`), &root); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := syncSelection(root, "", "save"); err != nil {
			t.Fatal(err)
		}
		var bs map[string]engineeringProject
		if err := json.Unmarshal(root["engineering"], &bs); err != nil {
			t.Fatal(err)
		}
		if got := bs["k"].Continuation; got == nil || got.Current != "D" || got.Version != 6 || len(got.Stack) != 0 {
			t.Fatal(got)
		}
	}
}
