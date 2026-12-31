package main

/*
#import <Cocoa/Cocoa.h>
#include <stdlib.h>
#include <string.h>

// Resolve the user's browser locally. The scheme lookup performs no navigation.
// Opening an HTML file by extension alone could launch the user's editor.
static char *pbReportBrowser(void) {
    @autoreleasepool {
        NSURL *scheme = [NSURL URLWithString:@"https://localhost/"];
        NSURL *app = [[NSWorkspace sharedWorkspace] URLForApplicationToOpenURL:scheme];
        return app.isFileURL ? strdup(app.path.fileSystemRepresentation) : NULL;
    }
}
*/
import "C"

import (
	"os/exec"
	"unsafe"
)

func openReportInBrowser(path string) bool {
	browser := C.pbReportBrowser()
	if browser == nil {
		return false
	}
	defer C.free(unsafe.Pointer(browser))
	return exec.Command("/usr/bin/open", "-a", C.GoString(browser), path).Run() == nil
}
