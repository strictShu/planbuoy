package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"
)

type KnowledgeView struct {
	Title   string         `json:"title"`
	Section string         `json:"section"`
	State   string         `json:"state"`
	Rows    []KnowledgeRow `json:"rows"`
}
type KnowledgeRow struct {
	Name  string `json:"name"`
	Text  string `json:"text"`
	Line  int    `json:"line"`
	State string `json:"state"`
}

// No text field in either the persistent record or the CLI projection.
type sourceMark struct {
	Name   string
	Digest string
}
type sourceBinding struct {
	Root, Project, File, Slug, Section, Title string
	Marks                                     []sourceMark
}
type sourceLine struct {
	Name   string `json:"name"`
	Line   int    `json:"line"`
	State  string `json:"state"`
	Change string `json:"change"`
}
type sourceReport struct {
	Title   string       `json:"title"`
	Slug    string       `json:"slug"`
	Section string       `json:"section"`
	State   string       `json:"state"`
	Rows    []sourceLine `json:"rows"`
	Changes []string     `json:"changes"`
	Message string       `json:"message,omitempty"`
	Token   string       `json:"token,omitempty"`
}

var (
	sourceSlug = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$`)
	separator  = regexp.MustCompile(`^:?-{3,}:?$`)
	heading    = regexp.MustCompile(`^(#{1,6})[ \t]+(.+)$`)
	errTable   = errors.New("能力表缺失、格式异常或存在多个表格")
	errSection = errors.New("二级标题缺失或不唯一")
	errSource  = errors.New("来源不可用或标识不匹配")
)

func safeLabel(s string) bool {
	return s != "" && units(s) <= 80 && s == strings.TrimSpace(s) &&
		!strings.ContainsAny(s, "/\\|<>[]") && strings.IndexFunc(s, unicode.IsControl) < 0
}

func sourceHash(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

// Keep Markdown (including inline link destinations) verbatim in the local view.
func tableCells(line string) []string {
	line = strings.TrimSpace(line)
	if !strings.HasPrefix(line, "|") || !strings.HasSuffix(line, "|") {
		return nil
	}
	var cells []string
	start := 1
	for i := 1; i < len(line); i++ {
		if line[i] == '\\' {
			i++
			continue
		}
		if line[i] == '|' {
			cells = append(cells, strings.TrimSpace(line[start:i]))
			start = i + 1
		}
	}
	if start != len(line) {
		return nil
	}
	return cells
}

func readTable(data []byte, slug, section string) (KnowledgeView, error) {
	v := KnowledgeView{Section: section, State: "不可用", Rows: []KnowledgeRow{}}
	lines := strings.Split(strings.TrimPrefix(string(data), "\ufeff"), "\n")
	if len(lines) < 4 || strings.TrimSpace(lines[0]) != "---" || strings.IndexByte(string(data), 0) >= 0 {
		return v, errSource
	}
	var id string
	start := 0
	for i := 1; i < len(lines); i++ {
		line := strings.TrimRight(lines[i], "\r")
		if line == "---" {
			start = i + 1
			break
		}
		k, val, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		val = strings.Trim(strings.TrimSpace(val), "'\"")
		switch strings.TrimSpace(k) {
		case "title":
			if v.Title != "" || !safeLabel(val) {
				return v, errSource
			}
			v.Title = val
		case "slug":
			if id != "" || !sourceSlug.MatchString(val) {
				return v, errSource
			}
			id = val
		}
	}
	if start == 0 || v.Title == "" || id != slug {
		return v, errSource
	}
	begin, end := -1, len(lines)
	fence := ""
	for i := start; i < len(lines); i++ {
		line := strings.TrimSpace(lines[i])
		if fence != "" {
			if strings.HasPrefix(line, fence) && strings.Trim(line, fence[:1]) == "" {
				fence = ""
			}
			continue
		}
		if strings.HasPrefix(lines[i], "    ") || strings.HasPrefix(lines[i], "\t") {
			continue
		}
		if strings.HasPrefix(line, "~~~") || strings.HasPrefix(line, "\x60\x60\x60") {
			fence = line[:len(line)-len(strings.TrimLeft(line, line[:1]))]
			continue
		}
		m := heading.FindStringSubmatch(line)
		if m == nil || len(m[1]) > 2 {
			continue
		}
		if begin >= 0 && end == len(lines) {
			end = i
		}
		if m[1] == "##" && strings.TrimSpace(m[2]) == section {
			if begin >= 0 {
				return v, errSection
			}
			begin = i + 1
		}
	}
	if begin < 0 {
		return v, errSection
	}
	// One contiguous pipe table. Reject malformed or competing tables rather
	// than interpreting truncated data as a deletion.
	first := -1
	last := -1
	for i := begin; i < end; i++ {
		line := strings.TrimSpace(lines[i])
		if strings.HasPrefix(line, "~~~") || strings.HasPrefix(line, "\x60\x60\x60") {
			return v, errTable
		}
		if !strings.Contains(line, "|") {
			continue
		}
		if first < 0 {
			first = i
		} else if i != last+1 {
			return v, errTable
		}
		last = i
	}
	if first < 0 || last-first < 2 || last-first > 257 {
		return v, errTable
	}
	header := tableCells(lines[first])
	bars := tableCells(lines[first+1])
	if len(header) < 2 || len(header) != len(bars) {
		return v, errTable
	}
	for _, bar := range bars {
		if !separator.MatchString(bar) {
			return v, errTable
		}
	}
	seen := map[string]bool{}
	for i := first + 2; i <= last; i++ {
		cells := tableCells(lines[i])
		if len(cells) != len(header) || !safeLabel(cells[0]) {
			return v, errTable
		}
		name := cells[0]
		if seen[name] {
			return v, errors.New("能力名称重复，无法逐行核对")
		}
		seen[name] = true
		text := strings.Join(cells[1:], " | ")
		if strings.Trim(text, " |") == "" || len(text) > 16384 {
			return v, errTable
		}
		v.Rows = append(v.Rows, KnowledgeRow{Name: name, Line: i + 1, Text: text, State: "已核对"})
	}
	v.State = "已核对"
	return v, nil
}

func markSource(b sourceBinding, v KnowledgeView) sourceBinding {
	b.Title = v.Title
	b.Marks = nil
	for _, row := range v.Rows {
		b.Marks = append(b.Marks, sourceMark{row.Name, sourceHash([]byte(row.Text))})
	}
	return b
}

func compareSource(base, next sourceBinding, v *KnowledgeView) sourceReport {
	report := sourceReport{Title: v.Title, Slug: base.Slug, Section: base.Section, State: "已核对", Rows: []sourceLine{}, Changes: []string{}}
	old := map[string]string{}
	for _, m := range base.Marks {
		old[m.Name] = m.Digest
	}
	add := func(row KnowledgeRow, change string) {
		report.Rows = append(report.Rows, sourceLine{row.Name, row.Line, row.State, change})
		if change != "" {
			report.Changes = append(report.Changes, row.Name)
		}
	}
	for i, m := range next.Marks {
		change := ""
		if old[m.Name] == "" {
			change = "新增"
		} else if old[m.Name] != m.Digest {
			change = "修改"
		}
		if change != "" {
			v.Rows[i].State = "变化待核实"
		}
		add(v.Rows[i], change)
		delete(old, m.Name)
	}
	for _, m := range base.Marks {
		if old[m.Name] != "" {
			row := KnowledgeRow{Name: m.Name, State: "不可用"}
			v.Rows = append(v.Rows, row)
			add(row, "删除")
		}
	}
	if base.Title != next.Title {
		report.Message = "文档标题变化"
	}
	if report.Message != "" || len(report.Changes) > 0 {
		v.State = "变化待核实"
		report.State = v.State
		raw, _ := json.Marshal([]sourceBinding{base, next})
		report.Token = sourceHash(raw)
	}
	return report
}
