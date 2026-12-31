package main

import (
	"encoding/json"
	"io"
	"net"
	"os"
	"path/filepath"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/knowledge"
	"planbuoy.local/desktop/internal/storage"
	"planbuoy.local/desktop/internal/validation"
)

func (s *Store) library() knowledge.Library {
	return knowledge.Library{Dir: s.dir, SourceSlot: s.repo.SourceSlot}
}
func (s *Store) Knowledge(project string) knowledge.View {
	lib := s.library()
	return lib.Knowledge(project)
}

func (s *Store) knowledgeHint(reply *continuity.Reply, slot, project string) {
	if s.dir == "" || reply.Error != "" {
		return
	}
	b, e := s.library().ReadBinding(slot, project)
	if e != nil || !s.library().Authorized(b, slot) {
		return
	}
	var out continuity.Fields
	if json.Unmarshal([]byte(reply.Result), &out) != nil || out == nil {
		return
	}
	out["knowledge"], _ = json.Marshal(map[string]string{"title": b.Title, "slug": b.Slug, "section": b.Section, "command": "./pb-source check"})
	data, _ := json.Marshal(out)
	reply.Result = string(data)
}

func runKnowledge(dir string) bool {
	var r knowledge.Request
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
	if err != nil || info.Mode()&os.ModeSocket == 0 || !knowledge.PrivateItem(info) {
		return false
	}
	conn, err := net.DialTimeout("unix", "./agent.sock", time.Second)
	if err != nil {
		return false
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(5 * time.Second))
	if json.NewEncoder(conn).Encode(continuity.Request{Action: "key-resume", Key: r.Key, Project: r.Project}) != nil {
		return false
	}
	var reply continuity.Reply
	if json.NewDecoder(io.LimitReader(conn, 2<<20)).Decode(&reply) != nil || reply.Error != "" || reply.Result == "" {
		return false
	}
	repo, e := storage.OpenReadOnly(dir)
	if e != nil {
		return false
	}
	defer repo.Close()
	lib := knowledge.Library{Dir: dir, SourceSlot: repo.SourceSlot}
	if !lib.Authorized(knowledge.Binding{Root: r.Root, Project: r.Project}, validation.LookupKey(r.Key)) {
		return false
	}
	_, report, e := lib.Resolve(r, false)
	return e == nil && json.NewEncoder(os.Stdout).Encode(report) == nil
}
