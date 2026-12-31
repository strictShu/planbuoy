package main

import (
	"fmt"
	"time"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/knowledge"
)

// This method is bound only to a desktop action. Neither the IPC handler
// nor loading a workspace probes any path. Check the exact saved binding.
func (s *Store) VerifyDocument(id string, version int64, location, section string, confirm bool) (continuity.DocumentRecord, error) {
	_, t, e := s.core.CommittedTask(id, version)
	if e != nil {
		return continuity.DocumentRecord{}, e
	}
	if t.Document == nil || t.Document.Location != location || t.Document.Section != section {
		return continuity.DocumentRecord{}, fmt.Errorf("关联已变更，请重新核对")
	}
	d := *t.Document
	digest := knowledge.DocumentDigest(location, section)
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
