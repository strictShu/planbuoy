package main

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"planbuoy.local/desktop/internal/continuity"
)

func TestEngineeringIsolation(t *testing.T) {
	dir := t.TempDir()
	s := testStore(t, dir)
	if err := s.Save(emptyWorkspace, 0); err != nil {
		t.Fatal(err)
	}
	type result struct {
		Task, Project, Note, Next, Reference, Question string
		Version                                        int64
	}
	call := func(r continuity.Request) result {
		t.Helper()
		out := exchange(t, s, r)
		var got result
		if out.Error != "" || json.Unmarshal([]byte(out.Result), &got) != nil || got.Task == "" {
			t.Fatal(r, out)
		}
		return got
	}
	deny := func(r continuity.Request) {
		t.Helper()
		before := snapshot(t, s)
		if exchange(t, s, r).Error == "" || before != snapshot(t, s) {
			t.Fatal("unexpected success", r)
		}
	}
	start := continuity.Request{Action: "start", Key: "secret-engineering-token", Session: "opaque-session-a", Title: "核对", Agent: "Codex", Project: "工程A"}
	deny(continuity.Request{Action: "key-resume", Key: start.Key})
	bad := start
	bad.Key = ""
	deny(bad)
	bad = start
	bad.Interrupt = "orphan"
	deny(bad)
	bad = start
	bad.Project = "__proto__"
	deny(bad)
	main := call(start)
	another := start
	another.Session = "opaque-session-b"
	another.Project = ""
	second := call(another)
	side := start
	side.Interrupt = "side-secret"
	third := call(side)
	other := start
	other.Key = "other"
	deny(other)
	other.Project = "工程B"
	fourth := call(other)
	if len(map[string]bool{main.Task: true, second.Task: true, third.Task: true, fourth.Task: true}) != 4 {
		t.Fatal("mixed tasks")
	}
	if call(continuity.Request{Action: "resume"}).Task != main.Task || call(continuity.Request{Action: "key-resume", Key: other.Key}).Task != fourth.Task {
		t.Fatal("main changed")
	}
	bad = start
	bad.Title = "另一个任务"
	deny(bad)
	bad = start
	bad.Project = "工程B"
	deny(bad)
	deny(continuity.Request{Action: "key-resume", Key: start.Key, Session: "missing"})
	deny(continuity.Request{Action: "key-resume", Key: start.Key, Task: second.Task})
	question, reference := "是否保留", "说明第2节"
	report := continuity.Request{Action: "key-report", Key: start.Key, Session: side.Session, Interrupt: side.Interrupt, Task: third.Task, Version: third.Version, Agent: "Codex", Note: "已实现", Next: "等待验收", Question: &question, Reference: &reference, Status: "等我确认", Module: "界面", Revision: "r1", Environment: "模拟", Proof: "合成用例"}
	bad = report
	bad.Key = other.Key
	deny(bad)
	bad = report
	bad.Interrupt = ""
	deny(bad)
	bad = report
	bad.Status = "已完成"
	deny(bad)
	s.Editing(third.Task)
	deny(report)
	s.Editing("")
	got := call(report)
	snap := snapshot(t, s)
	if got.Version <= third.Version || got.Question != question || got.Reference != reference || call(report) != got || call(side) != got || snapshot(t, s) != snap {
		t.Fatal("retry changed state")
	}
	bad = report
	bad.Note = "过期覆盖"
	deny(bad)
	var w continuity.Workspace
	if json.Unmarshal([]byte(snap.Data), &w) != nil || len(w.Logs) != 5 || len(w.Tasks) != 4 || w.Focus != main.Task || w.Continuity.Current != main.Task || len(w.Continuity.Stack) != 0 || len(w.Find(got.Task).Evidence) != 1 {
		t.Fatal(snap)
	}
	for _, value := range []string{start.Key, start.Session, another.Session, side.Interrupt} {
		if strings.Contains(snap.Data, value) {
			t.Fatal("raw lookup key saved")
		}
	}
	s.repo.Close()
	s = testStore(t, dir)
	for _, r := range []continuity.Request{{Action: "key-resume", Key: start.Key}, {Action: "key-resume", Key: start.Key, Session: start.Session}} {
		if call(r) != main {
			t.Fatal("lost original")
		}
	}
	if call(another) != second || call(side) != got {
		t.Fatal("reopen")
	}
	clear := ""
	report.Question = &clear
	report.Reference = nil
	report.Version = got.Version
	if res := call(report); res.Question != "" || res.Reference != reference {
		t.Fatal(res)
	}
	for _, permission := range []string{"allowCLI", "allowTasks"} {
		current := snapshot(t, s)
		if err := s.Save(strings.Replace(snap.Data, `"`+permission+`":true`, `"`+permission+`":false`, 1), current.Version); err != nil {
			t.Fatal(err)
		}
		deny(start)
		deny(continuity.Request{Action: "key-resume", Key: start.Key})
		deny(report)
	}
}
func TestEngineeringConcurrentStart(t *testing.T) {
	s := testStore(t, t.TempDir())
	if err := s.Save(emptyWorkspace, 0); err != nil {
		t.Fatal(err)
	}
	var group sync.WaitGroup
	for i := 0; i < 8; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			got, _ := s.core.Handle(continuity.Request{Action: "start", Key: "one", Session: "thread", Project: "project", Title: "topic", Agent: "Codex"})
			if got.Error != "" {
				t.Error(got)
			}
		}()
	}
	group.Wait()
	if snapshot(t, s).Version != 2 {
		t.Fatal("duplicate start")
	}
}
