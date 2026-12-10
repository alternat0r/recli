package window

// Minimising to the system tray. Wails has nothing for it, so this watches for
// the main window being minimised, hides it, and puts an icon by the clock
// until it is wanted again. It runs on a thread of its own with a hidden window
// to hear from the icon.

import (
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	trayClass    = "RecliTray"
	trayCallback = 0x8000 + 1 // WM_APP: the mouse on the icon
	trayQuit     = 0x8000 + 2 // WM_APP: the application is ending

	menuShow = 1
	menuQuit = 2
)

var (
	shell32 = windows.NewLazySystemDLL("shell32.dll")

	notifyIcon          = shell32.NewProc("Shell_NotifyIconW")
	setWinEventHook     = user32.NewProc("SetWinEventHook")
	unhookWinEvent      = user32.NewProc("UnhookWinEvent")
	getMessage          = user32.NewProc("GetMessageW")
	dispatchMessage     = user32.NewProc("DispatchMessageW")
	sendMessage         = user32.NewProc("SendMessageW")
	registerMessage     = user32.NewProc("RegisterWindowMessageW")
	changeMessageFilter = user32.NewProc("ChangeWindowMessageFilterEx")
	loadImage           = user32.NewProc("LoadImageW")
	createMenu          = user32.NewProc("CreatePopupMenu")
	appendMenu          = user32.NewProc("AppendMenuW")
	trackMenu           = user32.NewProc("TrackPopupMenu")
	destroyMenu         = user32.NewProc("DestroyMenu")
	getCursorPos        = user32.NewProc("GetCursorPos")
	showWindowAsync     = user32.NewProc("ShowWindowAsync")
)

type iconData struct {
	size            uint32
	window          uintptr
	id, flags       uint32
	callbackMessage uint32
	icon            uintptr
	tip             [128]uint16
	state, mask     uint32
	info            [256]uint16
	version         uint32
	infoTitle       [64]uint16
	infoFlags       uint32
	item            windows.GUID
	balloonIcon     uintptr
}

// tray is used only on its own thread, apart from window.
var tray struct {
	window  uintptr // the hidden one, once the thread is running
	main    uintptr // the main window, while it is hidden
	title   string
	icon    uintptr
	bigIcon uintptr // for the balloon
	font    []byte  // VT323, for the balloon
}

// StartTray watches for the main window, named title, being minimised, and
// hides it if wanted says so. font is VT323, for the note that says where it went.
func StartTray(title string, font []byte, wanted func() bool) {
	tray.font = font
	ready := make(chan struct{})
	go func() {
		runtime.LockOSThread() // windows and hooks belong to a thread
		tray.title = title
		window := createTrayWindow()
		if window == 0 {
			close(ready)
			return
		}
		tray.window = window

		minimised := windows.NewCallback(func(_, _, hwnd uintptr, object, child int32, _, _ uint32) uintptr {
			if object == 0 && child == 0 && wanted() && isMainWindow(hwnd) {
				hideToTray(hwnd)
			}
			return 0
		})
		const minimiseStart = 0x0016
		hook, _, _ := setWinEventHook.Call(minimiseStart, minimiseStart, 0, minimised, uintptr(windows.GetCurrentProcessId()), 0, 0)
		close(ready)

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
		unhookWinEvent.Call(hook)
	}()
	<-ready
}

// StopTray takes the icon away before the application goes.
func StopTray() {
	if tray.window != 0 {
		sendMessage.Call(tray.window, trayQuit, 0, 0)
	}
}

func isMainWindow(hwnd uintptr) bool {
	var text [64]uint16
	user32.NewProc("GetWindowTextW").Call(hwnd, uintptr(unsafe.Pointer(&text[0])), uintptr(len(text)))
	return windows.UTF16ToString(text[:]) == tray.title
}

func trayIcon() iconData {
	data := iconData{window: tray.window, id: 1, callbackMessage: trayCallback, icon: tray.icon}
	data.size = uint32(unsafe.Sizeof(data))
	data.flags = 0x01 | 0x02 | 0x04 | 0x80 // message, icon, tip, and show the tip
	copy(data.tip[:len(data.tip)-1], windows.StringToUTF16(tray.title))
	return data
}

func addIcon() bool {
	data := trayIcon()
	added, _, _ := notifyIcon.Call(0, uintptr(unsafe.Pointer(&data))) // NIM_ADD
	return added != 0
}

func removeIcon() {
	data := trayIcon()
	notifyIcon.Call(2, uintptr(unsafe.Pointer(&data))) // NIM_DELETE
}

func hideToTray(hwnd uintptr) {
	// With no icon there would be no way back, so the window stays where it is.
	if tray.main == 0 && addIcon() {
		tray.main = hwnd
		showWindowAsync.Call(hwnd, 0) // SW_HIDE
		showBalloon()
	}
}

func showFromTray() {
	if tray.main == 0 {
		return
	}
	closeBalloon()
	showWindowAsync.Call(tray.main, 9) // SW_RESTORE, maximised again if it was
	setForeground.Call(tray.main)
	removeIcon()
	tray.main = 0
}

func trayMenu() {
	menu, _, _ := createMenu.Call()
	appendMenu.Call(menu, 0, menuShow, uintptr(unsafe.Pointer(windows.StringToUTF16Ptr("Show Recli"))))
	appendMenu.Call(menu, 0, menuQuit, uintptr(unsafe.Pointer(windows.StringToUTF16Ptr("Quit Recli"))))
	var at struct{ x, y int32 }
	getCursorPos.Call(uintptr(unsafe.Pointer(&at)))
	setForeground.Call(tray.window) // or the menu stays when clicked away from
	const returnCommand, rightButton = 0x0100, 0x0002
	chosen, _, _ := trackMenu.Call(menu, returnCommand|rightButton, uintptr(at.x), uintptr(at.y), 0, tray.window, 0)
	destroyMenu.Call(menu)
	switch chosen {
	case menuShow:
		showFromTray()
	case menuQuit:
		// Closing the usual way, so the question and any password still apply.
		hwnd := tray.main
		showFromTray()
		postMessage.Call(hwnd, 0x0010, 0, 0) // WM_CLOSE
	}
}

func createTrayWindow() uintptr {
	var instance windows.Handle
	if windows.GetModuleHandleEx(0, nil, &instance) != nil {
		return 0
	}
	small, _, _ := getSystemMetrics.Call(49)                                   // SM_CXSMICON
	tray.icon, _, _ = loadImage.Call(uintptr(instance), 3, 1, small, small, 0) // the application's, as Wails numbers it
	large := uintptr(48)
	tray.bigIcon, _, _ = loadImage.Call(uintptr(instance), 3, 1, large, large, 0)
	// Sent when Explorer starts again, having forgotten every icon.
	taskbarCreated, _, _ := registerMessage.Call(uintptr(unsafe.Pointer(windows.StringToUTF16Ptr("TaskbarCreated"))))

	name := windows.StringToUTF16Ptr(trayClass)
	class := windowClass{
		instance: uintptr(instance), name: name,
		procedure: windows.NewCallback(func(hwnd, message, wide, long uintptr) uintptr {
			switch message {
			case trayCallback:
				switch long {
				case 0x0202, 0x0203: // the left button, once or twice
					showFromTray()
				case 0x0205: // the right button
					trayMenu()
				}
				return 0
			case trayQuit:
				closeBalloon()
				removeIcon()
				user32.NewProc("PostQuitMessage").Call(0)
				return 0
			case taskbarCreated:
				if tray.main != 0 && !addIcon() {
					showFromTray()
				}
				return 0
			}
			result, _, _ := defWindowProc.Call(hwnd, message, wide, long)
			return result
		}),
	}
	class.size = uint32(unsafe.Sizeof(class))
	if atom, _, _ := registerClass.Call(uintptr(unsafe.Pointer(&class))); atom == 0 {
		return 0
	}
	hwnd, _, _ := createWindow.Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(name)),
		0, 0, 0, 0, 0, 0, 0, uintptr(instance), 0)
	if hwnd != 0 {
		// Explorer runs as a normal user, and an administrator's window must still hear it.
		changeMessageFilter.Call(hwnd, taskbarCreated, 1, 0)
		changeMessageFilter.Call(hwnd, trayCallback, 1, 0)
	}
	return hwnd
}
