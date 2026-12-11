// Package window is what Recli does with Windows' own windows: a pane's window
// of its own, and minimising to the system tray.
package window

// A pane's own window. Left to itself the web view puts window.open in a window
// with an address bar, so Recli makes the window and hands the web view a view
// of its own to put there. The page keeps its hold on it, as it must: the pane
// is moved across, not reloaded.
//
// Wails offers no way in to this, so the web view and its thread are taken from
// Wails' unexported fields. If they are not where they were, EnablePopouts says
// no, and panes move to the web view's ordinary windows.

import (
	"context"
	"errors"
	"reflect"
	"regexp"
	"strconv"
	"sync"
	"syscall"
	"unsafe"

	wails "github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/sys/windows"
)

// Positions of the methods used, in the web view's tables of them.
const (
	envCreateController = 3

	viewGetSettings           = 3
	viewAddNewWindowRequested = 44

	argsGetURI      = 3
	argsPutNew      = 4
	argsPutHandled  = 6
	argsGetDeferral = 9

	deferralComplete = 3

	controllerPutVisible  = 4
	controllerPutBounds   = 6
	controllerMoveFocus   = 12
	controllerNotifyMoved = 23
	controllerClose       = 24
	controllerGetView     = 25

	// put_… of the settings that Wails also turns off in the main window.
	settingsStatusBar    = 10
	settingsDevTools     = 12
	settingsContextMenus = 14
	settingsZoom         = 18

	unknownAddRef  = 1
	unknownRelease = 2
)

var (
	user32 = windows.NewLazySystemDLL("user32.dll")
	dwmapi = windows.NewLazySystemDLL("dwmapi.dll")
	gdi32  = windows.NewLazySystemDLL("gdi32.dll")

	registerClass    = user32.NewProc("RegisterClassExW")
	createWindow     = user32.NewProc("CreateWindowExW")
	defWindowProc    = user32.NewProc("DefWindowProcW")
	destroyWindow    = user32.NewProc("DestroyWindow")
	showWindow       = user32.NewProc("ShowWindow")
	isZoomed         = user32.NewProc("IsZoomed")
	setWindowText    = user32.NewProc("SetWindowTextW")
	getClientRect    = user32.NewProc("GetClientRect")
	getWindowRect    = user32.NewProc("GetWindowRect")
	releaseCapture   = user32.NewProc("ReleaseCapture")
	postMessage      = user32.NewProc("PostMessageW")
	setForeground    = user32.NewProc("SetForegroundWindow")
	getDpiForWindow  = user32.NewProc("GetDpiForWindow")
	getSystemMetrics = user32.NewProc("GetSystemMetrics")
	loadIcon         = user32.NewProc("LoadIconW")
	loadCursor       = user32.NewProc("LoadCursorW")
	setAttribute     = dwmapi.NewProc("DwmSetWindowAttribute")
	solidBrush       = gdi32.NewProc("CreateSolidBrush")
)

type rect struct{ left, top, right, bottom int32 }

// popWindow is one window. Everything about it happens on the window's thread.
type popWindow struct {
	id         int
	hwnd       uintptr
	controller uintptr
}

// handler is a COM object with one method, which is all a callback is.
type handler struct {
	vtable *[4]uintptr
	invoke func(first, second uintptr)
}

var popouts struct {
	once    sync.Once
	ok      bool
	ctx     context.Context
	onUI    func(func())
	env     uintptr
	windows map[uintptr]*popWindow
	// Held here so that they are not collected while the web view has them.
	handlers map[*handler]bool
	vtable   [4]uintptr
	brush    uintptr
}

func com(object uintptr, method int, args ...uintptr) error {
	// The object and its table are the web view's memory, not Go's.
	table := *(*unsafe.Pointer)(*(*unsafe.Pointer)(unsafe.Pointer(&object)))
	address := *(*uintptr)(unsafe.Add(table, uintptr(method)*unsafe.Sizeof(object)))
	result, _, _ := syscall.SyscallN(address, append([]uintptr{object}, args...)...)
	if int32(result) < 0 {
		return syscall.Errno(result)
	}
	return nil
}

func newHandler(invoke func(first, second uintptr)) *handler {
	h := &handler{vtable: &popouts.vtable, invoke: invoke}
	popouts.handlers[h] = true
	return h
}

// address is what the web view is given to call.
func (h *handler) address() uintptr { return uintptr(unsafe.Pointer(h)) }

var unknownID = windows.GUID{Data4: [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}

func makeVTable() [4]uintptr {
	return [4]uintptr{
		windows.NewCallback(func(this uintptr, id *windows.GUID, object *uintptr) uintptr {
			if *id != unknownID {
				*object = 0
				return 0x80004002 // E_NOINTERFACE
			}
			*object = this
			return 0
		}),
		windows.NewCallback(func(this uintptr) uintptr { return 1 }),
		windows.NewCallback(func(this uintptr) uintptr { return 1 }),
		windows.NewCallback(func(this, first, second uintptr) uintptr {
			(*(**handler)(unsafe.Pointer(&this))).invoke(first, second)
			return 0
		}),
	}
}

// field reads one of another package's unexported fields.
func field(object any, name string) (reflect.Value, error) {
	value := reflect.ValueOf(object)
	if value.Kind() != reflect.Pointer || value.Elem().Kind() != reflect.Struct {
		return reflect.Value{}, errors.New("not a pointer to a struct")
	}
	found := value.Elem().FieldByName(name)
	if !found.IsValid() {
		return reflect.Value{}, errors.New("no field " + name)
	}
	return reflect.NewAt(found.Type(), unsafe.Pointer(found.UnsafeAddr())).Elem(), nil
}

// EnablePopouts takes over the making of new windows. false means it could not.
func EnablePopouts(ctx context.Context) bool {
	popouts.once.Do(func() { popouts.ok = enablePopouts(ctx) == nil })
	return popouts.ok
}

func enablePopouts(ctx context.Context) error {
	frontend := ctx.Value("frontend")
	window, err := field(frontend, "mainWindow")
	if err != nil {
		return err
	}
	thread, ok := window.Interface().(interface{ Invoke(func()) bool })
	if !ok {
		return errors.New("no way to the window's thread")
	}
	chromium, err := field(frontend, "chromium")
	if err != nil {
		return err
	}
	env, err := field(chromium.Interface(), "environment")
	if err != nil {
		return err
	}
	view, err := field(chromium.Interface(), "webview")
	if err != nil {
		return err
	}
	if env.Kind() != reflect.Pointer || view.Kind() != reflect.Pointer || env.IsNil() || view.IsNil() {
		return errors.New("the web view is not ready")
	}

	popouts.ctx, popouts.onUI, popouts.env = ctx, func(f func()) { thread.Invoke(f) }, env.Pointer()
	popouts.windows = map[uintptr]*popWindow{}
	popouts.handlers = map[*handler]bool{}
	popouts.vtable = makeVTable()

	address := view.Pointer()
	done := make(chan error, 1)
	popouts.onUI(func() {
		if err := registerPopClass(); err != nil {
			done <- err
			return
		}
		var token int64
		done <- com(address, viewAddNewWindowRequested,
			newHandler(func(_, args uintptr) { newWindowRequested(args) }).address(),
			uintptr(unsafe.Pointer(&token)))
	})
	return <-done
}

// The page asks for a window with the address about:blank#recli-ID-WIDTHxHEIGHT.
var popAddress = regexp.MustCompile(`^about:blank#recli-(\d+)-(\d+)x(\d+)$`)

func newWindowRequested(args uintptr) {
	var uri *uint16
	if com(args, argsGetURI, uintptr(unsafe.Pointer(&uri))) != nil || uri == nil {
		return
	}
	address := windows.UTF16PtrToString(uri)
	windows.CoTaskMemFree(unsafe.Pointer(uri))
	asked := popAddress.FindStringSubmatch(address)
	if asked == nil {
		return // not one of ours
	}
	id, _ := strconv.Atoi(asked[1])
	width, _ := strconv.Atoi(asked[2])
	height, _ := strconv.Atoi(asked[3])

	var deferral uintptr
	if com(args, argsGetDeferral, uintptr(unsafe.Pointer(&deferral))) != nil {
		return
	}
	com(args, unknownAddRef)
	finish := func() {
		com(deferral, deferralComplete)
		com(deferral, unknownRelease)
		com(args, unknownRelease)
	}
	// Handled whatever happens next: a window with an address bar is not wanted,
	// and the page copes with being refused one.
	com(args, argsPutHandled, 1)

	w := &popWindow{id: id}
	if w.hwnd = createPopWindow(width, height); w.hwnd == 0 {
		finish()
		return
	}
	popouts.windows[w.hwnd] = w
	var created *handler
	created = newHandler(func(result, controller uintptr) {
		defer finish()
		defer delete(popouts.handlers, created)
		// The window may have been closed while the view was being made.
		if int32(result) < 0 || controller == 0 || popouts.windows[w.hwnd] != w {
			destroyWindow.Call(w.hwnd)
			return
		}
		com(controller, unknownAddRef)
		w.controller = controller
		var view, settings uintptr
		if com(controller, controllerGetView, uintptr(unsafe.Pointer(&view))) != nil {
			destroyWindow.Call(w.hwnd)
			return
		}
		if com(view, viewGetSettings, uintptr(unsafe.Pointer(&settings))) == nil {
			for _, setting := range []int{settingsStatusBar, settingsDevTools, settingsContextMenus, settingsZoom} {
				com(settings, setting, 0)
			}
			com(settings, unknownRelease)
		}
		w.layout()
		com(args, argsPutNew, view)
		com(view, unknownRelease)
		showWindow.Call(w.hwnd, 5) // SW_SHOW
		setForeground.Call(w.hwnd)
		com(w.controller, controllerPutVisible, 1)
		com(w.controller, controllerMoveFocus, 0)
	})
	if com(popouts.env, envCreateController, w.hwnd, created.address()) != nil {
		destroyWindow.Call(w.hwnd)
		finish()
	}
}

const popClass = "RecliPane"

// windowClass is what Windows is told about a kind of window.
type windowClass struct {
	size, style                        uint32
	procedure                          uintptr
	classExtra, windowExtra            int32
	instance, icon, cursor, background uintptr
	menu, name                         *uint16
	smallIcon                          uintptr
}

func registerPopClass() error {
	var instance windows.Handle
	if err := windows.GetModuleHandleEx(0, nil, &instance); err != nil {
		return err
	}
	icon, _, _ := loadIcon.Call(uintptr(instance), 3) // the application's, as Wails numbers it
	cursor, _, _ := loadCursor.Call(0, 32512)         // the arrow
	popouts.brush, _, _ = solidBrush.Call(0x000a1a0a)
	name := windows.StringToUTF16Ptr(popClass)
	class := windowClass{
		procedure: windows.NewCallback(popProcedure),
		instance:  uintptr(instance), icon: icon, smallIcon: icon, cursor: cursor,
		background: popouts.brush, name: name,
	}
	class.size = uint32(unsafe.Sizeof(class))
	if atom, _, err := registerClass.Call(uintptr(unsafe.Pointer(&class))); atom == 0 {
		return err
	}
	return nil
}

// width and height are as the page measures, before the screen's scaling.
func createPopWindow(width, height int) uintptr {
	// WS_CLIPCHILDREN, so that the background is not painted over the web view.
	const overlappedWindow, useDefault = 0x00cf0000 | 0x02000000, 0x80000000
	hwnd, _, _ := createWindow.Call(0,
		uintptr(unsafe.Pointer(windows.StringToUTF16Ptr(popClass))),
		uintptr(unsafe.Pointer(windows.StringToUTF16Ptr("Recli"))),
		overlappedWindow, useDefault, useDefault, uintptr(width), uintptr(height),
		0, 0, 0, 0)
	if hwnd == 0 {
		return 0
	}
	if dpi, _, _ := getDpiForWindow.Call(hwnd); dpi > 96 {
		const noMove, noZOrder = 0x0002, 0x0004
		user32.NewProc("SetWindowPos").Call(hwnd, 0, 0, 0,
			uintptr(width)*dpi/96, uintptr(height)*dpi/96, noMove|noZOrder)
	}
	// Dark edges, and a border in the application's green where Windows allows it.
	dark, border := int32(1), uint32(0x00306a30)
	setAttribute.Call(hwnd, 20, uintptr(unsafe.Pointer(&dark)), 4)
	setAttribute.Call(hwnd, 34, uintptr(unsafe.Pointer(&border)), 4)
	// Have the frame worked out again, now that popProcedure can answer for it.
	const noSize, noMove, noZOrder, frameChanged = 0x0001, 0x0002, 0x0004, 0x0020
	user32.NewProc("SetWindowPos").Call(hwnd, 0, 0, 0, 0, 0, noSize|noMove|noZOrder|frameChanged)
	return hwnd
}

// frame is how wide the invisible resizing edge of a window is.
func frame() int32 {
	size, _, _ := getSystemMetrics.Call(32)    // SM_CXSIZEFRAME
	padding, _, _ := getSystemMetrics.Call(92) // SM_CXPADDEDBORDER
	return int32(size + padding)
}

// edge is the strip left round the web view for the mouse to resize by.
func (w *popWindow) edge() int32 {
	if full, _, _ := isZoomed.Call(w.hwnd); full != 0 {
		return 0
	}
	return 4
}

func (w *popWindow) layout() {
	if w.controller == 0 {
		return
	}
	var area rect
	getClientRect.Call(w.hwnd, uintptr(unsafe.Pointer(&area)))
	edge := w.edge()
	area = rect{area.left + edge, area.top + edge, area.right - edge, area.bottom - edge}
	// A structure this size is passed by its address on x64.
	com(w.controller, controllerPutBounds, uintptr(unsafe.Pointer(&area)))
}

func popProcedure(hwnd, message, wide, long uintptr) uintptr {
	w := popouts.windows[hwnd]
	switch message {
	case 0x0083: // WM_NCCALCSIZE: the page draws the title bar, so all is client
		if wide != 0 {
			if full, _, _ := isZoomed.Call(hwnd); full != 0 {
				// A maximised window hangs over the screen by its frame.
				area := *(**rect)(unsafe.Pointer(&long))
				by := frame()
				*area = rect{area.left + by, area.top + by, area.right - by, area.bottom - by}
			}
			return 0
		}
	case 0x0084: // WM_NCHITTEST, which reaches us only on the strip round the view
		if w != nil && w.edge() > 0 {
			var around rect
			getWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&around)))
			x, y := int32(int16(long)), int32(int16(long>>16))
			const grip = 8
			column, row := 1, 1
			if x < around.left+grip {
				column = 0
			} else if x >= around.right-grip {
				column = 2
			}
			if y < around.top+grip {
				row = 0
			} else if y >= around.bottom-grip {
				row = 2
			}
			// The window manager's names for the corners and sides.
			return [3][3]uintptr{{13, 12, 14}, {10, 1, 11}, {16, 15, 17}}[row][column]
		}
	case 0x0005: // WM_SIZE
		if w != nil {
			w.layout()
		}
	case 0x0003: // WM_MOVE
		if w != nil && w.controller != 0 {
			com(w.controller, controllerNotifyMoved)
		}
	case 0x0007: // WM_SETFOCUS
		if w != nil && w.controller != 0 {
			com(w.controller, controllerMoveFocus, 0)
		}
	case 0x0024: // WM_GETMINMAXINFO: not so small that the title bar is lost
		(*(**[10]int32)(unsafe.Pointer(&long)))[6] = 360
		(*(**[10]int32)(unsafe.Pointer(&long)))[7] = 200
		return 0
	case 0x0010: // WM_CLOSE: the page takes its pane back first, then asks again
		if w != nil && w.controller != 0 {
			go wails.EventsEmit(popouts.ctx, "popout-close", w.id)
			return 0
		}
	case 0x0002: // WM_DESTROY
		if w != nil {
			delete(popouts.windows, hwnd)
			if w.controller != 0 {
				com(w.controller, controllerClose)
				com(w.controller, unknownRelease)
				w.controller = 0
			}
		}
	}
	result, _, _ := defWindowProc.Call(hwnd, message, wide, long)
	return result
}

// withPopout does something to a window on its thread.
func withPopout(id int, act func(*popWindow)) {
	if !popouts.ok {
		return
	}
	done := make(chan struct{})
	popouts.onUI(func() {
		defer close(done)
		for _, w := range popouts.windows {
			if w.id == id {
				act(w)
				return
			}
		}
	})
	<-done
}

// PopoutControl does what a button or the bar of a pane's window asks.
func PopoutControl(id int, action string) {
	withPopout(id, func(w *popWindow) {
		switch action {
		case "drag":
			releaseCapture.Call()
			postMessage.Call(w.hwnd, 0x00a1, 2, 0) // pressed on the title bar
		case "size":
			releaseCapture.Call()
			postMessage.Call(w.hwnd, 0x00a1, 17, 0) // pressed on the bottom right corner
		case "minimise":
			showWindow.Call(w.hwnd, 6)
		case "maximise":
			if full, _, _ := isZoomed.Call(w.hwnd); full != 0 {
				showWindow.Call(w.hwnd, 9)
			} else {
				showWindow.Call(w.hwnd, 3)
			}
		case "close":
			destroyWindow.Call(w.hwnd)
		}
	})
}

// PopoutMaximised says whether a pane's window fills its screen.
func PopoutMaximised(id int) (full bool) {
	withPopout(id, func(w *popWindow) {
		result, _, _ := isZoomed.Call(w.hwnd)
		full = result != 0
	})
	return full
}

// PopoutTitle names a pane's window, as the taskbar shows it.
func PopoutTitle(id int, title string) {
	withPopout(id, func(w *popWindow) {
		if text, err := windows.UTF16PtrFromString(title); err == nil {
			setWindowText.Call(w.hwnd, uintptr(unsafe.Pointer(text)))
		}
	})
}
