package continuity

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"planbuoy.local/desktop/internal/validation"
)

// focus remains the personal main task so a 0.6 reader can resume it.
type Selection struct {
	Projects map[string]string `json:"projects"`
	Current  string            `json:"current"`
	Stack    []string          `json:"stack"`
}

type Reminder struct {
	Task    string `json:"task"`
	Project string `json:"project"`
	Title   string `json:"title"`
	Status  string `json:"status"`
	Version int64  `json:"version"`
}

type ReviewList struct {
	Version int        `json:"version"`
	Main    string     `json:"main"`
	Current string     `json:"current"`
	Count   int        `json:"count"`
	Items   []Reminder `json:"items"`
}

func (w *Workspace) Reminders(version int) ReviewList {
	items := []Reminder{}
	seen := map[string]bool{}
	for _, t := range w.Tasks {
		if t.Status == "等我确认" && !t.Demo && !seen[t.ID] {
			items = append(items, Reminder{t.ID, t.Project, t.Title, t.Status, t.Date})
			seen[t.ID] = true
		}
	}
	return ReviewList{version, w.Focus, fallback(w.Continuity.Current, w.Focus), len(items), items}
}

// The native system entry can obtain committed reminders even when the
// external CLI is disabled. Omit bodies, evidence, drafts and activity logs.
func (s *Service) Reminders() (ReviewList, error) {
	snap, err := s.repo.Load()
	if err != nil {
		return ReviewList{}, err
	}
	var w Workspace
	if snap.Data != "" {
		if err = json.Unmarshal([]byte(snap.Data), &w); err != nil {
			return ReviewList{}, err
		}
	}
	return w.Reminders(snap.Version), nil
}

// Initialize the old single-focus shape on the first explicit desktop action.
func (w *Workspace) normalize() {
	c := &w.Continuity
	if c.Projects == nil {
		c.Projects = map[string]string{}
	}
	for project, id := range c.Projects {
		if t := w.Find(id); t == nil || t.Project != project {
			delete(c.Projects, project)
		}
	}
	if t := w.Find(w.Focus); t != nil && t.Project != "" && c.Projects[t.Project] == "" {
		c.Projects[t.Project] = t.ID
	}
	if w.Find(c.Current) == nil {
		c.Current = w.Focus
	}
	clean := []string{}
	seen := map[string]bool{c.Current: true}
	for _, id := range c.Stack {
		if w.Find(id) != nil && !seen[id] {
			clean = append(clean, id)
			seen[id] = true
		}
	}
	c.Stack = clean
}

// Continue is bound to the local desktop only. Use the same compare-and-swap
// as report so a delayed click cannot pop a newer interruption or add it twice.
func (s *Service) Continue(op, id, title string, version int) (Snapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	snap, err := s.repo.Load()
	if err != nil {
		return Snapshot{}, err
	}
	if snap.Version != version {
		return Snapshot{}, errors.New("进度已更新，请核对后重试")
	}
	var w Workspace
	var root Fields
	if json.Unmarshal([]byte(snap.Data), &w) != nil || json.Unmarshal([]byte(snap.Data), &root) != nil || root == nil {
		return Snapshot{}, errors.New("工作区格式错误")
	}
	w.normalize()
	c := &w.Continuity
	previous := c.Current
	t := w.Find(id)
	if op == "capture" || op == "interrupt" {
		title = strings.TrimSpace(title)
		if title == "" || validation.Units(title) > 200 {
			return Snapshot{}, errors.New("请输入 1 至 200 字的插单标题")
		}
		at := time.Now().UnixMilli()
		key := fmt.Sprintf("I%d-%d", at, version)
		if w.Find(key) != nil {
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
		if err := SyncSelection(root, previous, op); err != nil {
			return Snapshot{}, err
		}
	}
	data, err := json.Marshal(root)
	if err != nil {
		return Snapshot{}, err
	}
	if err = s.repo.Save(string(data), version); err != nil {
		return Snapshot{}, err
	}
	return Snapshot{version + 1, string(data)}, nil
}
