package main

// The note by the clock that says where Recli went. It is a window of its own,
// drawn here, on the tray's thread. It never takes the keyboard: it fades in,
// waits while the pointer is on it, and goes by itself.

import (
	_ "embed"
	"strings"
	"unsafe"

	"recli/internal/settings"

	"golang.org/x/sys/windows"
)

//go:embed frontend/src/assets/VT323-Regular.ttf
var vt323 []byte

const (
	balloonClass = "RecliBalloon"
	balloonShown = 6000 // milliseconds
	balloonTick  = 40
	// Sizes as the page would measure them, before the screen's scaling.
	balloonWidth, balloonHeight = 372, 108
)

var (
	beginPaint    = user32.NewProc("BeginPaint")
	endPaint      = user32.NewProc("EndPaint")
	fillRect      = user32.NewProc("FillRect")
	drawText      = user32.NewProc("DrawTextW")
	drawIcon      = user32.NewProc("DrawIconEx")
	setTimer      = user32.NewProc("SetTimer")
	invalidate    = user32.NewProc("InvalidateRect")
	setLayered    = user32.NewProc("SetLayeredWindowAttributes")
	setWindowPos  = user32.NewProc("SetWindowPos")
	systemInfo    = user32.NewProc("SystemParametersInfoW")
	createFont    = gdi32.NewProc("CreateFontW")
	selectObject  = gdi32.NewProc("SelectObject")
	deleteObject  = gdi32.NewProc("DeleteObject")
	setBackground = gdi32.NewProc("SetBkMode")
	setTextColour = gdi32.NewProc("SetTextColor")
	addFont       = gdi32.NewProc("AddFontMemResourceEx")
)

// balloon is used only on the tray's thread.
var balloon struct {
	window         uintptr
	registered     bool
	age, alpha     int
	scale          int // dots per inch
	tone, back     uint32
	title, message string
}

// balloonColours gives the text colour and the background for a chosen colour,
// as Windows writes them: blue, green, red.
func balloonColours(colour string) (tone, back uint32) {
	rgb := map[string][3]uint32{"amber": {255, 176, 0}, "white": {232, 240, 232}}[colour]
	if rgb == [3]uint32{} {
		rgb = [3]uint32{51, 255, 102} // green
		var custom [3]uint32
		if len(colour) == 7 && colour[0] == '#' {
			ok := true
			for i := range 6 {
				digit := strings.IndexByte("0123456789abcdef", colour[i+1]|0x20)
				if digit < 0 {
					ok = false
					break
				}
				custom[i/2] = custom[i/2]*16 + uint32(digit)
			}
			// A colour too dark to read on the dark background is left unused.
			if ok && 2126*custom[0]+7152*custom[1]+722*custom[2] >= 90*10000 {
				rgb = custom
			}
		}
	}
	return mix(rgb, 100), mix(rgb, 7)
}

// mix is a colour at a percentage of its strength.
func mix(rgb [3]uint32, percent uint32) uint32 {
	return rgb[0]*percent/100 | rgb[1]*percent/100<<8 | rgb[2]*percent/100<<16
}

func scaled(size int) int32 { return int32(size * balloon.scale / 96) }

func showBalloon() {
	closeBalloon()
	if !balloon.registered && !registerBalloon() {
		return
	}
	chosen := settings.Default()
	if path, err := settings.Path(); err == nil {
		chosen, _ = settings.Load(path)
	}
	balloon.tone, balloon.back = balloonColours(chosen.Colour)
	balloon.title = "Recli is still running"
	balloon.message = "Minimised to the system tray. Click here or the tray icon to return."
	balloon.age, balloon.alpha = 0, 0

	// Topmost, off the taskbar, never active, and see-through enough to fade.
	const extra, popup = 0x00000008 | 0x00000080 | 0x08000000 | 0x00080000, 0x80000000
	name := windows.StringToUTF16Ptr(balloonClass)
	window, _, _ := createWindow.Call(extra, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(name)),
		popup, 0, 0, 0, 0, 0, 0, 0, 0)
	if window == 0 {
		return
	}
	balloon.window = window
	dpi, _, _ := getDpiForWindow.Call(window)
	balloon.scale = max(int(dpi), 96)

	round, border := int32(2), mix([3]uint32{balloon.tone & 255, balloon.tone >> 8 & 255, balloon.tone >> 16}, 55)
	setAttribute.Call(window, 33, uintptr(unsafe.Pointer(&round)), 4)
	setAttribute.Call(window, 34, uintptr(unsafe.Pointer(&border)), 4)

	// Just inside the corner of the screen that the taskbar leaves free.
	var work rect
	systemInfo.Call(0x0030, 0, uintptr(unsafe.Pointer(&work)), 0)
	width, height := scaled(balloonWidth), scaled(balloonHeight)
	const noActivate = 0x0010
	setWindowPos.Call(window, ^uintptr(0), uintptr(work.right-width-scaled(12)), uintptr(work.bottom-height-scaled(12)),
		uintptr(width), uintptr(height), noActivate)
	setLayered.Call(window, 0, 0, 2)
	showWindow.Call(window, 4) // SW_SHOWNOACTIVATE
	setTimer.Call(window, 1, balloonTick, 0)
}

func closeBalloon() {
	if balloon.window != 0 {
		destroyWindow.Call(balloon.window)
		balloon.window = 0
	}
}

func registerBalloon() bool {
	var count uint32
	addFont.Call(uintptr(unsafe.Pointer(&vt323[0])), uintptr(len(vt323)), 0, uintptr(unsafe.Pointer(&count)))
	var instance windows.Handle
	if windows.GetModuleHandleEx(0, nil, &instance) != nil {
		return false
	}
	hand, _, _ := loadCursor.Call(0, 32649)
	class := windowClass{
		instance: uintptr(instance), cursor: hand, name: windows.StringToUTF16Ptr(balloonClass),
		procedure: windows.NewCallback(balloonProcedure),
	}
	class.size = uint32(unsafe.Sizeof(class))
	atom, _, _ := registerClass.Call(uintptr(unsafe.Pointer(&class)))
	balloon.registered = atom != 0
	return balloon.registered
}

func balloonProcedure(hwnd, message, wide, long uintptr) uintptr {
	switch message {
	case 0x0113: // WM_TIMER
		var at struct{ x, y int32 }
		var around rect
		getCursorPos.Call(uintptr(unsafe.Pointer(&at)))
		getWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&around)))
		pointed := at.x >= around.left && at.x < around.right && at.y >= around.top && at.y < around.bottom
		if !pointed {
			balloon.age += balloonTick
		}
		if balloon.age >= balloonShown {
			closeBalloon()
			return 0
		}
		// In over a moment, and out over the last half second.
		alpha := min(balloon.alpha+40, 245, (balloonShown-balloon.age)/2)
		if pointed {
			alpha = 245
		}
		balloon.alpha = alpha
		setLayered.Call(hwnd, 0, uintptr(alpha), 2)
		line := rect{0, scaled(balloonHeight - 4), scaled(balloonWidth), scaled(balloonHeight)}
		invalidate.Call(hwnd, uintptr(unsafe.Pointer(&line)), 0)
		return 0
	case 0x000f: // WM_PAINT
		paintBalloon(hwnd)
		return 0
	case 0x0021: // WM_MOUSEACTIVATE
		return 3 // MA_NOACTIVATE
	case 0x0202: // WM_LBUTTONUP: the cross only dismisses, anywhere else returns
		x, y := int32(int16(long)), int32(int16(long>>16))
		cross := x >= scaled(balloonWidth-30) && y < scaled(30)
		closeBalloon()
		if !cross {
			showFromTray()
		}
		return 0
	}
	result, _, _ := defWindowProc.Call(hwnd, message, wide, long)
	return result
}

func paintBalloon(hwnd uintptr) {
	var paint struct {
		dc                uintptr
		erase             int32
		area              rect
		restore, includes int32
		reserved          [32]byte
	}
	dc, _, _ := beginPaint.Call(hwnd, uintptr(unsafe.Pointer(&paint)))
	if dc == 0 {
		return
	}
	defer endPaint.Call(hwnd, uintptr(unsafe.Pointer(&paint)))

	fill := func(area rect, colour uint32) {
		brush, _, _ := solidBrush.Call(uintptr(colour))
		fillRect.Call(dc, uintptr(unsafe.Pointer(&area)), brush)
		deleteObject.Call(brush)
	}
	width, height := scaled(balloonWidth), scaled(balloonHeight)
	fill(rect{0, 0, width, height}, balloon.back)
	fill(rect{0, 0, scaled(4), height}, balloon.tone)
	// What is left of its time.
	left := width * int32(balloonShown-balloon.age) / balloonShown
	fill(rect{0, height - scaled(3), left, height}, balloon.tone)

	drawIcon.Call(dc, uintptr(scaled(18)), uintptr(scaled(20)), tray.bigIcon, uintptr(scaled(40)), uintptr(scaled(40)), 0, 0, 3)

	setBackground.Call(dc, 1) // text with nothing behind it
	write := func(text string, size int, area rect, flags uintptr) {
		face := windows.StringToUTF16Ptr("VT323")
		font, _, _ := createFont.Call(uintptr(-scaled(size)), 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 4, 0, uintptr(unsafe.Pointer(face)))
		old, _, _ := selectObject.Call(dc, font)
		setTextColour.Call(dc, uintptr(balloon.tone))
		wide := windows.StringToUTF16(text)
		drawText.Call(dc, uintptr(unsafe.Pointer(&wide[0])), ^uintptr(0), uintptr(unsafe.Pointer(&area)), flags)
		selectObject.Call(dc, old)
		deleteObject.Call(font)
	}
	const oneLine, wordBreak, centred, ellipsis = 0x0020, 0x0010, 0x0001, 0x8000
	write(balloon.title, 23, rect{scaled(72), scaled(14), width - scaled(32), scaled(40)}, oneLine|ellipsis)
	write(balloon.message, 18, rect{scaled(72), scaled(44), width - scaled(16), height - scaled(6)}, wordBreak)
	write("x", 22, rect{width - scaled(30), scaled(6), width - scaled(6), scaled(30)}, oneLine|centred)
}
