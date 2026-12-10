package main

// What the web side can ask of Windows. The work is in internal/desktop and
// internal/window; these only offer it to the page.

import (
	"recli/internal/desktop"
	"recli/internal/window"
)

// AutoStart reports whether this Recli starts when the user signs in.
func (a *App) AutoStart() bool { return desktop.AutoStart() }

// SetAutoStart turns starting at sign-in on or off.
func (a *App) SetAutoStart(on bool) error { return desktop.SetAutoStart(on) }

// InExplorer reports whether "Open in Recli" is offered.
func (a *App) InExplorer() bool { return desktop.InExplorer() }

// SetInExplorer offers "Open in Recli" or stops offering it.
func (a *App) SetInExplorer(on bool) error { return desktop.SetInExplorer(on) }

// EnablePopouts takes over the making of new windows. false means it could not.
func (a *App) EnablePopouts() bool { return window.EnablePopouts(a.ctx) }

// PopoutControl does what a button or the bar of a pane's window asks.
func (a *App) PopoutControl(id int, action string) { window.PopoutControl(id, action) }

// PopoutMaximised says whether a pane's window fills its screen.
func (a *App) PopoutMaximised(id int) bool { return window.PopoutMaximised(id) }

// PopoutTitle names a pane's window, as the taskbar shows it.
func (a *App) PopoutTitle(id int, title string) { window.PopoutTitle(id, title) }
