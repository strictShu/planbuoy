package menu

import (
	"encoding/json"
	"testing"

	"planbuoy.local/desktop/internal/continuity"
)

func TestPersonalMainWithoutRoundOrCLI(t *testing.T) {
	snapshot := continuity.Snapshot{Version: 8, Data: `{
		"focus":"main","tasks":[
			{"id":"other","project":"B","title":"更新较晚","status":"进行中","date":42},
			{"id":"main","project":"A","title":"继续原讨论","status":"进行中","date":11}
		],
		"engineering":{"slot":{"project":"A","threads":{}}},
		"plans":[{"id":"route","project":"A","phases":[{"steps":[{"code":"A1","priority":"P1","taskId":"main"}]}]}]
	}`}
	denied := func(*State, string, continuity.Project) Round {
		t.Fatal("round lookup with CLI disabled")
		return Round{}
	}
	list, data, err := Build(snapshot, denied, nil)
	var panel struct {
		Main struct{ ID, Route, Step string }
	}
	if err != nil || json.Unmarshal(data, &panel) != nil || list.Current != "main" ||
		panel.Main.ID != "main" || panel.Main.Route != "route" || panel.Main.Step != "A1 · P1" {
		t.Fatal(err, list, string(data))
	}
}
