//go:build !amd64

package window

import "context"

// Recli's own pane windows are written for x64 only. Elsewhere panes move to the
// web view's ordinary windows.

func EnablePopouts(context.Context) bool { return false }
func PopoutControl(int, string)          {}
func PopoutMaximised(int) bool           { return false }
func PopoutTitle(int, string)            {}

// Nor is there minimising to the system tray.
func StartTray(string, []byte, func() bool) {}
func StopTray()                             {}
