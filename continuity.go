package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// focus remains the personal main task so a 0.6 reader can resume it.
type continuity struct {
	Projects map[string]string `json:"projects"`
	Current  string            `json:"current"`
	Stack    []string          `json:"stack"`
}

type reminder struct {
	Task    string `json:"task"`
	Project string `json:"project"`
	Title   string `json:"title"`
	Status  string `json:"status"`
	Version int64  `json:"version"`
}

type reviewList struct {
	Version int        `json:"version"`
	Main    string     `json:"main"`
	Current string     `json:"current"`
	Count   int        `json:"count"`
	Items   []reminder `json:"items"`
}

func (w *workspace) reminders(version int) reviewList {
	items := []reminder{}
	seen := map[string]bool{}
	for _, t := range w.Tasks {
		if t.Status == "等我确认" && !t.Demo && !seen[t.ID] {
			items = append(items, reminder{t.ID, t.Project, t.Title, t.Status, t.Date})
			seen[t.ID] = true
		}
	}
	return reviewList{version, w.Focus, fallback(w.Continuity.Current, w.Focus), len(items), items}
}

// The native system entry can obtain committed reminders even when the
// external CLI is disabled. Omit bodies, evidence, drafts and activity logs.
func (s *Store) Reminders() (reviewList, error) {
	snap, err := s.Load()
	if err != nil {
		return reviewList{}, err
	}
	var w workspace
	if snap.Data != "" {
		if err = json.Unmarshal([]byte(snap.Data), &w); err != nil {
			return reviewList{}, err
		}
	}
	return w.reminders(snap.Version), nil
}

// Initialize the old single-focus shape on the first explicit desktop action.
func (w *workspace) normalize() {
	c := &w.Continuity
	if c.Projects == nil {
		c.Projects = map[string]string{}
	}
	for project, id := range c.Projects {
		if t := w.find(id); t == nil || t.Project != project {
			delete(c.Projects, project)
		}
	}
	if t := w.find(w.Focus); t != nil && t.Project != "" && c.Projects[t.Project] == "" {
		c.Projects[t.Project] = t.ID
	}
	if w.find(c.Current) == nil {
		c.Current = w.Focus
	}
	clean := []string{}
	seen := map[string]bool{c.Current: true}
	for _, id := range c.Stack {
		if w.find(id) != nil && !seen[id] {
			clean = append(clean, id)
			seen[id] = true
		}
	}
	c.Stack = clean
}

// Continue is bound to the local desktop only. Use the same compare-and-swap
// as report so a delayed click cannot pop a newer interruption or add it twice.
func (s *Store) Continue(op, id, title string, version int) (Snapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	snap, err := s.Load()
	if err != nil {
		return Snapshot{}, err
	}
	if snap.Version != version {
		return Snapshot{}, errors.New("进度已更新，请核对后重试")
	}
	var w workspace
	var root fields
	if json.Unmarshal([]byte(snap.Data), &w) != nil || json.Unmarshal([]byte(snap.Data), &root) != nil || root == nil {
		return Snapshot{}, errors.New("工作区格式错误")
	}
	w.normalize()
	c := &w.Continuity
	previous := c.Current
	t := w.find(id)
	if op == "capture" || op == "interrupt" {
		title = strings.TrimSpace(title)
		if title == "" || units(title) > 200 {
			return Snapshot{}, errors.New("请输入 1 至 200 字的插单标题")
		}
		at := time.Now().UnixMilli()
		key := fmt.Sprintf("I%d-%d", at, version)
		if w.find(key) != nil {
			return Snapshot{}, errors.New("任务编号已存在")
		}
		project, status := "", "待办"
		if op == "interrupt" {
			if t == nil {
				return Snapshot{}, errors.New("请选择处理插单的项目任务")
			}
			project, status = t.Project, "进行中"
		}
		raw, err := json.Marshal(map[string]any{
			"id": key, "title": title, "project": project, "status": status,
			"agent": "我", "note": "", "next": "", "date": at,
			"modules": []string{}, "deps": []string{}, "intent": "只讨论",
		})
		if err != nil {
			return Snapshot{}, err
		}
		var tasks []json.RawMessage
		if err = json.Unmarshal(root["tasks"], &tasks); err != nil {
			return Snapshot{}, err
		}
		root["tasks"], _ = json.Marshal(append([]json.RawMessage{raw}, tasks...))
		id = key
	} else if op != "return" && t == nil {
		return Snapshot{}, errors.New("未找到任务")
	}
	switch op {
	case "capture": // Inbox only. Keep all active choices.
	case "project":
		if t.Project == "" {
			return Snapshot{}, errors.New("请先关联项目")
		}
		c.Projects[t.Project] = id
	case "interrupt", "now":
		if c.Current != id {
			var stack []string
			if c.Current != "" {
				stack = append(stack, c.Current)
			}
			for _, prior := range c.Stack {
				if prior != id {
					stack = append(stack, prior)
				}
			}
			c.Stack = stack
		}
		c.Current = id
	case "return-main":
		if id != w.Focus || t.Status == "已完成" {
			return Snapshot{}, errors.New("个人主线已变化，请核对后重试")
		}
		// Explicitly resume the personal main, not just the latest nested interruption.
		// The other tasks and their private notes remain available.
		c.Current = id
		for i, prior := range c.Stack {
			if prior == id {
				c.Stack = c.Stack[i+1:]
				break
			}
		}
	case "return":
		if len(c.Stack) == 0 {
			return Snapshot{}, errors.New("没有暂存的讨论")
		}
		c.Current, c.Stack = c.Stack[0], c.Stack[1:]
	default:
		return Snapshot{}, errors.New("未知接续操作")
	}
	if c.Stack == nil {
		c.Stack = []string{}
	}
	root["continuity"], _ = json.Marshal(c)
	if previous != c.Current {
		if err := syncSelection(root, previous, op); err != nil {
			return Snapshot{}, err
		}
	}
	data, err := json.Marshal(root)
	if err != nil {
		return Snapshot{}, err
	}
	if err = s.Save(string(data), version); err != nil {
		return Snapshot{}, err
	}
	return Snapshot{version + 1, string(data)}, nil
}

// This private table is never part of workspace.data, the IPC reply or logs.
// The empty key records the last viewed task, independently of progress.
func (s *Store) Private(id string) (string, error) {
	var text string
	var exists int
	if err := s.db.QueryRow("SELECT count(*) FROM sqlite_master WHERE type='table' AND name='local_notes'").Scan(&exists); err != nil || exists == 0 {
		return "", err
	}
	err := s.db.QueryRow("SELECT body FROM local_notes WHERE task=?", id).Scan(&text)
	if err == sql.ErrNoRows {
		return "", nil
	}
	return text, err
}
func (s *Store) SavePrivate(id, text string) error {
	if units(text) > 20000 {
		return errors.New("草稿过长")
	}
	if _, err := s.db.Exec("CREATE TABLE IF NOT EXISTS local_notes(task TEXT PRIMARY KEY,body TEXT NOT NULL)"); err != nil {
		return err
	}
	_, err := s.db.Exec("INSERT INTO local_notes(task,body) VALUES(?,?) ON CONFLICT(task) DO UPDATE SET body=excluded.body", id, text)
	return err
}
