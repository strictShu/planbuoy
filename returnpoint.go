package main

import (
	"encoding/json"
	"errors"
	"strings"
)

type frame struct {
	Task    string `json:"task"`
	Version int64  `json:"version"`
}
type continuation struct {
	Version     int64   `json:"version"`
	Current     string  `json:"current"`
	Stack       []frame `json:"stack"`
	From        string  `json:"from,omitempty"`
	LeftVersion int64   `json:"leftVersion,omitempty"`
}

func isMove(action string) bool {
	return action == "focus" || action == "interrupt" || action == "return"
}
func isKeyMove(action string) bool {
	return strings.HasPrefix(action, "key-") && isMove(strings.TrimPrefix(action, "key-"))
}

func inProject(w *workspace, p engineeringProject, id string) *task {
	t := w.find(id)
	if t == nil || id == "" || t.Demo || t.Project != p.Project {
		return nil
	}
	return t
}
func validRelation(w *workspace, p engineeringProject) bool {
	c := p.Continuation
	if c == nil {
		return true
	}
	current := inProject(w, p, c.Current)
	if c.Version <= 0 || current == nil || current.Date <= 0 || c.Stack == nil {
		return false
	}
	seen := map[string]bool{c.Current: true}
	for _, f := range c.Stack {
		t := inProject(w, p, f.Task)
		if seen[f.Task] || f.Version <= 0 || t == nil || f.Version > t.Date {
			return false
		}
		seen[f.Task] = true
	}
	if c.From == "" {
		return c.LeftVersion == 0
	}
	return c.LeftVersion > 0 && c.LeftVersion <= current.Date && !seen[c.From] && inProject(w, p, c.From) != nil
}

// Commit only references and the desktop projection in a single workspace CAS.
// Task progress, verification, project main and personal main stay untouched.
func (s *Store) move(snap Snapshot, w *workspace, root fields, bindings map[string]engineeringProject, key string, r agentRequest) (agentReply, bool, bool) {
	fail := func(msg string) (agentReply, bool, bool) { return agentReply{Error: msg}, false, false }
	p := bindings[key]
	if inProject(w, p, w.Continuity.Projects[p.Project]) == nil || r.Session != "" || r.Interrupt != "" || r.ContinuationVersion == nil || !validRelation(w, p) {
		return fail("请核对工程接续参数")
	}
	before := p.Continuation
	if before == nil {
		before = &continuation{}
	}
	if before.Version != *r.ContinuationVersion {
		return fail("接续位置已变化，请重新读取")
	}
	dest := inProject(w, p, r.Task)
	if dest == nil || dest.Status == "已完成" || dest.Date != r.Version || r.Version <= 0 || s.editing == dest.ID {
		return fail("目标不属于此工程、不可用或版本已变化")
	}
	next := &continuation{Version: before.Version + 1, Current: dest.ID, Stack: []frame{}}
	if r.Action == "key-focus" {
		if r.From != "" || r.FromVersion != 0 {
			return fail("focus 不接受离开任务")
		}
	} else {
		origin := inProject(w, p, r.From)
		if origin == nil || origin == dest || r.FromVersion <= 0 || origin.Date != r.FromVersion || s.editing == origin.ID || (before.Version != 0 && (before.Current != origin.ID || w.Continuity.Current != origin.ID)) {
			return fail("离开任务或当前关注已变化，请重新读取")
		}
		if r.Action == "key-interrupt" {
			if origin.Status == "已完成" {
				return fail("不可暂存已完成的工作")
			}
			next.Stack = append([]frame{{origin.ID, origin.Date}}, before.Stack...)
		} else {
			if len(before.Stack) == 0 || before.Stack[0].Task != dest.ID {
				return fail("只能返回最近暂存的任务")
			}
			next.Stack = before.Stack[1:]
			next.From = origin.ID
			next.LeftVersion = before.Stack[0].Version
		}
	}
	p.Continuation = next
	if !validRelation(w, p) {
		return fail("不能重复插入已暂存的任务")
	}
	bindings[key] = p
	w.Continuity.Current = next.Current
	w.Continuity.Stack = []string{}
	for _, f := range next.Stack {
		w.Continuity.Stack = append(w.Continuity.Stack, f.Task)
	}
	root["engineering"], _ = json.Marshal(bindings)
	root["continuity"], _ = json.Marshal(w.Continuity)
	data, err := json.Marshal(root)
	if err != nil || s.Save(string(data), snap.Version) != nil {
		return fail("接续未保存，请重新读取")
	}
	w.scoped = next
	w.scopeProject = p.Project
	return w.result(dest), true, false
}

// Desktop actions already carry a workspace CAS. Keep the per-project view
// in the same transaction, retaining the versions captured on departure.
func syncSelection(root fields, previous, op string) error {
	if root["engineering"] == nil {
		return nil
	}
	var bindings map[string]engineeringProject
	var w workspace
	if json.Unmarshal(root["engineering"], &bindings) != nil || json.Unmarshal(root["tasks"], &w.Tasks) != nil {
		return errors.New("无法核对工程接续")
	}
	if raw := root["continuity"]; raw != nil && json.Unmarshal(raw, &w.Continuity) != nil {
		return errors.New("无法核对当前关注")
	}
	c := w.Continuity
	changed := false
	for key, p := range bindings {
		old := p.Continuation
		active := inProject(&w, p, c.Current)
		if old == nil && (active == nil || op == "save" || previous == c.Current) {
			continue
		}
		// A desktop stack may also contain a different project. The binding
		// stops at that boundary, without skipping over a foreign frame.
		stack := c.Stack
		for i, id := range stack {
			if inProject(&w, p, id) == nil {
				stack = stack[:i]
				break
			}
		}
		if old != nil && validRelation(&w, p) && (active == nil || old.Current == c.Current && op == "save" && sameStack(old.Stack, stack)) {
			continue
		}
		if active == nil {
			// A removed or moved target must not be exposed in this project.
			if inProject(&w, p, old.Current) == nil {
				p.Continuation = nil
			} else {
				if inProject(&w, p, old.From) == nil {
					old.From = ""
					old.LeftVersion = 0
				}
				kept := []frame{}
				for _, f := range old.Stack {
					if inProject(&w, p, f.Task) != nil {
						kept = append(kept, f)
					}
				}
				old.Stack = kept
				old.Version++
			}
		} else {
			next := &continuation{Version: 1, Current: c.Current, Stack: []frame{}}
			versions := map[string]int64{}
			if old != nil {
				next.Version = old.Version + 1
				for _, f := range old.Stack {
					versions[f.Task] = f.Version
				}
				if op == "return" && previous == old.Current && len(old.Stack) > 0 && old.Stack[0].Task == c.Current {
					next.From = previous
					next.LeftVersion = old.Stack[0].Version
				} else if old.Current == c.Current && inProject(&w, p, old.From) != nil {
					next.From = old.From
					next.LeftVersion = old.LeftVersion
				}
			}
			for _, id := range stack {
				task := w.find(id)
				v := versions[id]
				if v == 0 {
					v = task.Date
				}
				next.Stack = append(next.Stack, frame{id, v})
			}
			p.Continuation = next
			if !validRelation(&w, p) {
				return errors.New("请核对暂存的任务")
			}
		}
		bindings[key] = p
		changed = true
	}
	if changed {
		root["engineering"], _ = json.Marshal(bindings)
	}
	return nil
}

// A normal desktop edit can move/delete a task or switch the personal main.
// Return the canonical bindings so the next edit cannot undo reconciliation.
func (d *Desktop) SaveBound(data string, version int) (string, error) {
	var root fields
	if json.Unmarshal([]byte(data), &root) != nil || root["engineering"] == nil {
		return "", errors.New("工程登记无效")
	}
	if err := syncSelection(root, "", "save"); err != nil {
		return "", err
	}
	raw, err := json.Marshal(root)
	if err != nil {
		return "", err
	}
	if err = d.Save(string(raw), version); err != nil {
		return "", err
	}
	return string(root["engineering"]), nil
}

func sameStack(frames []frame, ids []string) bool {
	if len(frames) != len(ids) {
		return false
	}
	for i, f := range frames {
		if ids[i] != f.Task {
			return false
		}
	}
	return true
}
