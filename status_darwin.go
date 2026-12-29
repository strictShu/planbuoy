package main

/*
#cgo CFLAGS: -x objective-c -fobjc-arc -mmacosx-version-min=13.0
#cgo LDFLAGS: -framework Cocoa -framework QuartzCore
#include <stdlib.h>
void pbStart(void);
int pbCanQuit(void);
void pbToggle(void);
void pbUpdate(const char *json);
void pbAck(int ok);
*/
import "C"
import (
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"unsafe"
)

var panelAction func(string, string)

//export pbCommand
func pbCommand(name, value *C.char) {
	op, v := C.GoString(name), C.GoString(value)
	if panelAction != nil {
		go panelAction(op, v)
	}
}
func toggleStatus() { C.pbToggle() }

func canQuitPanel() bool { return C.pbCanQuit() != 0 }
func installStatus(app *application.App, d *Desktop) {
	panelAction = func(action, value string) {
		switch action {
		case "quit":
			app.Quit()
		case "add":
			var version int
			err := d.store.db.QueryRow("SELECT version FROM workspace WHERE id=1").Scan(&version)
			if err == nil {
				_, err = d.Continue("capture", "", value, version)
			}
			d.store.CaptureResult(err == nil)
		default:
			d.open(destination{Kind: action, Value: value})
		}
	}
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) { C.pbStart() })
	d.paint = func(_ reviewList, data []byte) {
		p := C.CString(string(data))
		defer C.free(unsafe.Pointer(p))
		C.pbUpdate(p)
	}
}
func (s *Store) CaptureResult(ok bool) {
	if ok {
		C.pbAck(1)
	} else {
		C.pbAck(0)
	}
}
