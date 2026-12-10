//go:build !amd64

package main

// Recli's own pane windows are written for x64 only. Elsewhere panes move to the
// web view's ordinary windows.

func (a *App) EnablePopouts() bool       { return false }
func (a *App) PopoutControl(int, string) {}
func (a *App) PopoutMaximised(int) bool  { return false }
func (a *App) PopoutTitle(int, string)   {}

// Nor is there minimising to the system tray.
func (a *App) startTray(string) {}
func stopTray()                 {}
