//go:build !darwin

package main

import (
	"planbuoy.local/desktop/internal/continuity"
)

func runKnowledge(string) bool                                 { return false }
func (*Store) knowledgeHint(*continuity.Reply, string, string) {}
