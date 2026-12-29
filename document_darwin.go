package main

import (
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/sys/unix"
)

// This method is bound only to a desktop action. Neither the IPC handler
// nor loading a workspace probes any path. Check the exact saved binding.
func (s *Store) VerifyDocument(id string, version int64, location, section string, confirm bool) (documentRecord, error) {
	_, t, e := s.committedTask(id, version)
	if e != nil {
		return documentRecord{}, e
	}
	if t.Document == nil || t.Document.Location != location || t.Document.Section != section {
		return documentRecord{}, fmt.Errorf("关联已变更，请重新核对")
	}
	d := *t.Document
	digest := documentDigest(location, section)
	d.CheckedAt = time.Now().UnixMilli()
	switch {
	case digest == "":
		d.State = "不可用"
		d.Pending = ""
	case d.Digest == "" || d.Digest == digest || (confirm && d.State == "变化待核实" && d.Pending == digest):
		d.State = "已核对"
		d.Digest = digest
		d.Pending = ""
	default:
		d.State = "变化待核实"
		d.Pending = digest
	}
	return d, nil
}

func documentDigest(path, section string) string {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path || strings.TrimSpace(section) == "" {
		return ""
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".txt", ".md", ".markdown":
	default:
		return ""
	}
	data, _ := readProtected(path, 4<<20)
	if data == nil {
		return ""
	}
	// Require a unique literal heading. Ignore fenced examples.
	plain := strings.EqualFold(filepath.Ext(path), ".txt")
	found := 0
	fence := ""
	for line := range strings.SplitSeq(strings.TrimPrefix(string(data), "\ufeff"), "\n") {
		line = strings.TrimSpace(line)
		if !plain {
			if fence != "" {
				if strings.HasPrefix(line, fence) {
					fence = ""
				}
				continue
			}
			if strings.HasPrefix(line, "```") || strings.HasPrefix(line, "~~~") {
				fence = line[:3]
				continue
			}
			body := strings.TrimLeft(line, "#")
			if len(line) == len(body) || len(line)-len(body) > 6 || !strings.HasPrefix(body, " ") {
				continue
			}
			line = strings.TrimSpace(body)
		}
		if line == section {
			found++
		}
	}
	if found != 1 {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256(data))
}

// Walk each component by descriptor so that a replaced parent cannot redirect a read.
func readProtected(path string, limit int64) ([]byte, os.FileInfo) {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path {
		return nil, nil
	}
	// macOS system aliases. Reject arbitrary symlinks, including parent components.
	for _, alias := range []string{"/tmp/", "/var/"} {
		if strings.HasPrefix(path, alias) {
			path = "/private" + path
		}
	}
	fd, err := unix.Open("/", unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, nil
	}
	parts := strings.Split(path[1:], "/")
	for i, part := range parts {
		flags := unix.O_RDONLY | unix.O_CLOEXEC | unix.O_NOFOLLOW | unix.O_NONBLOCK
		if i < len(parts)-1 {
			flags |= unix.O_DIRECTORY
		}
		next, e := unix.Openat(fd, part, flags, 0)
		unix.Close(fd)
		if e != nil {
			return nil, nil
		}
		fd = next
	}
	file := os.NewFile(uintptr(fd), path)
	defer file.Close()
	info, e := file.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil, nil
	}
	data, e := io.ReadAll(io.LimitReader(file, limit+1))
	if e != nil || int64(len(data)) > limit || !utf8.Valid(data) {
		return nil, nil
	}
	after, e := file.Stat()
	if e != nil || info.Size() != int64(len(data)) || after.Size() != info.Size() || !after.ModTime().Equal(info.ModTime()) {
		return nil, nil
	}
	return data, info
}
