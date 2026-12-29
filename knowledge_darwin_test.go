package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
)

const sampleSource = "---\ntitle: 首版验收\nslug: sample-v1\n---\n## 能力\n|名称|范围|\n|---|---|\n|首页|查看[示例](./资料.md)|\n|计划|原文标记|\n## 其他\n备注\n"

func TestKnowledgeTable(t *testing.T) {
	v, e := readTable([]byte(sampleSource), "sample-v1", "能力")
	if e != nil || len(v.Rows) != 2 || v.Rows[0].Line != 8 || v.Rows[0].Text != "查看[示例](./资料.md)" {
		t.Fatal(e, v)
	}
	for _, s := range []string{
		sampleSource + "## 能力\n", strings.Replace(sampleSource, "## 能力", "### 能力", 1),
		strings.Replace(sampleSource, "计划", "首页", 1), strings.Replace(sampleSource, "sample-v1", "foreign", 1),
		strings.Replace(sampleSource, "原文标记", "错误|表格", 1), strings.Replace(sampleSource, "首页", "/private", 1),
		strings.Replace(sampleSource, "## 能力", "~~~\n## 能力\n~~~", 1),
	} {
		if _, e = readTable([]byte(s), "sample-v1", "能力"); e == nil {
			t.Fatal("ambiguous source")
		}
	}
	for _, path := range []string{"/doc.md", "../doc.md", "x/../doc.md", ".private/doc.md", "doc.txt", "http://example.com/a.md"} {
		if sourceLocation(path, "sample-v1", "能力") {
			t.Fatal(path)
		}
	}
}

func sourceFixture(t *testing.T) (*Store, sourceRequest, string) {
	t.Helper()
	home, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	root := filepath.Join(home, "project")
	dir := filepath.Join(home, "Library/Application Support/PlanBuoy Preview 0.9.2")
	state := filepath.Join(home, "Library/Application Support/PlanBuoy Codex", sourceHash([]byte(root)))
	for _, p := range []string{root, state} {
		if err = os.MkdirAll(p, 0700); err != nil {
			t.Fatal(err)
		}
	}
	s := testStore(t, dir)
	s.preview = ""
	if err = s.Save(emptyWorkspace, 0); err != nil {
		t.Fatal(err)
	}
	r := sourceRequest{Op: "bind", Project: "本项目", Key: "project-a", Root: root, File: "doc.md", Section: "能力", Slug: "sample-v1"}
	for _, pair := range [][2]string{{r.Project, r.Key}, {"其他项目", "project-b"}} {
		reply := exchange(t, s, agentRequest{Action: "start", Project: pair[0], Key: pair[1], Session: "a", Title: "当前", Agent: "Codex"})
		if reply.Error != "" {
			t.Fatal(reply.Error)
		}
	}
	stamp := func(path string) []uint64 {
		info, e := os.Stat(path)
		if e != nil {
			t.Fatal(e)
		}
		st := info.Sys().(*syscall.Stat_t)
		return []uint64{uint64(st.Dev), st.Ino}
	}
	exe, _ := os.Executable()
	grant := filepath.Join(state, "grant.json")
	data, _ := json.Marshal(map[string]any{"normal": true, "home": home, "project": r.Project, "key": r.Key, "root": root, "trial": dir, "state": stamp(state), "binary": exe,
		"ids": [][]uint64{stamp(root), stamp(dir), stamp(filepath.Join(dir, "planbuoy.db")), stamp(exe)}})
	if err = os.WriteFile(grant, data, 0600); err != nil {
		t.Fatal(err)
	}
	return s, r, grant
}

func TestKnowledgeLifecycle(t *testing.T) {
	s, r, grant := sourceFixture(t)
	before := snapshot(t, s)
	path := filepath.Join(r.Root, r.File)
	put := func(data string) {
		t.Helper()
		if e := os.WriteFile(path, []byte(data), 0600); e != nil {
			t.Fatal(e)
		}
	}
	call := func(op, token, state string) sourceReport {
		t.Helper()
		req := r
		req.Op, req.Token = op, token
		_, report, e := s.source(req, false)
		if state == "" {
			if e == nil {
				t.Fatal("unexpected success", op)
			}
		} else if e != nil || report.State != state {
			t.Fatal(op, e, report)
		}
		raw, _ := json.Marshal(report)
		for _, secret := range []string{"原文标记", r.Root, r.Key, "资料.md"} {
			if strings.Contains(string(raw), secret) {
				t.Fatal("content leaked")
			}
		}
		return report
	}
	for _, p := range []string{"示例", "旧项目", r.Project, "其他项目"} {
		if s.Knowledge(p).State != "未关联" {
			t.Fatal(p)
		}
	}
	put(sampleSource)
	first := call("bind", "", "已核对")
	if len(first.Rows) != 2 {
		t.Fatal(first)
	}
	raw, e := os.ReadFile(s.sourcePath(lookupKey(r.Key)))
	if e != nil || strings.Contains(string(raw), "原文标记") {
		t.Fatal("stored body")
	}
	s2 := testStore(t, s.dir)
	if v := s2.Knowledge(r.Project); len(v.Rows) != 2 || v.Rows[1].Text != "原文标记" {
		t.Fatal(v)
	}
	if s2.Knowledge("其他项目").State != "未关联" {
		t.Fatal("cross project")
	}
	put(strings.Replace(sampleSource, "## 能力", "\n## 能力", 1) + "外部变化")
	if call("check", "", "已核对").Rows[0].Line != 9 {
		t.Fatal("stale line")
	}
	changed := strings.Replace(sampleSource, "|计划|原文标记|", "|新增|其他|", 1)
	changed = strings.Replace(changed, "查看", "核对", 1)
	put(changed)
	review := call("check", "", "变化待核实")
	if review.Token == "" || len(review.Changes) != 3 || review.Rows[2].Line != 0 || review.Rows[2].Change != "删除" {
		t.Fatal(review)
	}
	if call("bind", "", "变化待核实").Token != review.Token {
		t.Fatal("rebind accepted changes")
	}
	put(changed + "## 能力\n")
	call("check", "", "不可用")
	if e = os.Remove(path); e != nil {
		t.Fatal(e)
	}
	call("check", "", "不可用")
	hint := exchange(t, s, agentRequest{Action: "key-resume", Key: r.Key, Project: r.Project})
	if !strings.Contains(hint.Result, "./pb-source check") || strings.Contains(hint.Result, r.Root) {
		t.Fatal("hint missing or unsafe")
	}
	for _, req := range []agentRequest{{Action: "resume"}, {Action: "key-resume", Key: "project-b"}} {
		if strings.Contains(exchange(t, s, req).Result, "knowledge") {
			t.Fatal("unexpected hint")
		}
	}
	r.File = "moved.md"
	path = filepath.Join(r.Root, r.File)
	put(strings.Replace(changed, "sample-v1", "other", 1))
	call("relocate", "", "不可用")
	put(changed)
	call("relocate", "", "变化待核实")
	call("accept", review.Token, "")
	token := call("check", "", "变化待核实").Token
	put(strings.Replace(changed, "核对", "修改", 1))
	call("accept", token, "")
	token = call("check", "", "变化待核实").Token
	call("accept", token, "已核对")
	call("accept", token, "")
	if e = os.Rename(path, path+".old"); e != nil {
		t.Fatal(e)
	}
	if e = os.Symlink(path+".old", path); e != nil {
		t.Fatal(e)
	}
	call("check", "", "不可用")
	if e = os.Rename(path+".old", path); e != nil {
		t.Fatal(e)
	}
	if snapshot(t, s) != before {
		t.Fatal("workspace changed")
	}
	if e = os.Remove(grant); e != nil {
		t.Fatal(e)
	}
	call("check", "", "")
	if s.Knowledge(r.Project).State != "不可用" || strings.Contains(exchange(t, s, agentRequest{Action: "key-resume", Key: r.Key}).Result, "knowledge") {
		t.Fatal("revoked")
	}
}

func TestKnowledgePermission(t *testing.T) {
	s, r, _ := sourceFixture(t)
	if e := os.WriteFile(filepath.Join(r.Root, r.File), []byte(sampleSource), 0600); e != nil {
		t.Fatal(e)
	}
	if _, _, e := s.source(r, false); e != nil {
		t.Fatal(e)
	}
	before := snapshot(t, s)
	for i, flag := range []string{"allowTasks", "allowCLI"} {
		data := strings.Replace(before.Data, "\""+flag+"\":true", "\""+flag+"\":false", 1)
		if data == before.Data {
			t.Fatal(flag)
		}
		if e := s.Save(data, before.Version+i); e != nil {
			t.Fatal(e)
		}
		if _, _, e := s.source(r, false); e == nil || s.Knowledge(r.Project).State != "不可用" {
			t.Fatal(flag)
		}
	}
}
