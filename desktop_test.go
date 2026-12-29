package main

import (
	"encoding/json"
	"testing"
)

func TestCommittedMenuSnapshot(t *testing.T) {
	var w workspace
	if err := json.Unmarshal([]byte(seed), &w); err != nil {
		t.Fatal(err)
	}
	for count := 0; count <= 2; count++ {
		if count != 0 {
			w.Tasks[count].Status = "等我确认"
		}
		raw, _ := json.Marshal(w)
		list, body, err := menuSnapshot(Snapshot{count + 1, string(raw)})
		if err != nil || list.Count != count || list.Current != "UI-1" || list.Main != "PB-1" {
			t.Fatal(list, err)
		}
		var p struct {
			Version, ReviewCount int
			SingleReview, Theme  string
			Main                 struct{ Route, Step, Summary, Next string }
			Rows                 []struct{ Agent string }
		}
		if json.Unmarshal(body, &p) != nil || p.Version != count+1 || p.ReviewCount != count || p.Theme != "system" || p.Main.Route != "side" || p.Main.Step != "A1 · P1" || p.Main.Summary == "" || p.Main.Next == "" || len(p.Rows) != 2 || p.Rows[0].Agent == "" {
			t.Fatal(string(body))
		}
		route := list.review()
		if count == 1 && (p.SingleReview != "UI-1" || route.Value != "UI-1" || route.Project != "PlanBuoy") {
			t.Fatal(route)
		}
		if count == 2 && (p.SingleReview != "" || route.Kind != "status") {
			t.Fatal(route)
		}
	}
}
func TestOldWindowCannotApproveClose(t *testing.T) {
	d := &Desktop{generation: 3, checking: true}
	d.FinishClose(2, true)
	if d.approved || !d.checking {
		t.Fatal("accepted stale close")
	}
}
