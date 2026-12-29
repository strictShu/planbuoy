//go:build !darwin

package main

func runKnowledge(string) bool                           { return false }
func (*Store) knowledgeHint(*agentReply, string, string) {}
