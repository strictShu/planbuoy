package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/menu"
	"planbuoy.local/desktop/internal/validation"
)

// Use the producer's JSON and macOS birth-time representation, independently
// of the Go reader. All paths and identities belong to the temporary fixture.
func TestMenuRound(t *testing.T) {
	s, r, grant := sourceFixture(t)
	raw, err := exec.Command("/usr/bin/python3", "-IB", "-c", `
from pathlib import Path
import json,hashlib,sys
def digest(*args):
    return hashlib.sha256(json.dumps(args,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
file=Path(sys.argv[1])
g=json.loads(file.read_bytes())
ids=g['ids']
g.update(created=False,exe=hashlib.sha256(Path(g['binary']).read_bytes()).hexdigest(),
    key=digest(g['root'],ids[0],Path(g['root']).stat().st_birthtime,ids[2]))
file.write_text(json.dumps(g))
owner=digest(g['state'],ids[:3],g['key'],g['created'])
scope=digest('round-v1',owner,file.parent.stat().st_birthtime,g['project'],'main')
print(json.dumps([g['key'],scope,digest(scope,'a'),digest(scope,'b')]))
`, grant).Output()
	var keys [4]string
	if err != nil || json.Unmarshal(raw, &keys) != nil {
		t.Fatal(err)
	}
	path := filepath.Join(filepath.Dir(filepath.Dir(grant)), "round-"+keys[1]+".json")
	a, b := "侧栏进度", "菜单跟随"
	goal := func(title string) string { return validation.LookupKey("goal-"+validation.Digest([]byte(title)), "") }
	p := continuity.Project{Project: r.Project, Threads: map[string]string{goal(a): "a", goal(b): "b"},
		Continuation: &continuity.Continuation{Version: 3, Current: "focus", Stack: []continuity.Frame{}, From: "main", LeftVersion: 10}}
	w := menu.State{Projects: []string{r.Project}, Engineering: map[string]continuity.Project{validation.LookupKey(keys[0]): p}}
	w.AllowTasks, w.AllowCLI, w.Focus = true, true, "main"
	w.Continuity = continuity.Selection{Projects: map[string]string{r.Project: "main"}, Current: "focus"}
	for _, x := range [][3]string{{"main", "主线", "进行中"}, {"paused", "暂缓", "已阻塞"}, {"focus", "关注", "进行中"}, {"a", a, "进行中"}, {"b", b, "进行中"}, {"wait", "决策", "等我确认"}} {
		w.Tasks = append(w.Tasks, continuity.Task{ID: x[0], Title: x[1], Status: x[2], Date: 1800000000100, Project: r.Project, Agent: "Codex", Note: "进展" + x[0], Next: "验证"})
	}
	w.Tasks = append(w.Tasks, continuity.Task{ID: "other", Title: a, Project: "其他", Status: "进行中", Date: 1900000000000})
	log := func(id, action string, date int64) {
		entry, _ := json.Marshal(map[string]any{"id": id, "action": action, "date": date, "project": r.Project})
		w.Logs = append(w.Logs, entry)
	}
	log("b", "Codex · CLI 汇报 · 进行中", 1800000000000)
	log("a", "手动编辑", 1800000000001)
	var watch func() bool
	check := func(id, label, row string) {
		t.Helper()
		data, _ := json.Marshal(w)
		list, body, e := menu.Build(Snapshot{Version: 9, Data: string(data)}, s.menuRound, &watch)
		var panel struct {
			Main   struct{ ID, Label, Note, Stamp, Summary string }
			Rows   []struct{ ID string }
			Counts []int
		}
		if e != nil || json.Unmarshal(body, &panel) != nil || list.Main != "main" || list.Current != "focus" || panel.Main.ID != id || panel.Main.Label != label || !strings.Contains(panel.Main.Summary, w.Find(id).Title) || panel.Main.Note != "进展"+id || panel.Counts[2] != 1 || panel.Rows[0].ID != row || (id == "b" && !strings.HasPrefix(panel.Main.Stamp, "汇报")) {
			t.Fatalf("%v %s", e, body)
		}
	}
	item := func(title, binding string) map[string]any {
		return map[string]any{"priority": "P0", "title": title, "path": []string{"项目", "路线"}, "role": "step", "objective": title, "binding": binding}
	}
	save := func(items ...map[string]any) {
		data, _ := json.Marshal(map[string]any{"version": 1, "scope": keys[1], "items": items})
		if os.WriteFile(path+".new", data, 0600) != nil || os.Rename(path+".new", path) != nil || watch == nil || !watch() {
			t.Fatal("round change missed")
		}
	}
	check("focus", "当前关注", "wait")
	save(item(a, keys[2]))
	check("a", "本轮进行中", "wait")
	save(item(a, keys[2]), item(b, keys[3]))
	check("b", "本轮最近汇报", "a")
	if watch() {
		t.Fatal("unchanged file")
	}
	log("a", "Codex · CLI 汇报 · 进行中", 1800000000002)
	check("a", "本轮最近汇报", "b")
	w.Continuity.Stack = []string{"main"}
	check("focus", "当前插单", "a")
	w.Continuity.Stack = nil
	save(item(a, keys[3]))
	check("focus", "当前关注", "wait")
	save(item(a, keys[2]))
	p.Threads[goal(a)] = "other"
	check("focus", "当前关注", "wait")
	p.Threads[goal(a)] = "a"
	w.Continuity.Projects[r.Project] = "a"
	check("focus", "当前关注", "wait")
	w.Continuity.Projects[r.Project] = "main"
	w.AllowTasks = false
	check("focus", "当前关注", "wait")
	w.AllowTasks = true
	check("a", "本轮进行中", "wait")
	if os.Remove(grant) != nil || !watch() {
		t.Fatal("grant removal missed")
	}
	check("focus", "当前关注", "wait")
}

func TestMenuReportNotification(t *testing.T) {
	dir, _ := legacyCopy(t)
	s := testStore(t, dir)
	updates := make(chan Snapshot, 2)
	s.changed = func() { snap, _ := s.Load(); updates <- snap }
	r := exampleReport()
	if reply := exchange(t, s, r); reply.Error != "" {
		t.Fatal(reply.Error)
	}
	select {
	case snap := <-updates:
		var w continuity.Workspace
		if json.Unmarshal([]byte(snap.Data), &w) != nil || w.Find(r.Task).Note != r.Note || w.Find(r.Task).Date <= r.Version {
			t.Fatal("stale notification")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("missing post-commit refresh")
	}
}
