package main

// FunctionMapView is a desktop-only projection. Neither the grant nor the
// journal (including private paths and previous bindings) crosses the bridge.
type FunctionMapView struct {
	Project  string               `json:"project"`
	Version  int64                `json:"version"`
	Reviewed bool                 `json:"reviewed"`
	Groups   []FunctionGroup      `json:"groups"`
	Round    []FunctionAssignment `json:"round"`
	Bound    []string             `json:"bound"`
}

type FunctionGroup struct {
	Branch string   `json:"branch"`
	Name   string   `json:"name"`
	Items  []string `json:"items"`
}

type FunctionAssignment struct {
	Priority string   `json:"priority"`
	Title    string   `json:"title"`
	Path     []string `json:"path"`
	Role     string   `json:"role,omitempty"`
	TaskID   string   `json:"taskId,omitempty"`
	Decision string   `json:"decision,omitempty"`
}

func emptyFunctionMap(project string) FunctionMapView {
	return FunctionMapView{Project: project, Groups: []FunctionGroup{}, Round: []FunctionAssignment{}, Bound: []string{}}
}
