package menu

import (
	"cmp"
	"encoding/json"
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/evidence"
)

type State struct {
	continuity.Workspace
	Engineering map[string]continuity.Project
	Projects    []string
}

type Round struct {
	Active  []*continuity.Task
	Changed func() bool
}

type Reader func(*State, string, continuity.Project) Round

var menuAlias = regexp.MustCompile(`^接续-[a-f0-9]{8}$`)
var routeSuffix = regexp.MustCompile(`[ ]*([vV]?[0-9]+([.][0-9]+)* *)?开发路线$`)

func (w *State) projectLabel(project string) string {
	if !menuAlias.MatchString(project) {
		return cmp.Or(project, "收集箱")
	}
	name := ""
	for _, p := range w.Plans {
		if p.Project != project || p.Demo {
			continue
		}
		if name != "" {
			return "接续项目"
		}
		name = strings.TrimSpace(routeSuffix.ReplaceAllString(p.Title, ""))
	}
	return cmp.Or(name, "接续项目")
}

func (w *State) selection(read Reader) (*continuity.Task, string, Round) {
	t := w.Find(w.Continuity.Current)
	if t == nil {
		t = w.Find(w.Focus)
	}
	if t == nil {
		return nil, "", Round{}
	}
	var slot string
	var project continuity.Project
	matches := 0
	for key, p := range w.Engineering {
		if p.Project == t.Project {
			slot, project = key, p
			matches++
		}
	}
	valid := matches == 1 && project.Threads != nil && continuity.ValidRelation(&w.Workspace, project)
	interrupt := len(w.Continuity.Stack) > 0 || t.Intent == "临时插单"
	if valid && project.Continuation != nil {
		c := project.Continuation
		if w.Continuity.Current == "" {
			t = w.Find(c.Current)
		}
		interrupt = interrupt || (c.Current == t.ID && len(c.Stack) > 0)
	}
	var round Round
	if valid && read != nil && w.AllowCLI && w.AllowTasks && !t.Demo {
		round = read(w, slot, project)
	}
	if interrupt {
		return t, "当前插单", round
	}
	if len(round.Active) > 0 {
		label := "本轮进行中"
		if len(round.Active) > 1 {
			label = "本轮动态"
		}
		return round.Active[0], label, round
	}
	if t.ID == w.Focus || t.ID == w.Continuity.Projects[t.Project] {
		return t, "当前主线", round
	}
	return t, "当前关注", round
}

// Only committed CLI reports count as reports. Manual edits and focus changes
// must not move a task ahead of another round item.
func (w *State) reports() map[string]int64 {
	dates := map[string]int64{}
	for _, raw := range w.Logs {
		var l struct {
			ID, Project, Action string
			Date                int64
		}
		if json.Unmarshal(raw, &l) == nil && strings.Contains(l.Action, " · CLI 汇报 · ") {
			key := l.Project + "\x00" + l.ID
			dates[key] = max(dates[key], l.Date)
		}
	}
	return dates
}

// Build derives reminders, primary task and click targets from the same
// committed version. Reader only contributes verified round associations.
func Build(snap continuity.Snapshot, read Reader, watch *func() bool) (continuity.ReviewList, []byte, error) {
	var w State
	var list continuity.ReviewList
	if err := json.Unmarshal([]byte(snap.Data), &w); err != nil {
		return list, nil, err
	}
	reports := w.reports()
	report := func(t *continuity.Task) int64 { return reports[t.Project+"\x00"+t.ID] }
	selected, label, round := w.selection(read)
	if watch != nil {
		*watch = round.Changed
	}
	sort.SliceStable(round.Active, func(i, j int) bool { return report(round.Active[i]) > report(round.Active[j]) })
	if label == "本轮动态" {
		selected = round.Active[0]
		if report(selected) > 0 {
			label = "本轮最近汇报"
		}
	}
	list = w.Reminders(snap.Version)
	if list.Count != len(list.Items) {
		return list, nil, errors.New("inconsistent reminder list")
	}
	counts := []int{list.Count, 0, 0}
	for _, t := range w.Tasks {
		if t.Demo {
			continue
		}
		switch t.Status {
		case "进行中":
			counts[1]++
		case "已阻塞":
			counts[2]++
		}
	}
	panel := map[string]any{"version": list.Version, "reviewCount": list.Count, "counts": counts, "current": list.Current, "theme": w.Theme}
	if list.Count == 1 {
		panel["singleReview"] = list.Items[0].Task
	}
	if t := selected; t != nil {
		summary, err := w.ProjectSummary(t)
		if err != nil {
			return list, nil, err
		}
		next := t.Next
		if t.Status == "等我确认" {
			next = cmp.Or(t.Question, next)
		}
		if t.Status == "已完成" {
			next = "已完成。"
		}
		if c := evidence.Checks(t.Evidence); t.Status == "进行中" && len(c) > 0 && c[0].State == "待复验" {
			x := c[0]
			next = "待复验 · " + x.Module + " " + x.Revision + "（" + x.Environment + "）\n" + t.Next
		}
		project := w.projectLabel(t.Project)
		if menuAlias.MatchString(t.Project) {
			summary = strings.ReplaceAll(summary, t.Project, project)
		}
		stamp := ""
		if at := report(t); at >= 1000000000000 {
			stamp = "汇报 " + time.UnixMilli(at).Format("01-02 15:04:05")
		} else if t.Date >= 1000000000000 {
			stamp = "更新 " + time.UnixMilli(t.Date).Format("01-02 15:04:05")
		}
		main := map[string]any{"id": t.ID, "title": t.Title, "project": project, "label": label, "note": t.Note, "stamp": stamp, "agent": t.Agent, "status": t.Status, "next": next, "summary": summary, "demo": t.Demo}
		for i := range w.Plans {
			p := &w.Plans[i]
			if p.Project != t.Project || p.Demo != t.Demo {
				continue
			}
			if _, matched := p.Position(t.ID); matched != nil {
				main["step"] = matched.Code + " · " + matched.Priority
				main["route"] = p.ID
				break
			}
		}
		panel["main"] = main
	}
	rows := []map[string]string{}
	seen := map[string]bool{}
	if selected != nil {
		seen[selected.ID] = true
	}
	add := func(t *continuity.Task, tag string) {
		if t.Demo || seen[t.ID] || len(rows) >= 2 {
			return
		}
		seen[t.ID] = true
		rows = append(rows, map[string]string{"id": t.ID, "title": t.Title, "status": t.Status, "agent": t.Agent, "project": w.projectLabel(t.Project), "tag": tag})
	}
	for _, t := range round.Active {
		add(t, "本轮")
	}
	for _, status := range []string{"等我确认", "进行中", "待办"} {
		for i := range w.Tasks {
			if w.Tasks[i].Status == status {
				add(&w.Tasks[i], "")
			}
		}
	}
	panel["rows"] = rows
	data, err := json.Marshal(panel)
	return list, data, err
}
