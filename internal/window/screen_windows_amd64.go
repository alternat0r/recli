package window

import "unsafe"

// ScreenRoom is the size of the main screen without the taskbar, measured as the
// page would measure it, before the screen's scaling. 0, 0 if Windows will not say.
func ScreenRoom() (width, height int) {
	const workArea = 0x30
	var area struct{ left, top, right, bottom int32 }
	if ok, _, _ := systemInfo.Call(workArea, 0, uintptr(unsafe.Pointer(&area)), 0); ok == 0 {
		return 0, 0
	}
	dpi, _, _ := user32.NewProc("GetDpiForSystem").Call()
	if dpi == 0 {
		return 0, 0
	}
	return int(area.right-area.left) * 96 / int(dpi), int(area.bottom-area.top) * 96 / int(dpi)
}

// Fit makes a window no bigger than the room for it, which would put its edges,
// and what is on them, off the screen.
func Fit(width, height, roomWidth, roomHeight int) (int, int) {
	if roomWidth > 0 {
		width = min(width, roomWidth)
	}
	if roomHeight > 0 {
		height = min(height, roomHeight)
	}
	return width, height
}
