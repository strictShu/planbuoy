//go:build !darwin

package main

import "github.com/wailsapp/wails/v3/pkg/application"

func installStatus(app *application.App, d *Desktop) {}
func (s *Store) PanelState(data string)              {}
func (s *Store) CaptureResult(ok bool)               {}

func toggleStatus() {}

func canQuitPanel() bool { return true }
