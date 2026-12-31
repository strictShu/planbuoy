package main

import (
	"encoding/json"
	"strings"
	"testing"

	"planbuoy.local/desktop/internal/continuity"
)

func readWorkspace(t *testing.T, s *Store) continuity.Workspace {
	t.Helper()
	var w continuity.Workspace
	if err := json.Unmarshal([]byte(snapshot(t, s).Data), &w); err != nil {
		t.Fatal(err)
	}
	return w
}

func TestNestedContinuityAndPrivateRecovery(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	for id, text := range map[string]string{"": "S1", "S1": "PRIVATE-one", "S2": "PRIVATE-two"} {
		if err := s.SavePrivate(id, text); err != nil {
			t.Fatal(err)
		}
	}
	if snapshot(t, s) != old {
		t.Fatal("draft or navigation changed workspace")
	}
	act := func(op, id, title string) continuity.Workspace {
		t.Helper()
		version := snapshot(t, s).Version
		got, err := s.Continue(op, id, title, version)
		if err != nil || got.Version != version+1 || snapshot(t, s) != got {
			t.Fatal(op, got, err)
		}
		if _, err = s.Continue(op, id, title, version); err == nil || snapshot(t, s) != got {
			t.Fatal("stale operation", op)
		}
		return readWorkspace(t, s)
	}
	w := act("capture", "S2", "收件箱样例")
	if w.Tasks[0].Project != "" || w.Tasks[0].Status != "待办" || w.Focus != "S2" || w.Continuity.Current != "S2" || len(w.Continuity.Stack) != 0 {
		t.Fatal(w)
	}
	w = act("interrupt", "S2", "插单一")
	a := w.Continuity.Current
	if a == "S2" || w.Find(a).Intent != "只讨论" || w.Find(a).Project != "样例" {
		t.Fatal(w)
	}
	w = act("project", a, "")
	if w.Focus != "S2" || w.Continuity.Projects["样例"] != a {
		t.Fatal(w)
	}
	w = act("interrupt", a, "插单二")
	b := w.Continuity.Current
	if strings.Join(w.Continuity.Stack, ",") != a+",S2" || b == a {
		t.Fatal(w)
	}
	s.repo.Close()
	s = testStore(t, dir)
	if w = act("return", "", ""); w.Continuity.Current != a {
		t.Fatal(w)
	}
	if w = act("return", "", ""); w.Continuity.Current != "S2" || w.Continuity.Projects["样例"] != a || w.Find("S2").Date != 20 {
		t.Fatal(w)
	}
	if _, err := s.Continue("return", "", "", snapshot(t, s).Version); err == nil {
		t.Fatal("empty pop")
	}
	for id, want := range map[string]string{"": "S1", "S1": "PRIVATE-one", "S2": "PRIVATE-two", a: ""} {
		if got, err := s.Private(id); err != nil || got != want {
			t.Fatal(id, got, err)
		}
	}
	if strings.Contains(snapshot(t, s).Data, "PRIVATE-") {
		t.Fatal("private data escaped")
	}
	if got := exchange(t, s, continuity.Request{Action: "resume"}); strings.Contains(got.Result, "PRIVATE-") || !strings.Contains(got.Result, "旧进展") {
		t.Fatal(got)
	}
}

func TestTaskScopeAndReminderRouting(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	req := continuity.Request{Action: "resume-task", Task: "S1", Project: "样例"}
	for _, r := range []continuity.Request{req, {Action: "reminders"}} {
		if got := exchange(t, s, r); !strings.Contains(got.Error, "按任务接入") {
			t.Fatal(got)
		}
	}
	if err := s.Save(strings.Replace(old.Data, "{", `{"allowTasks":true,`, 1), 17); err != nil {
		t.Fatal(err)
	}
	if got := exchange(t, s, req); !strings.Contains(got.Result, "已验收") {
		t.Fatal(got)
	}
	req.Project = "错误项目"
	if got := exchange(t, s, req); !strings.Contains(got.Error, "不匹配") {
		t.Fatal(got)
	}
	req.Task = "missing"
	if got := exchange(t, s, req); !strings.Contains(got.Error, "未找到") {
		t.Fatal(got)
	}
	r := exampleReport()
	r.Project = "错误项目"
	if got := exchange(t, s, r); !strings.Contains(got.Error, "不匹配") {
		t.Fatal(got)
	}
	r.Project = "样例"
	if got := exchange(t, s, r); got.Error != "" {
		t.Fatal(got)
	}
	list, err := s.Reminders()
	raw, _ := json.Marshal(list)
	if err != nil || exchange(t, s, continuity.Request{Action: "reminders"}).Result != string(raw) {
		t.Fatal(list, err)
	}
}

func TestTaskSelectionDoesNotPin(t *testing.T) {
	dir, _ := legacyCopy(t)
	s := testStore(t, dir)
	if _, err := s.Continue("now", "S1", "", 17); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Continue("now", "S2", "", 18); err != nil {
		t.Fatal(err)
	}
	w := readWorkspace(t, s)
	if w.Focus != "S2" || w.Continuity.Current != "S2" || strings.Join(w.Continuity.Stack, ",") != "S1" || w.Find("S1").Status != "已完成" {
		t.Fatal(w)
	}
}
