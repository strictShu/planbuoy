package evidence

import (
	"errors"
	"sort"
	"strings"

	"planbuoy.local/desktop/internal/validation"
)

// Keep the CLI limits and check ordering in sync with src/features/evidence/evidence.ts.
type Record struct {
	Module      string `json:"module"`
	Revision    string `json:"revision"`
	Environment string `json:"environment"`
	Proof       string `json:"proof"`
	Agent       string `json:"agent"`
	At          int64  `json:"at"`
}
type Check struct {
	Module      string  `json:"module"`
	Revision    string  `json:"revision"`
	Environment string  `json:"environment"`
	Previous    *Record `json:"previous,omitempty"`
	State       string  `json:"state"`
}

func New(history []Record, r Record) (*Record, error) {
	m, v := strings.TrimSpace(r.Module), strings.TrimSpace(r.Revision)
	env, proof := strings.TrimSpace(r.Environment), strings.TrimSpace(r.Proof)
	if m+v+env+proof == "" {
		return nil, nil
	}
	if m == "" || v == "" {
		return nil, errors.New("请同时填写改动模块和代码版本")
	}
	if (env == "") != (proof == "") {
		return nil, errors.New("验证环境和通过依据需要一起填写")
	}
	if validation.Units(m) > 60 || validation.Units(v) > 100 || validation.Units(env) > 40 || validation.Units(proof) > 800 || strings.ContainsAny(m+v+env, "\r\n") {
		return nil, errors.New("请缩短模块、版本或验证记录，名称应为单行")
	}
	last := ""
	for i := len(history) - 1; i >= 0; i-- {
		e := history[i]
		if e.Module != m {
			continue
		}
		if last == "" {
			last = e.Revision
		}
		if e.Revision != v {
			continue
		}
		if last != v {
			return nil, errors.New("这是历史版本，请核对当前版本。回滚需使用新版本号")
		}
		if proof == "" || (e.Environment == env && e.Proof == proof) {
			return nil, nil
		}
	}
	return &Record{m, v, env, proof, strings.TrimSpace(r.Agent), r.At}, nil
}

func Checks(history []Record) []Check {
	type group struct {
		revision     string
		environments []string
		results      map[string]*Record
	}
	groups := map[string]*group{}
	var modules []string
	for i := range history {
		e := &history[i]
		g := groups[e.Module]
		if g == nil {
			g = &group{results: map[string]*Record{}}
			groups[e.Module] = g
			modules = append(modules, e.Module)
		}
		g.revision = e.Revision
		if e.Proof != "" {
			if g.results[e.Environment] == nil {
				g.environments = append(g.environments, e.Environment)
			}
			g.results[e.Environment] = e
		}
	}
	out := []Check{}
	for _, m := range modules {
		g := groups[m]
		if len(g.environments) == 0 {
			out = append(out, Check{Module: m, Revision: g.revision, State: "已实现"})
		}
		for _, env := range g.environments {
			prev := g.results[env]
			state := "已验证"
			if prev.Revision != g.revision {
				state = "待复验"
			}
			out = append(out, Check{m, g.revision, env, prev, state})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].State == "待复验" && out[j].State != "待复验" })
	return out
}
