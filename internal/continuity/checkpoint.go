package continuity

import (
	"encoding/json"
	"errors"
	"strings"
	"time"

	"planbuoy.local/desktop/internal/evidence"
	"planbuoy.local/desktop/internal/validation"
)

// Editing only conveys the open editor's task id. Draft content stays in Vue.
func (s *Service) Editing(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.editing = id
}

func (s *Service) Handle(r Request) (Reply, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	reject := func(msg string) (Reply, bool) { return Reply{Error: msg}, false }
	snap, err := s.repo.Load()
	if err != nil {
		return reject(err.Error())
	}
	var w Workspace
	if snap.Data != "" && json.Unmarshal([]byte(snap.Data), &w) != nil {
		return reject("工作区格式错误")
	}
	if !w.AllowCLI {
		return reject("请在 PlanBuoy 偏好设置中允许本机 CLI")
	}
	keyResume := r.Action == "key-resume"
	if IsKeyMove(r.Action) || r.Key != "" || r.Action == "start" || r.Action == "key-resume" || r.Action == "key-report" || r.Session != "" || r.Interrupt != "" || r.Question != nil || r.Reference != nil {
		if !w.AllowTasks {
			return reject("请在偏好设置中允许按任务接入")
		}
		if r.Action == "key-resume" {
			r.Action = "resume"
		}
		if r.Action == "key-report" {
			r.Action = "report"
		}
		reply, changed, proceed := s.engineering(snap, &w, &r)
		if !proceed {
			return reply, changed
		}
	}
	// Existing installations only granted access to the main task.
	explicitTask := r.Task != "" && (r.Action == "resume" || r.Project != "")
	if !w.AllowTasks && (r.Action == "reminders" || (explicitTask && r.Task != w.Focus)) {
		return reject("请在偏好设置中允许按任务接入")
	}
	if r.Action == "reminders" {
		data, err := json.Marshal(w.Reminders(snap.Version))
		if err != nil {
			return reject(err.Error())
		}
		return Reply{Result: string(data)}, false
	}
	id := w.Focus
	if explicitTask {
		id = r.Task
	}
	t := w.Find(id)
	if r.Task != "" && id == r.Task && t == nil {
		return reject("未找到任务")
	}
	if r.Project != "" && (t == nil || t.Project != r.Project) {
		return reject("项目与任务不匹配")
	}
	if t == nil || id == "" {
		return reject("请先设置主线")
	}
	if r.Action == "resume" {
		reply := w.Result(t)
		if keyResume && s.hint != nil {
			s.hint(&reply, validation.LookupKey(r.Key), r.Project)
		}
		return reply, false
	}
	if r.Action != "report" {
		return reject("无效的请求")
	}
	const conflict = "主线或进度已变更，请重新运行 resume 核对任务"
	if t.ID != r.Task {
		return reject(conflict)
	}
	if t.Status == "已完成" {
		return reject("任务已完成，请在工作台确认是否重开")
	}
	// Legacy clients send no request ID. An exact retry is safe only while
	// this task is still at the version produced by that request.
	raw, _ := json.Marshal(r)
	key := validation.Digest(raw)
	if t.Date != r.Version {
		for _, entry := range w.Logs {
			var log struct {
				ID, Request string
				Date        int64
			}
			if json.Unmarshal(entry, &log) == nil && log.ID == t.ID && log.Date == t.Date && log.Request == key {
				return w.Result(t), false
			}
		}
		return reject(conflict)
	}
	if s.editing == t.ID {
		return reject("此任务正在编辑，请稍后再试")
	}
	if r.Status != "进行中" && r.Status != "已阻塞" && r.Status != "等我确认" {
		return reject("只允许汇报进行中、已阻塞或等我确认，完成需人工确认")
	}
	agent, note, next := strings.TrimSpace(r.Agent), strings.TrimSpace(r.Note), strings.TrimSpace(r.Next)
	if agent == "" || note == "" || next == "" || validation.Units(r.Agent) > 30 || validation.Units(r.Note) > 4000 || validation.Units(r.Next) > 1500 {
		return reject("请填写 agent、note 和 next，长度分别不超过 30、4000 和 1500")
	}
	at := max(time.Now().UnixMilli(), t.Date+1)
	item, err := evidence.New(t.Evidence, evidence.Record{
		Module: r.Module, Revision: r.Revision, Environment: r.Environment, Proof: r.Proof, Agent: r.Agent, At: at,
	})
	if err != nil {
		return reject(err.Error())
	}
	if r.Question != nil {
		t.Question = strings.TrimSpace(*r.Question)
	}
	if r.Reference != nil {
		t.Reference = strings.TrimSpace(*r.Reference)
	}
	t.Date, t.Note, t.Next, t.Status = at, note, next, r.Status
	if item != nil {
		t.Evidence = append(t.Evidence, *item)
	}
	entry := map[string]any{"project": t.Project, "id": t.ID, "title": t.Title, "date": at, "action": agent + " · CLI 汇报 · " + t.Status, "note": note, "next": next, "request": key}
	data, err := patchSnapshot(snap.Data, t, agent, item, entry, w.Logs)
	if err != nil {
		return reject(err.Error())
	}
	// One conditional UPDATE commits the task, evidence and retry receipt.
	// A concurrent desktop save invalidates this snapshot and wins intact.
	if err = s.repo.Save(data, snap.Version); err != nil {
		return reject("未保存，请重新运行 resume 核对主线")
	}
	return w.Result(t), true
}

type Fields map[string]json.RawMessage

// Patch only owned fields. Unknown keys and exact numbers in a 0.6 snapshot
// must survive a round trip, including those on existing evidence records.
func patchSnapshot(data string, t *Task, agent string, item *evidence.Record, entry map[string]any, logs []json.RawMessage) (string, error) {
	var root Fields
	var tasks []json.RawMessage
	if json.Unmarshal([]byte(data), &root) != nil || json.Unmarshal(root["tasks"], &tasks) != nil {
		return "", errors.New("工作区格式错误")
	}
	idx := -1
	var target Fields
	for i, raw := range tasks {
		var id struct{ ID string }
		if json.Unmarshal(raw, &id) != nil {
			return "", errors.New("任务格式错误")
		}
		if id.ID != t.ID {
			continue
		}
		if idx != -1 {
			return "", errors.New("任务编号重复，请先核对工作区")
		}
		idx = i
		if json.Unmarshal(raw, &target) != nil {
			return "", errors.New("任务格式错误")
		}
	}
	if idx < 0 {
		return "", errors.New("未找到任务")
	}
	for k, v := range map[string]any{"agent": agent, "date": t.Date, "status": t.Status, "note": t.Note, "next": t.Next} {
		target[k], _ = json.Marshal(v)
	}
	if t.Question != "" || target["question"] != nil {
		target["question"], _ = json.Marshal(t.Question)
	}
	if t.Reference != "" || target["reference"] != nil {
		target["reference"], _ = json.Marshal(t.Reference)
	}
	if item != nil {
		var history []json.RawMessage
		if raw := target["evidence"]; raw != nil && json.Unmarshal(raw, &history) != nil {
			return "", errors.New("验证记录格式错误")
		}
		record, _ := json.Marshal(item)
		target["evidence"], _ = json.Marshal(append(history, record))
	}
	tasks[idx], _ = json.Marshal(target)
	root["tasks"], _ = json.Marshal(tasks)
	log, _ := json.Marshal(entry)
	root["logs"], _ = json.Marshal(append([]json.RawMessage{log}, logs...))
	Result, err := json.Marshal(root)
	return string(Result), err
}
