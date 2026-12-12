package window

// The loading screen that comes before the window. Wails keeps its window
// hidden until the page has loaded, and on a slow machine that is a second or
// more of nothing. This is a small window of Windows' own, drawn at once, and
// closed when the page is ready to take over.

import (
	"runtime"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	splashClass = "RecliSplash"

	wsPopup        = 0x80000000
	wsExTopmost    = 0x00000008
	wsExToolWindow = 0x00000080
	wsExNoActivate = 0x08000000
	showNoActivate = 4

	wmPaint   = 0x000F
	wmClose   = 0x0010
	wmDestroy = 0x0002

	dtCenter     = 0x0001
	dtVCenter    = 0x0004
	dtSingleLine = 0x0020

	splashWidth, splashHeight = 280, 130
)

var (
	createPen   = gdi32.NewProc("CreatePen")
	stockObject = gdi32.NewProc("GetStockObject")
	rectangle   = gdi32.NewProc("Rectangle")
)

// splash holds the one loading window. It is made on a thread of its own, and
// closed from wherever the page is found ready.
var splash struct {
	once sync.Once
	mu   sync.Mutex
	hwnd  uintptr
	font  []byte // kept here so the memory given to Windows stays put
	scale int    // dots to the inch, as a multiple of 96
}

// StartSplash shows the loading window at once, and returns before it is
// there. font is VT323, which the name is drawn in.
func StartSplash(font []byte) {
	splash.once.Do(func() {
		splash.font = font
		go splashWindow()
		// A window that never hears about the page must not stay forever.
		time.AfterFunc(30*time.Second, StopSplash)
	})
}

// StopSplash closes the loading window, if it is still there.
func StopSplash() {
	splash.mu.Lock()
	hwnd := splash.hwnd
	splash.mu.Unlock()
	if hwnd != 0 {
		postMessage.Call(hwnd, wmClose, 0, 0)
	}
}

func splashWindow() {
	runtime.LockOSThread() // windows belong to a thread

	var instance windows.Handle
	if windows.GetModuleHandleEx(0, nil, &instance) != nil {
		return
	}

	// The retro font is in memory only, so Windows is given a copy of it.
	if len(splash.font) > 0 {
		var added uint32
		addFont.Call(uintptr(unsafe.Pointer(&splash.font[0])), uintptr(len(splash.font)), 0,
			uintptr(unsafe.Pointer(&added)))
	}

	name := windows.StringToUTF16Ptr(splashClass)
	cursor, _, _ := loadCursor.Call(0, 32512) // IDC_ARROW, or there is none over it
	class := windowClass{
		instance:   uintptr(instance),
		name:       name,
		cursor:     cursor,
		background: brush(2, 12, 4),
		procedure: windows.NewCallback(func(hwnd, message, wide, long uintptr) uintptr {
			switch message {
			case wmPaint:
				paintSplash(hwnd)
				return 0
			case wmClose:
				destroyWindow.Call(hwnd)
				return 0
			case wmDestroy:
				splash.mu.Lock()
				if splash.hwnd == hwnd {
					splash.hwnd = 0
				}
				splash.mu.Unlock()
				user32.NewProc("PostQuitMessage").Call(0)
				return 0
			}
			result, _, _ := defWindowProc.Call(hwnd, message, wide, long)
			return result
		}),
	}
	class.size = uint32(unsafe.Sizeof(class))
	if atom, _, _ := registerClass.Call(uintptr(unsafe.Pointer(&class))); atom == 0 {
		return
	}

	// Small, and in step with the scaling of the screen.
	dpi, _, _ := user32.NewProc("GetDpiForSystem").Call()
	if dpi == 0 {
		dpi = 96
	}
	splash.scale = max(int(dpi)/96, 1)
	scale := func(n int) int { return n * splash.scale }
	width, height := scale(splashWidth), scale(splashHeight)
	screenWidth, _, _ := getSystemMetrics.Call(0)  // SM_CXSCREEN
	screenHeight, _, _ := getSystemMetrics.Call(1) // SM_CYSCREEN
	x := (int(screenWidth) - width) / 2
	y := (int(screenHeight) - height) / 2

	hwnd, _, _ := createWindow.Call(
		wsExTopmost|wsExToolWindow|wsExNoActivate,
		uintptr(unsafe.Pointer(name)), 0,
		wsPopup, uintptr(x), uintptr(y), uintptr(width), uintptr(height),
		0, 0, uintptr(instance), 0)
	if hwnd == 0 {
		return
	}
	splash.mu.Lock()
	splash.hwnd = hwnd
	splash.mu.Unlock()
	showWindow.Call(hwnd, showNoActivate)

	var message struct {
		window       uintptr
		id           uint32
		wide, long   uintptr
		time         uint32
		x, y, unused int32
	}
	for {
		result, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&message)), 0, 0, 0)
		if int32(result) <= 0 {
			break
		}
		dispatchMessage.Call(uintptr(unsafe.Pointer(&message)))
	}
}

// paintSplash draws the frame, the name and the word under it, in the same
// phosphor green as the loading screen in the page.
func paintSplash(hwnd uintptr) {
	var paint splashPaint
	dc, _, _ := beginPaint.Call(hwnd, uintptr(unsafe.Pointer(&paint)))
	if dc == 0 {
		return
	}
	defer endPaint.Call(hwnd, uintptr(unsafe.Pointer(&paint)))

	var area rect
	getClientRect.Call(hwnd, uintptr(unsafe.Pointer(&area)))
	width, height := area.right, area.bottom

	green := colour(57, 255, 136)
	pen, _, _ := createPen.Call(0, 1, green) // PS_SOLID, one pixel
	oldPen, _, _ := selectObject.Call(dc, pen)
	empty, _, _ := stockObject.Call(5) // NULL_BRUSH
	oldBrush, _, _ := selectObject.Call(dc, empty)
	// Two lines, as the web side's loading screen has.
	rectangle.Call(dc, 1, 1, uintptr(width-1), uintptr(height-1))
	rectangle.Call(dc, 5, 5, uintptr(width-5), uintptr(height-5))
	selectObject.Call(dc, oldBrush)
	selectObject.Call(dc, oldPen)
	deleteObject.Call(pen)

	setBackground.Call(dc, 1) // text with nothing behind it
	setTextColour.Call(dc, green)
	write := func(text string, size int, area rect, flags uintptr) {
		face := windows.StringToUTF16Ptr("VT323")
		font, _, _ := createFont.Call(uintptr(-size), 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 4, 0, uintptr(unsafe.Pointer(face)))
		old, _, _ := selectObject.Call(dc, font)
		wide := windows.StringToUTF16(text)
		drawText.Call(dc, uintptr(unsafe.Pointer(&wide[0])), ^uintptr(0), uintptr(unsafe.Pointer(&area)), flags)
		selectObject.Call(dc, old)
		deleteObject.Call(font)
	}
	// The sizes follow the screen: the numbers are for 96 dots to the inch,
	// and the window was made larger on a sharper screen.
	line := int32(splash.scale)
	write("Recli", 44*splash.scale, rect{0, 8 * line, width, height - 34*line}, dtCenter|dtVCenter|dtSingleLine)
	write("Starting", 18*splash.scale, rect{0, height - 42*line, width, height - 10*line}, dtCenter|dtVCenter|dtSingleLine)
}

// splashPaint is what BeginPaint and EndPaint share.
type splashPaint struct {
	device  uintptr
	erase   int32
	restore uint32
	area    rect
	inc     int32
	update  int32
	reserve [32]byte
}

// brush is a solid colour, in the order of red, green and blue.
func brush(red, green, blue int) uintptr {
	b, _, _ := solidBrush.Call(colour(red, green, blue))
	return b
}

// colour is Windows' order of the three: blue, green, red.
func colour(red, green, blue int) uintptr {
	return uintptr(blue)<<16 | uintptr(green)<<8 | uintptr(red)
}
