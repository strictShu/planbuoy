package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDocumentCheckStatesAndHandoff(t *testing.T) {
	dir := t.TempDir()
	s, e := openStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	defer s.db.Close()
	var root fields
	if json.Unmarshal([]byte(seed), &root) != nil {
		t.Fatal("seed")
	}
	var tasks []map[string]any
	json.Unmarshal(root["tasks"], &tasks)
	p := filepath.Join(dir, "demo.md")
	os.WriteFile(p, []byte("# 交接\n决定\n"), 0600)
	tasks[0]["document"] = map[string]any{"location": p, "section": "交接", "state": "未核对", "checkedAt": 0}
	raw, _ := json.Marshal(tasks)
	root["tasks"] = raw
	data, _ := json.Marshal(root)
	if e = s.Save(string(data), 0); e != nil {
		t.Fatal(e)
	}
	check := func(confirm bool, state string) documentRecord {
		t.Helper()
		d, err := s.VerifyDocument("PB-1", 10, p, "交接", confirm)
		if err != nil || d.State != state {
			t.Fatal(d, err)
		}
		tasks[0]["document"] = d
		root["tasks"], _ = json.Marshal(tasks)
		data, _ := json.Marshal(root)
		if e = s.Save(string(data), snapshot(t, s).Version); e != nil {
			t.Fatal(e)
		}
		return d
	}
	first := check(false, "已核对")
	if err := os.WriteFile(p, []byte("# 交接\n变化-机密\n"), 0600); err != nil {
		t.Fatal(err)
	}
	check(false, "变化待核实")
	if err := os.WriteFile(p, []byte("# 交接\n再次变化-机密\n"), 0600); err != nil {
		t.Fatal(err)
	}
	changed := check(true, "变化待核实")
	if first.Digest != changed.Digest {
		t.Fatal("lost baseline")
	}
	check(true, "已核对")
	if err := os.Remove(p); err != nil {
		t.Fatal(err)
	}
	out, _ := s.handle(agentRequest{Action: "resume"})
	text, err := s.Handoff("PB-1", 10)
	var result struct {
		Summary string
		Handoff struct {
			Role, Open, Goal string
			Document         documentInfo
		}
	}
	if json.Unmarshal([]byte(out.Result), &result) != nil || err != nil || result.Summary != text || result.Handoff.Role != "主线" || result.Handoff.Open == "" || result.Handoff.Goal == "" || result.Handoff.Document.State != "已核对" || strings.Contains(out.Result, "机密") || strings.Contains(out.Result, "digest") {
		t.Fatal(out, err)
	}
	check(false, "不可用")
	if _, err = s.VerifyDocument("PB-1", 9, p, "交接", false); err == nil {
		t.Fatal("stale")
	}
	if _, err = s.VerifyDocument("PB-1", 10, p+"2", "交接", false); err == nil {
		t.Fatal("wrong document")
	}
}

func TestOnlyExplicitHeading(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "demo.md")
	for _, data := range []string{"## 交接中", "## 交接\n# 交接", "~~~\n# 交接\n~~~", "正文提到交接"} {
		if e := os.WriteFile(p, []byte(data), 0600); e != nil {
			t.Fatal(e)
		}
		if documentDigest(p, "交接") != "" {
			t.Fatal(data)
		}
	}
	if e := os.WriteFile(p, []byte("# 交接"), 0600); e != nil {
		t.Fatal(e)
	}
	if e := os.Symlink(p, p+".md"); e != nil {
		t.Fatal(e)
	}
	for _, path := range []string{p + ".md", "https://invalid.invalid/doc.md", "demo.md", dir} {
		if documentDigest(path, "交接") != "" {
			t.Fatal(path)
		}
	}
}
