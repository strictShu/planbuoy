package continuity

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"planbuoy.local/desktop/internal/validation"
)

// Only opaque lookup digests and task references are persisted.
type Project struct {
	Project      string            `json:"project"`
	Continuation *Continuation     `json:"continuation,omitempty"`
	Threads      map[string]string `json:"threads"`
}

// Called under Service.mu. A scoped report must pass the same checks as a legacy report.
func (s *Service) engineering(snap Snapshot, w *Workspace, r *Request) (Reply, bool, bool) {
	fail := func(msg string) (Reply, bool, bool) { return Reply{Error: msg}, false, false }
	if !validation.ValidKey(r.Key) || (r.Session != "" && !validation.ValidKey(r.Session)) || (r.Interrupt != "" && (!validation.ValidKey(r.Interrupt) || r.Session == "")) {
		return fail("工程键、会话或插单标识无效")
	}
	if r.Question != nil && validation.Units(*r.Question) > 1500 || r.Reference != nil && validation.Units(*r.Reference) > 1500 {
		return fail("待决问题或来源过长")
	}
	var root Fields
	var projects []string
	bindings := map[string]Project{}
	if json.Unmarshal([]byte(snap.Data), &root) != nil || json.Unmarshal(root["projects"], &projects) != nil {
		return fail("工程列表无效")
	}
	if raw := root["engineering"]; raw != nil && (json.Unmarshal(raw, &bindings) != nil || bindings == nil) {
		return fail("工程登记无效")
	}
	key := validation.LookupKey(r.Key)
	project, exists := bindings[key]
	if !exists {
		if r.Action != "start" {
			return fail("工程键未登记")
		}
		if !validation.ValidProject(r.Project) || slices.Contains(projects, r.Project) {
			return fail("项目名无效或已占用，不能自动绑定")
		}
		project = Project{Project: r.Project, Threads: map[string]string{}}
	} else if !slices.Contains(projects, project.Project) || project.Threads == nil || r.Project != "" && project.Project != r.Project {
		return fail("工程键与项目不匹配")
	}
	r.Project = project.Project
	w.normalize()
	id := w.Continuity.Projects[r.Project]
	if IsKeyMove(r.Action) {
		return s.move(snap, w, root, bindings, key, *r)
	}
	w.scopeProject = project.Project
	if r.Action == "resume" {
		if !ValidRelation(w, project) {
			return fail("接续记录已失效，请在工作台核对")
		}
		w.scoped = project.Continuation
	}
	slot := validation.LookupKey(r.Session, r.Interrupt)
	if r.Session != "" {
		id = project.Threads[slot]
	}
	if r.Interrupt != "" {
		parent := w.Find(project.Threads[validation.LookupKey(r.Session, "")])
		if parent == nil || parent.Project != r.Project {
			return fail("找不到插单所属会话")
		}
	}
	t := w.Find(id)
	if id != "" && (t == nil || t.Project != r.Project) {
		return fail("会话任务已删除或移出项目")
	}
	if r.Action != "start" {
		if id == "" || (r.Task != "" && r.Task != id) || (r.Action == "report" && (r.Task == "" || r.Version <= 0)) {
			return fail("工程或会话与任务不匹配")
		}
		r.Task = id
		return Reply{}, false, true
	}
	title, agent := strings.TrimSpace(r.Title), strings.TrimSpace(r.Agent)
	if r.Session == "" || title == "" || agent == "" || validation.Units(title) > 200 || validation.Units(agent) > 30 || validation.Units(r.Note) > 4000 || validation.Units(r.Next) > 1500 || r.Task != "" || r.Version != 0 || r.Status != "" {
		return fail("start 需要会话、任务标题和智能体名称，请核对输入")
	}
	if id != "" {
		if t.Title != title {
			return fail("会话已有不同标题的任务，请先按会话恢复")
		}
		return w.Result(t), false, false
	}
	id = "PB-" + validation.LookupKey(r.Key, r.Session, r.Interrupt)[:16]
	if w.Find(id) != nil {
		return fail("任务标识已占用")
	}
	at := time.Now().UnixMilli()
	row := map[string]any{"id": id, "title": title, "project": r.Project, "agent": agent, "date": at, "note": strings.TrimSpace(r.Note), "next": strings.TrimSpace(r.Next), "status": "进行中", "modules": []string{}, "deps": []string{}}
	if r.Question != nil {
		row["question"] = strings.TrimSpace(*r.Question)
	}
	if r.Reference != nil {
		row["reference"] = strings.TrimSpace(*r.Reference)
	}
	if r.Interrupt != "" {
		row["intent"] = "临时插单"
	}
	var tasks []json.RawMessage
	if json.Unmarshal(root["tasks"], &tasks) != nil {
		return fail("任务列表无效")
	}
	raw, _ := json.Marshal(row)
	root["tasks"], _ = json.Marshal(append([]json.RawMessage{raw}, tasks...))
	project.Threads[slot] = id
	bindings[key] = project
	root["engineering"], _ = json.Marshal(bindings)
	if !exists {
		root["projects"], _ = json.Marshal(append(projects, r.Project))
		for _, field := range []string{"modules", "links"} {
			m := Fields{}
			if root[field] != nil && (json.Unmarshal(root[field], &m) != nil || m == nil) {
				return fail("项目数据无效")
			}
			m[r.Project] = json.RawMessage("[]")
			root[field], _ = json.Marshal(m)
		}
	}
	if w.Continuity.Projects[r.Project] == "" && r.Interrupt == "" {
		w.Continuity.Projects[r.Project] = id
	}
	if w.Focus == "" && len(w.Tasks) == 0 {
		w.Focus = id
		w.Continuity.Current = id
		root["focus"], _ = json.Marshal(id)
	}
	root["continuity"], _ = json.Marshal(w.Continuity)
	entry, _ := json.Marshal(map[string]any{"id": id, "title": title, "project": r.Project, "date": at, "action": agent + " · 对话建项", "note": row["note"], "next": row["next"]})
	root["logs"], _ = json.Marshal(append([]json.RawMessage{entry}, w.Logs...))
	data, err := json.Marshal(root)
	var updated Workspace
	if err != nil || json.Unmarshal(data, &updated) != nil || s.repo.Save(string(data), snap.Version) != nil {
		return fail("未保存，请重新读取工程")
	}
	return updated.Result(updated.Find(id)), true, false
}
