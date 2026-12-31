package evidence

import "testing"

func TestRevisionDoesNotCarryProofForward(t *testing.T) {
	verified := Record{Module: "菜单", Revision: "A", Environment: "Mac", Proof: "实测", Agent: "甲", At: 1}
	history := []Record{verified}
	if row, err := New(history, verified); err != nil || row != nil {
		t.Fatal("duplicate proof", row, err)
	}
	next, err := New(history, Record{Module: "菜单", Revision: "B", Agent: "乙", At: 2})
	if err != nil || next == nil {
		t.Fatal(err)
	}
	history = append(history, *next)
	checks := Checks(history)
	if len(checks) != 1 || checks[0].State != "待复验" || checks[0].Previous.Revision != "A" {
		t.Fatal(checks)
	}
	if _, err := New(history, verified); err == nil {
		t.Fatal("accepted stale proof")
	}
}
