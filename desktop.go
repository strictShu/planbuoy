package main

import (
	"encoding/json"
	"errors"
	"log"
	"runtime/debug"
	"strconv"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

type destination struct {
	Kind    string `json:"kind"`
	Value   string `json:"value"`
	Project string `json:"project,omitempty"`
}

func (c reviewList) review() destination {
	switch len(c.Items) {
	case 0:
		return destination{Kind: "open"}
	case 1:
		item := c.Items[0]
		return destination{Kind: "task", Value: item.Task, Project: item.Project}
	default:
		return destination{Kind: "status", Value: "等我确认"}
	}
}

// Derive all display fields from a single Load, including the core reminder list.
// This also works with external CLI access turned off.
func menuSnapshot(snap Snapshot) (reviewList, []byte, error) {
	var w workspace
	var list reviewList
	if err := json.Unmarshal([]byte(snap.Data), &w); err != nil {
		return list, nil, err
	}
	list = w.reminders(snap.Version)
	if list.Count != len(list.Items) {
		return list, nil, errors.New("inconsistent reminder list")
	}
	counts := []int{list.Count, 0, 0}
	for _, t := range w.Tasks {
		if t.Demo {
			continue
		}
		switch t.Status {
		case "进行中":
			counts[1]++
		case "已阻塞":
			counts[2]++
		}
	}
	panel := map[string]any{"version": list.Version, "reviewCount": list.Count, "counts": counts, "current": list.Current, "theme": w.Theme}
	if list.Count == 1 {
		panel["singleReview"] = list.Items[0].Task
	}
	if t := w.find(list.Main); t != nil {
		var summary struct{ Summary string }
		if err := json.Unmarshal([]byte(w.result(t).Result), &summary); err != nil {
			return list, nil, err
		}
		next := fallback(t.Next, fallback(t.Note, "进展尚未同步。"))
		if t.Status == "已完成" {
			next = "当前主线已完成。"
		}
		if c := checks(t.Evidence); len(c) > 0 && c[0].State == "待复验" {
			x := c[0]
			next = "待复验 · " + x.Module + " " + x.Revision + "（" + x.Environment + "）\n" + t.Next
		}
		main := map[string]any{"id": t.ID, "title": t.Title, "project": fallback(t.Project, "收集箱"), "agent": t.Agent, "status": t.Status, "next": next, "summary": summary.Summary, "demo": t.Demo}
		for i := range w.Plans {
			p := &w.Plans[i]
			if _, step := p.position(t.ID); step != nil {
				main["step"] = step.Code + " · " + step.Priority
				main["route"] = p.ID
				break
			}
		}
		panel["main"] = main
	}
	rows := []map[string]string{}
	for _, status := range []string{"等我确认", "已阻塞", "进行中", "待办"} {
		for _, item := range w.Tasks {
			if item.Demo || item.ID == list.Main || item.Status != status || len(rows) >= 2 {
				continue
			}
			rows = append(rows, map[string]string{"id": item.ID, "title": item.Title, "status": status, "agent": item.Agent, "project": fallback(item.Project, "收集箱")})
		}
	}
	panel["rows"] = rows
	data, err := json.Marshal(panel)
	return list, data, err
}

type Desktop struct {
	store                        *Store
	app                          *application.App
	mu                           sync.Mutex
	list                         reviewList
	paint                        func(reviewList, []byte)
	window                       *application.WebviewWindow
	generation                   int
	ready                        bool
	pending                      destination
	checking, quitting, approved bool
}

func (d *Desktop) refresh() {
	d.mu.Lock()
	version := d.list.Version
	d.mu.Unlock()
	snap, err := d.store.LoadAfter(version)
	if err != nil {
		log.Print(err)
		return
	}
	if snap.Version <= version {
		return
	}
	list, data, err := menuSnapshot(snap)
	if err != nil {
		log.Print(err)
		return
	}
	application.InvokeSync(func() {
		d.mu.Lock()
		if list.Version <= d.list.Version {
			d.mu.Unlock()
			return
		}
		d.list = list
		w, ready := d.window, d.ready
		d.mu.Unlock()
		if d.paint != nil {
			d.paint(list, data)
		}
		if w != nil && ready {
			w.EmitEvent("workspace-changed")
		}
	})
}

func (d *Desktop) resolveLocked(target destination) destination {
	switch target.Kind {
	case "review":
		return d.list.review()
	case "open":
		return destination{Kind: "home"}
	}
	return target
}

// The WebView asks for its route after registering both event handlers.
// A late callback from a previous window cannot consume the new intent.
func (d *Desktop) Ready(generation int) (destination, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.window == nil || generation != d.generation {
		return destination{}, errors.New("window closed")
	}
	d.ready = true
	if d.checking {
		go d.window.EmitEvent("prepare-close", generation)
	}
	return d.resolveLocked(d.pending), nil
}

func (d *Desktop) open(target destination) {
	d.refresh()
	application.InvokeSync(func() {
		d.mu.Lock()
		d.pending = target
		w, ready := d.window, d.ready
		if w == nil {
			d.generation++
			generation := d.generation
			d.mu.Unlock()
			w = d.app.Window.NewWithOptions(application.WebviewWindowOptions{
				Title: "PlanBuoy · 0.9.2 隔离预览", Width: 1220, Height: 810, MinWidth: 920, MinHeight: 620,
				URL: "/?desk=" + strconv.Itoa(generation),
				Mac: application.MacWindow{Backdrop: application.MacBackdropNormal, TitleBar: application.MacTitleBarHiddenInset},
			})
			w.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
				d.mu.Lock()
				if d.window != w {
					d.mu.Unlock()
					return
				}
				if !d.approved {
					e.Cancel()
					d.mu.Unlock()
					d.requestClose(false)
					return
				}
				d.window = nil
				d.ready, d.checking, d.approved, d.quitting = false, false, false, false
				d.mu.Unlock()
				d.store.Editing("")
				// Release transient snapshot buffers once after a quiet close.
				time.AfterFunc(3*time.Second, func() {
					d.mu.Lock()
					idle := d.window == nil && d.generation == generation
					d.mu.Unlock()
					if idle {
						// Drop unused SQLite cache pages before releasing Go buffers.
						if _, err := d.store.db.Exec("PRAGMA shrink_memory"); err != nil {
							log.Print(err)
						}
						debug.FreeOSMemory()
					}
				})
			})
			d.mu.Lock()
			d.window = w
			d.mu.Unlock()
			d.app.Show()
			w.Focus()
			return
		}
		route := d.resolveLocked(target)
		d.mu.Unlock()
		d.app.Show()
		// Only an explicit open reaches this branch. Keep maximised and
		// full-screen windows in place and avoid a second key-window request.
		if w.IsMinimised() {
			w.UnMinimise()
		}
		if !w.IsFocused() {
			w.Focus()
		}
		if ready && route.Kind != "restore" {
			w.EmitEvent("tray-route", route)
		}
	})
}

// Use the same post-commit refresh for GUI mutations, even when the renderer
// closes before receiving the acknowledgement.
func (d *Desktop) Save(data string, version int) error {
	if err := d.store.Save(data, version); err != nil {
		return err
	}
	d.refresh()
	return nil
}

func (d *Desktop) Continue(op, id, title string, version int) (Snapshot, error) {
	snap, err := d.store.Continue(op, id, title, version)
	if err == nil {
		d.refresh()
	}
	return snap, err
}

// Cancel native termination until Vue has frozen input and drained local writes.
// Never wait for JS on the AppKit thread.
func (d *Desktop) shouldQuit() bool {
	if !canQuitPanel() {
		d.mu.Lock()
		if d.approved && d.quitting && d.window != nil {
			d.approved, d.quitting = false, false
			go d.window.EmitEvent("cancel-close")
		}
		d.mu.Unlock()
		return false
	}
	d.mu.Lock()
	ok := d.window == nil || d.approved && d.quitting
	d.mu.Unlock()
	if !ok {
		d.requestClose(true)
	}
	return ok
}

func (d *Desktop) requestClose(quit bool) {
	d.mu.Lock()
	w, gen := d.window, d.generation
	if w == nil || d.approved {
		d.mu.Unlock()
		return
	}
	d.quitting = d.quitting || quit
	send := !d.checking && d.ready
	d.checking = true
	d.mu.Unlock()
	if send {
		go w.EmitEvent("prepare-close", gen)
	}
}

// A reply from a previous WKWebView must not release the current one.
func (d *Desktop) FinishClose(generation int, ok bool) {
	d.mu.Lock()
	if generation != d.generation || !d.checking || d.window == nil {
		d.mu.Unlock()
		return
	}
	w, quit := d.window, d.quitting
	d.checking = false
	d.approved = ok
	if !ok {
		d.quitting = false
	}
	d.mu.Unlock()
	if !ok {
		return
	}
	if quit {
		go d.app.Quit()
	} else {
		go w.Close()
	}
}
