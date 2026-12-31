package main

import (
	"bytes"
	"database/sql"
	_ "embed"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/evidence"
)

//go:embed testdata/preview.json
var seed string

func testStore(t *testing.T, dir string) *Store {
	t.Helper()
	s, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.repo.Close() })
	return s
}

func exampleReport() continuity.Request {
	return continuity.Request{Action: "report", Task: "S2", Agent: "乙", Version: 20, Note: "新进展", Next: "本人体验", Status: "等我确认", Module: "提醒", Revision: "B", Environment: "模拟", Proof: "样例通过"}
}
func snapshot(t *testing.T, s *Store) Snapshot {
	t.Helper()
	snap, err := s.Load()
	if err != nil {
		t.Fatal(err)
	}
	return snap
}
func exchange(t *testing.T, s *Store, r continuity.Request) continuity.Reply {
	t.Helper()
	client, server := net.Pipe()
	defer client.Close()
	client.SetDeadline(time.Now().Add(2 * time.Second))
	go s.serve(server)
	if err := json.NewEncoder(client).Encode(r); err != nil {
		t.Fatal(err)
	}
	var reply continuity.Reply
	if err := json.NewDecoder(client).Decode(&reply); err != nil {
		t.Fatal(err)
	}
	return reply
}

func TestLegacyRoundTrip(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	resume := continuity.Request{Action: "resume"}
	if got := exchange(t, s, resume); !strings.Contains(got.Result, "上次断点　B2 恢复 · 进行中") {
		t.Fatal(got)
	}
	r := exampleReport()
	r.Action = "report-evidence"
	first := exchange(t, s, r)
	var result struct {
		Version               int64
		Status, Step, Summary string
		Checks                []evidence.Check
	}
	if json.Unmarshal([]byte(first.Result), &result) != nil || result.Version <= 20 || result.Status != "等我确认" || result.Step != "B2" || !strings.Contains(result.Summary, "依据（A）样例依据") {
		t.Fatal(first)
	}
	c := result.Checks
	if len(c) != 2 || c[0].State != "待复验" || c[0].Environment != "实机" || c[1].State != "已验证" || c[1].Environment != "模拟" {
		t.Fatal(c)
	}
	after := snapshot(t, s)
	if after.Version != 18 || exchange(t, s, resume) != first {
		t.Fatal("read after write")
	}
	s.repo.Close()
	s = testStore(t, dir)
	if exchange(t, s, resume) != first || exchange(t, s, r) != first || snapshot(t, s) != after {
		t.Fatal("restart or retry changed data")
	}
	// Reconstruct the original JSON by removing only the newly committed fields.
	decode := func(data string) map[string]any {
		d := json.NewDecoder(bytes.NewBufferString(data))
		d.UseNumber()
		var obj map[string]any
		if err := d.Decode(&obj); err != nil {
			t.Fatal(err)
		}
		return obj
	}
	before, now := decode(old.Data), decode(after.Data)
	current := now["tasks"].([]any)[1].(map[string]any)
	prior := before["tasks"].([]any)[1].(map[string]any)
	if current["note"] != r.Note || current["next"] != r.Next || current["agent"] != r.Agent || len(current["evidence"].([]any)) != 2 {
		t.Fatal(current)
	}
	for _, k := range []string{"date", "agent", "note", "next", "status"} {
		current[k] = prior[k]
	}
	current["evidence"] = current["evidence"].([]any)[:1]
	now["logs"] = now["logs"].([]any)[1:]
	if !reflect.DeepEqual(before, now) {
		t.Fatal("lost legacy fields", now)
	}
	r.Action = "report"
	r.Version = result.Version
	newer := exchange(t, s, r)
	if newer.Error != "" || newer == first {
		t.Fatal(newer)
	}
	var w continuity.Workspace
	if json.Unmarshal([]byte(snapshot(t, s).Data), &w) != nil || len(w.Tasks[1].Evidence) != 2 {
		t.Fatal("duplicate evidence")
	}
	r.Version = 20
	if !strings.Contains(exchange(t, s, r).Error, "进度已变更") {
		t.Fatal("late retry accepted")
	}
}

func TestRejections(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	reject := func(r continuity.Request, want string) {
		t.Helper()
		before := snapshot(t, s)
		if got := exchange(t, s, r); !strings.Contains(got.Error, want) || snapshot(t, s) != before {
			t.Fatal(want, got)
		}
	}
	r := exampleReport()
	reject(continuity.Request{Action: "unknown"}, "无效")
	s.Editing("S2")
	reject(r, "正在编辑")
	if !strings.Contains(exchange(t, s, continuity.Request{Action: "resume"}).Result, "旧进展") {
		t.Fatal("committed read while editing")
	}
	s.Editing("")
	for name, mutate := range map[string]func(*continuity.Request){
		"需人工确认": func(x *continuity.Request) { x.Status = "已完成" },
		"进度已变更": func(x *continuity.Request) { x.Version-- },
		"主线":    func(x *continuity.Request) { x.Task = "S1" },
		"环境":    func(x *continuity.Request) { x.Proof = "" },
		"代码版本":  func(x *continuity.Request) { x.Module = "" },
		"长度":    func(x *continuity.Request) { x.Agent = strings.Repeat("🚢", 16) },
	} {
		bad := r
		mutate(&bad)
		reject(bad, name)
	}
	if err := s.Save(strings.Replace(old.Data, "进行中", "已完成", 1), 17); err != nil {
		t.Fatal(err)
	}
	reject(r, "已完成")
	if err := s.Save(strings.Replace(old.Data, "true", "false", 1), 18); err != nil {
		t.Fatal(err)
	}
	reject(r, "允许本机")
	reject(continuity.Request{Action: "resume"}, "允许本机")
}

func TestConcurrentReports(t *testing.T) {
	dir, _ := legacyCopy(t)
	s := testStore(t, dir)
	s.Editing("S1")
	replies := make(chan continuity.Reply, 16)
	for i := range 16 {
		go func() {
			r := exampleReport()
			if i%2 == 1 {
				r.Note = "另一份汇报"
			}
			got, _ := s.core.Handle(r)
			replies <- got
		}()
	}
	successes := 0
	var first string
	for range 16 {
		got := <-replies
		if got.Error == "" {
			if successes > 0 && first != got.Result {
				t.Fatal("two winners")
			}
			first = got.Result
			successes++
		} else if !strings.Contains(got.Error, "进度已变更") {
			t.Fatal(got)
		}
	}
	if successes != 8 || snapshot(t, s).Version != 18 {
		t.Fatal("expected one write", successes)
	}
}

func TestDesktopRace(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	// Both writers start from task version 20. An unrelated theme change
	// could legitimately commit before the report and allow both writes.
	desktop := strings.Replace(old.Data, `"date":20`, `"date":21`, 1)
	done := make(chan error, 1)
	go func() { done <- s.Save(desktop, old.Version) }()
	reply, changed := s.core.Handle(exampleReport())
	err := <-done
	got := snapshot(t, s)
	if got.Version != 18 || changed == (err == nil) || changed != (reply.Error == "") || (!changed && got.Data != desktop) || (changed && !strings.Contains(got.Data, "新进展")) {
		t.Fatal(got, reply, err)
	}
}

func TestUnixCLI(t *testing.T) {
	dir, _ := legacyCopy(t)
	s := testStore(t, dir)
	socketDir, err := os.MkdirTemp("/tmp", "pb07-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(socketDir)
	var notifications atomic.Int32
	notified := make(chan struct{}, 1)
	s.changed = func() {
		if notifications.Add(1) == 1 {
			notified <- struct{}{}
		}
	}
	l := s.start(socketDir)
	if l == nil {
		t.Fatal("listen")
	}
	defer l.Close()
	args := []string{"report", "--task", "S2", "--version", "20", "--agent", "甲", "--status", "等我确认", "--note", "进度", "--next", "继续"}
	for _, cmd := range [][]string{{"resume"}, args, args} {
		if err := agentCLI(socketDir, cmd); err != nil {
			t.Fatal(err)
		}
	}
	l.Close()
	if err := agentCLI(socketDir, args); err == nil || !strings.Contains(err.Error(), "请先打开") {
		t.Fatal("offline", err)
	}
	select {
	case <-notified:
	case <-time.After(time.Second):
		t.Fatal("missing refresh")
	}
	if notifications.Load() != 1 || snapshot(t, s).Version != 18 {
		t.Fatal("duplicate refresh or write")
	}
}

func TestFailedCommitCanRetry(t *testing.T) {
	dir, old := legacyCopy(t)
	s := testStore(t, dir)
	db, err := sql.Open("sqlite", filepath.Join(s.dir, "planbuoy.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TRIGGER reject_update BEFORE UPDATE ON workspace BEGIN SELECT RAISE(ABORT,'test failure'); END"); err != nil {
		t.Fatal(err)
	}
	r := exampleReport()
	if got, changed := s.core.Handle(r); changed || got.Error == "" || snapshot(t, s) != old {
		t.Fatal("false receipt", got)
	}
	if _, err := db.Exec("DROP TRIGGER reject_update"); err != nil {
		t.Fatal(err)
	}
	if got, changed := s.core.Handle(r); !changed || got.Error != "" || snapshot(t, s).Version != 18 {
		t.Fatal("retry", got)
	}
}
