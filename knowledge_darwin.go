package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

type sourceRequest struct {
	Op, Key, Root, Project, File, Slug, Section, Token string
}

func sourceLocation(file, slug, section string) bool {
	if !filepath.IsLocal(file) || filepath.Clean(file) != file || strings.Contains(file, "\\") || !sourceSlug.MatchString(slug) || !safeLabel(section) {
		return false
	}
	for _, part := range strings.Split(file, "/") {
		if strings.HasPrefix(part, ".") {
			return false
		}
	}
	ext := strings.ToLower(filepath.Ext(file))
	return ext == ".md" || ext == ".markdown"
}

func privateItem(info os.FileInfo) bool {
	if info == nil || info.Mode().Perm()&0077 != 0 {
		return false
	}
	st := info.Sys().(*syscall.Stat_t)
	return st.Uid == uint32(os.Getuid()) && (info.IsDir() || st.Nlink == 1)
}

func sameItem(path string, id [2]uint64, dir bool) bool {
	info, e := os.Lstat(path)
	if e != nil || (dir && !info.IsDir()) || (!dir && !info.Mode().IsRegular()) {
		return false
	}
	st := info.Sys().(*syscall.Stat_t)
	return id == [2]uint64{uint64(st.Dev), st.Ino}
}

// Recheck the committed slot and the original pairing, including revocation.
// No workspace key or grant is copied to the source file.
func (s *Store) sourceAuthorized(b sourceBinding, slot string) bool {
	home, e := os.UserHomeDir()
	if e != nil || !filepath.IsAbs(b.Root) || filepath.Clean(b.Root) != b.Root || b.Root == "/" {
		return false
	}
	base := filepath.Join(home, "Library/Application Support/PlanBuoy Codex")
	state := filepath.Join(base, sourceHash([]byte(b.Root)))
	for _, path := range []string{base, state, s.dir} {
		info, e := os.Lstat(path)
		if e != nil || !info.IsDir() || !privateItem(info) {
			return false
		}
	}
	data, info := readProtected(filepath.Join(state, "grant.json"), 65536)
	var g struct {
		Home, Root, Project, Key, Trial, Binary string
		Normal                                  bool
		IDs                                     [][2]uint64
		State                                   [2]uint64
	}
	if !privateItem(info) || json.Unmarshal(data, &g) != nil || !g.Normal ||
		g.Home != home || g.Root != b.Root || g.Project != b.Project || g.Trial != s.dir ||
		len(g.IDs) != 4 || !validKey(g.Key) || lookupKey(g.Key) != slot {
		return false
	}
	return sameItem(state, g.State, true) && sameItem(b.Root, g.IDs[0], true) &&
		sameItem(s.dir, g.IDs[1], true) && sameItem(filepath.Join(s.dir, "planbuoy.db"), g.IDs[2], false) &&
		sameItem(g.Binary, g.IDs[3], false)
}

func (s *Store) sourceSlot(project string) (string, error) {
	if project == "" {
		return "", nil
	}
	var slot string
	var count int
	var allowed int
	err := s.db.QueryRow(`SELECT count(*),coalesce(min(b.key),''),coalesce(min(
  json_type(w.data,'$.allowCLI')='true' AND json_type(w.data,'$.allowTasks')='true'
  AND json_type(b.value,'$.threads')='object'
  AND (SELECT count(*) FROM json_each(w.data,'$.projects') WHERE value=?)=1),0)
  FROM workspace w, json_each(w.data,'$.engineering') b
  WHERE w.id=1 AND json_extract(b.value,'$.project')=?`, project, project).Scan(&count, &slot, &allowed)
	if err != nil {
		return "", errSource
	}
	if count == 0 {
		return "", nil
	}
	if count != 1 || len(slot) != 64 || strings.Trim(slot, "0123456789abcdef") != "" {
		return "", errSource
	}
	if allowed != 1 {
		return slot, errSource
	}
	return slot, nil
}

func (s *Store) sourcePath(slot string) string {
	return filepath.Join(s.dir, "knowledge-"+slot+".json")
}
func (s *Store) readBinding(slot, project string) (sourceBinding, error) {
	var b sourceBinding
	path := s.sourcePath(slot)
	if _, e := os.Lstat(path); e != nil {
		return b, e
	}
	raw, info := readProtected(path, 256<<10)
	if !privateItem(info) || json.Unmarshal(raw, &b) != nil || b.Project != project ||
		!sourceLocation(b.File, b.Slug, b.Section) || !safeLabel(b.Title) || len(b.Marks) == 0 || len(b.Marks) > 256 {
		return sourceBinding{}, errSource
	}
	seen := map[string]bool{}
	for _, m := range b.Marks {
		if !safeLabel(m.Name) || seen[m.Name] || len(m.Digest) != 64 {
			return sourceBinding{}, errSource
		}
		seen[m.Name] = true
	}
	return b, nil
}

func (s *Store) knowledgeHint(reply *agentReply, slot, project string) {
	if s.dir == "" || reply.Error != "" {
		return
	}
	b, e := s.readBinding(slot, project)
	if e != nil || !s.sourceAuthorized(b, slot) {
		return
	}
	var out fields
	if json.Unmarshal([]byte(reply.Result), &out) != nil || out == nil {
		return
	}
	out["knowledge"], _ = json.Marshal(map[string]string{"title": b.Title, "slug": b.Slug, "section": b.Section, "command": "./pb-source check"})
	data, _ := json.Marshal(out)
	reply.Result = string(data)
}

func (s *Store) saveSource(slot string, b sourceBinding) error {
	f, e := os.CreateTemp(s.dir, ".knowledge-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(b)
	if e == nil {
		e = f.Sync()
	}
	if closeErr := f.Close(); e != nil || closeErr != nil {
		return errSource
	}
	if current, err := s.sourceSlot(b.Project); err != nil || current != slot || !s.sourceAuthorized(b, slot) {
		return errSource
	}
	return os.Rename(f.Name(), s.sourcePath(slot))
}

func openTable(b sourceBinding) (KnowledgeView, error) {
	path := filepath.Join(b.Root, b.File)
	raw, info := readProtected(path, 4<<20)
	latest, err := os.Lstat(path)
	if err != nil || info == nil || info.Sys().(*syscall.Stat_t).Nlink != 1 || !os.SameFile(info, latest) {
		return KnowledgeView{}, errSource
	}
	return readTable(raw, b.Slug, b.Section)
}
func (s *Store) source(r sourceRequest, desktop bool) (KnowledgeView, sourceReport, error) {
	v := KnowledgeView{State: "未关联", Rows: []KnowledgeRow{}}
	report := sourceReport{State: v.State, Rows: []sourceLine{}, Changes: []string{}}
	slot, err := s.sourceSlot(r.Project)
	if desktop && slot == "" && err == nil {
		return v, report, nil
	}
	if desktop && err != nil && slot != "" {
		if _, e := os.Lstat(s.sourcePath(slot)); errors.Is(e, os.ErrNotExist) {
			return v, report, nil
		}
	}
	if err != nil || slot == "" || (!desktop && (!validKey(r.Key) || lookupKey(r.Key) != slot)) {
		return v, report, errSource
	}
	// Serialize conditional updates across separate signed CLI processes.
	if r.Op != "check" {
		lock, e := os.Open(s.dir)
		if e != nil {
			return v, report, errSource
		}
		defer lock.Close()
		if unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB) != nil {
			return v, report, errSource
		}
	}
	b, e := s.readBinding(slot, r.Project)
	fresh := errors.Is(e, os.ErrNotExist)
	if fresh {
		if r.Op == "check" {
			return v, report, nil
		}
		if r.Op != "bind" || !sourceLocation(r.File, r.Slug, r.Section) {
			return v, report, errSource
		}
		b = sourceBinding{Root: r.Root, Project: r.Project, File: r.File, Slug: r.Slug, Section: r.Section}
	} else if e != nil {
		return v, report, errSource
	}
	if (!desktop && r.Root != b.Root) || !s.sourceAuthorized(b, slot) {
		return v, report, errSource
	}
	if r.Op == "bind" && (r.File != b.File || r.Slug != b.Slug || r.Section != b.Section) {
		return v, report, errSource
	}
	if r.Op == "relocate" {
		if fresh || !sourceLocation(r.File, b.Slug, b.Section) || r.File == b.File {
			return v, report, errSource
		}
		if _, err := openTable(b); err == nil {
			return v, report, errSource
		}
		b.File = r.File
	}
	view, e := openTable(b)
	if e != nil {
		v.Title, v.Section, v.State = b.Title, b.Section, "不可用"
		report.Title, report.Slug, report.Section, report.State, report.Message = b.Title, b.Slug, b.Section, v.State, e.Error()
		return v, report, nil
	}
	if r.Op == "relocate" && s.saveSource(slot, b) != nil {
		return v, report, errSource
	}
	next := markSource(b, view)
	if fresh || r.Op == "accept" {
		if !fresh {
			probe := view
			probe.Rows = append([]KnowledgeRow(nil), view.Rows...)
			diff := compareSource(b, next, &probe)
			if diff.Token == "" || diff.Token != r.Token {
				return v, report, errSource
			}
		}
		// Publish only the exact reviewed snapshot. A read never advances the baseline.
		if s.saveSource(slot, next) != nil {
			return v, report, errSource
		}
		b = next
	}
	report = compareSource(b, next, &view)
	return view, report, nil
}

func (s *Store) Knowledge(project string) KnowledgeView {
	v, _, err := s.source(sourceRequest{Op: "check", Project: project}, true)
	if err != nil {
		v.State = "不可用"
	}
	return v
}

func runKnowledge(dir string) bool {
	var r sourceRequest
	dec := json.NewDecoder(io.LimitReader(os.Stdin, 16384))
	dec.DisallowUnknownFields()
	if dec.Decode(&r) != nil || (r.Op != "bind" && r.Op != "check" && r.Op != "accept" && r.Op != "relocate") {
		return false
	}
	// Require the live local client even for direct use of this internal
	// subprocess entry point. Keep the socket path short on macOS.
	if !filepath.IsAbs(dir) || os.Chdir(dir) != nil {
		return false
	}
	info, err := os.Lstat("agent.sock")
	if err != nil || info.Mode()&os.ModeSocket == 0 || !privateItem(info) {
		return false
	}
	conn, err := net.DialTimeout("unix", "./agent.sock", time.Second)
	if err != nil {
		return false
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(5 * time.Second))
	if json.NewEncoder(conn).Encode(agentRequest{Action: "key-resume", Key: r.Key, Project: r.Project}) != nil {
		return false
	}
	var reply agentReply
	if json.NewDecoder(io.LimitReader(conn, 2<<20)).Decode(&reply) != nil || reply.Error != "" || reply.Result == "" {
		return false
	}
	uri := url.URL{Scheme: "file", Path: filepath.Join(dir, "planbuoy.db"), RawQuery: "mode=ro"}
	db, e := sql.Open("sqlite", uri.String())
	if e != nil {
		return false
	}
	defer db.Close()
	s := Store{dir: dir, db: db}
	if !s.sourceAuthorized(sourceBinding{Root: r.Root, Project: r.Project}, lookupKey(r.Key)) {
		return false
	}
	_, report, e := s.source(r, false)
	return e == nil && json.NewEncoder(os.Stdout).Encode(report) == nil
}
