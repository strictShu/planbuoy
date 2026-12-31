package continuity

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"planbuoy.local/desktop/internal/evidence"
)

// Only these fields are public. Local fingerprints never enter a reply.
type DocumentInfo struct {
	Location  string `json:"location"`
	Section   string `json:"section"`
	State     string `json:"state"`
	CheckedAt int64  `json:"checkedAt"`
}
type DocumentRecord struct {
	DocumentInfo
	Digest  string `json:"digest,omitempty"`
	Pending string `json:"pending,omitempty"`
}
type Task struct {
	Document                                      *DocumentRecord
	Question, Reference, Intent                   string
	ID, Title, Project, Status, Note, Next, Agent string
	Date                                          int64
	Demo                                          bool
	Modules, Deps                                 []string
	Evidence                                      []evidence.Record
}
type Step struct{ Code, Priority, Title, TaskID string }
type Phase struct {
	Code, Title, Note string
	Steps             []Step
}
type Plan struct {
	ID, Project, Title, Goal, Cursor, Start string
	Demo                                    bool
	Phases                                  []Phase
}
type Workspace struct {
	scoped       *Continuation
	scopeProject string
	Theme        string
	AllowTasks   bool
	Continuity   Selection
	AllowCLI     bool
	Focus        string
	Tasks        []Task
	Plans        []Plan
	Logs         []json.RawMessage
}

func (w *Workspace) Find(id string) *Task {
	for i := range w.Tasks {
		if w.Tasks[i].ID == id {
			return &w.Tasks[i]
		}
	}
	return nil
}
func (p *Plan) Position(id string) (*Phase, *Step) {
	if id != "" {
		for i := range p.Phases {
			ph := &p.Phases[i]
			for j := range ph.Steps {
				if ph.Steps[j].TaskID == id {
					return ph, &ph.Steps[j]
				}
			}
		}
	}
	return nil, nil
}
func (w *Workspace) context(p *Plan, ph *Phase) []string {
	title := p.Project + " / " + p.Title
	if p.Demo {
		title += "（示例路线）"
	}
	cur, recorded := p.Position(p.Cursor)
	checkpoint := "尚未记录具体断点，不能推断已完成哪一项。"
	if cur == nil {
		cur = &p.Phases[0]
		for i := range p.Phases {
			if p.Phases[i].Code == p.Start {
				cur = &p.Phases[i]
				break
			}
		}
	} else if t := w.Find(p.Cursor); t != nil && (w.scopeProject == "" || t.Project == w.scopeProject) {
		checkpoint = "上次断点　" + recorded.Code + " " + t.Title + " · " + t.Status
	}
	var order []string
	for _, item := range p.Phases {
		label := item.Code + " " + item.Title
		if item.Note != "" && len(item.Steps) == 0 {
			label += "（" + item.Note + "）"
		}
		order = append(order, label)
	}
	lines := []string{title, "验收目标　" + p.Goal, "阶段顺序　" + strings.Join(order, " → "), "当前阶段　" + cur.Code + " " + cur.Title, checkpoint, ph.Code + " 阶段的计划顺序"}
	for _, st := range ph.Steps {
		name, status := st.Title, "进度待核实"
		if t := w.Find(st.TaskID); t != nil && (w.scopeProject == "" || t.Project == w.scopeProject) {
			name, status = t.Title, t.Status
			if c := evidence.Checks(t.Evidence); len(c) > 0 && c[0].State == "待复验" {
				status += " · 待复验"
			}
		}
		lines = append(lines, strings.Join([]string{st.Code, st.Priority, name, "·", status}, " "))
	}
	return lines
}
func fallback(value, other string) string {
	if value == "" {
		return other
	}
	return value
}

func (w *Workspace) Result(t *Task) Reply {
	items := evidence.Checks(t.Evidence)
	out := map[string]any{"task": t.ID, "title": t.Title, "project": t.Project, "status": t.Status, "version": t.Date, "next": t.Next, "note": t.Note, "checks": items}
	if w.scoped != nil {
		out["continuation"] = w.scoped
	}
	var lines []string
	for i := range w.Plans {
		p := &w.Plans[i]
		if w.scopeProject != "" && (p.Project != w.scopeProject || p.Demo) {
			continue
		}
		if w.scoped != nil {
			projected := *p
			for _, f := range append([]Frame{{Task: w.scoped.Current}}, w.scoped.Stack...) {
				if _, matched := p.Position(f.Task); matched != nil {
					projected.Cursor = f.Task
					break
				}
			}
			p = &projected
		}
		if ph, st := p.Position(t.ID); st != nil {
			out["goal"], out["phase"], out["step"], out["priority"] = p.Goal, ph.Code, st.Code, st.Priority
			lines = append(w.context(p, ph), "交接任务　"+st.Code+" · "+st.Priority)
			break
		}
	}
	if len(lines) == 0 && t.Project != "" {
		lines = append(lines, t.Project)
	}
	lines = append(lines, t.Title, "状态　"+t.Status, "最近进展　"+fallback(t.Note, "未记录"))
	for _, c := range items {
		text := []string{c.State, c.Module, c.Revision}
		if c.Environment != "" {
			text = append(text, c.Environment)
		}
		proof := "暂无验证依据"
		if c.Previous != nil {
			proof = "依据（" + c.Previous.Revision + "）" + c.Previous.Proof
		}
		lines = append(lines, strings.Join(append(text, proof), " · "))
	}
	lines = append(lines, "下一步　"+fallback(t.Next, "待确认"))
	if len(t.Modules) > 0 {
		lines = append(lines, "相关模块　"+strings.Join(t.Modules, "、"))
	}
	for _, field := range []struct{ k, label, value string }{{"intent", "意图", t.Intent}, {"question", "待定问题", t.Question}, {"reference", "资料", t.Reference}} {
		if field.value != "" {
			out[field.k] = field.value
			lines = append(lines, field.label+"　"+field.value)
		}
	}
	var blocked []string
	for _, id := range t.Deps {
		dep := w.Find(id)
		if dep == nil || w.scopeProject != "" && dep.Project != w.scopeProject {
			blocked = append(blocked, "")
		} else if dep.Status != "已完成" {
			blocked = append(blocked, dep.Title)
		}
	}
	if len(blocked) > 0 {
		lines = append(lines, "尚需完成　"+strings.Join(blocked, "、"))
	}
	if t.Demo {
		lines = append(lines, "（PlanBuoy 示例任务）")
	}
	current := fallback(w.Continuity.Current, w.Focus)
	main := w.Focus
	if w.scopeProject != "" {
		main = w.Continuity.Projects[w.scopeProject]
		if w.scoped != nil {
			current = w.scoped.Current
		} else if ct := w.Find(current); ct == nil || ct.Project != w.scopeProject {
			current = ""
		}
	}
	if !w.AllowTasks && current != t.ID {
		current = ""
	}
	role := "仅浏览"
	switch {
	case t.ID == main && t.ID == current:
		role = "主线且当前"
	case t.ID == main:
		role = "主线"
	case t.ID == current:
		role = "当前插单"
		if w.scoped != nil && len(w.scoped.Stack) == 0 {
			role = "当前关注"
		}
	}
	gaps := []string{}
	if len(items) == 0 {
		gaps = append(gaps, "暂无验证依据")
	}
	for _, c := range items {
		if c.State != "已验证" {
			gaps = append(gaps, strings.TrimSpace(c.Module+" "+c.Revision+" "+c.Environment)+" 尚需验证")
		}
	}
	for _, title := range blocked {
		gaps = append(gaps, "前置未完成 · "+fallback(title, "任务缺失"))
	}
	var doc *DocumentInfo
	if t.Document != nil {
		d := t.Document.DocumentInfo
		switch d.State {
		case "已核对", "变化待核实", "不可用":
		default:
			d.State = "未核对"
		}
		doc = &d
		if d.State != "已核对" {
			gaps = append(gaps, "资料"+d.State)
		}
		lines = append(lines, "资料位置　"+d.Location+" · 章节　"+d.Section+" · 最近核对状态　"+d.State)
	}
	if len(gaps) > 0 {
		lines = append(lines, "依据缺口　"+strings.Join(gaps, "、"))
	}
	if c := w.scoped; c != nil {
		active := w.Find(c.Current)
		lines = append(lines, "工程接续　"+active.Title+" · "+active.Status)
		if c.From != "" {
			lines = append(lines, "刚处理　"+w.Find(c.From).Title)
			if c.LeftVersion > 0 && active.Date != c.LeftVersion {
				lines = append(lines, "离开后有更新")
			}
		}
		if active.Next != "" {
			lines = append(lines, "当前记录的下一步　"+active.Next)
		}
		for i, f := range c.Stack {
			lines = append(lines, fmt.Sprintf("返回顺序 %d　%s", i+1, w.Find(f.Task).Title))
		}
	}
	out["handoff"] = map[string]any{"task": t.ID, "version": t.Date, "project": t.Project, "goal": t.Title, "done": t.Note, "open": t.Question, "checks": items, "gaps": gaps, "next": t.Next, "reference": t.Reference, "main": main, "current": current, "role": role, "document": doc}
	header := fmt.Sprintf("%s · %s · 版本 %d · %s", fallback(t.Project, "收集箱"), t.ID, t.Date, role)
	out["summary"] = header + "\n主线　" + fallback(main, "未设置") + " · 当前　" + fallback(current, "未提供") + "\n" + strings.Join(lines, "\n")
	data, _ := json.MarshalIndent(out, "", "  ")
	return Reply{Result: string(data)}
}

// The desktop copy action is local and independent of external CLI grants.
func (s *Service) Handoff(id string, version int64) (string, error) {
	w, t, err := s.CommittedTask(id, version)
	if err != nil {
		return "", err
	}
	w.AllowTasks = true
	var out struct{ Summary string }
	err = json.Unmarshal([]byte(w.Result(t).Result), &out)
	return out.Summary, err
}
func (s *Service) CommittedTask(id string, version int64) (*Workspace, *Task, error) {
	snap, err := s.repo.Load()
	if err != nil {
		return nil, nil, err
	}
	var w Workspace
	if err = json.Unmarshal([]byte(snap.Data), &w); err != nil {
		return nil, nil, err
	}
	t := w.Find(id)
	if t == nil || t.Date != version {
		return nil, nil, errors.New("任务已变化，请重新打开")
	}
	return &w, t, nil
}

// ProjectSummary limits a local menu copy to the selected task's own project.
func (w Workspace) ProjectSummary(t *Task) (string, error) {
	w.scopeProject = t.Project
	var out struct{ Summary string }
	err := json.Unmarshal([]byte(w.Result(t).Result), &out)
	return out.Summary, err
}
