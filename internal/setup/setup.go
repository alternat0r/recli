package setup

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// The name Windows lists it under, which is what the earlier installer used, so
// that installing over one of its copies leaves a single entry.
const uninstallKey = `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\RecliRecli`

// Folder is where Recli is installed: Program Files, which ordinary programs
// cannot change, as Recli may be run as administrator.
func Folder() (string, error) {
	programs, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFilesX64, 0)
	if err != nil {
		return "", err
	}
	return filepath.Join(programs, "Recli"), nil
}

// Installed says whether exe is the installed copy.
func Installed(exe string) bool {
	dir, err := Folder()
	return err == nil && Same(exe, filepath.Join(dir, exeName))
}

// shortcuts are where Recli can be started from: the Start menu and desktop of
// everyone on this computer.
func shortcuts() ([]string, error) {
	var paths []string
	for _, folder := range []*windows.KNOWNFOLDERID{windows.FOLDERID_CommonPrograms, windows.FOLDERID_PublicDesktop} {
		dir, err := windows.KnownFolderPath(folder, 0)
		if err != nil {
			return nil, err
		}
		paths = append(paths, filepath.Join(dir, "Recli.lnk"))
	}
	return paths, nil
}

func shortcut(path, target string) error {
	// COM belongs to the thread it was started on, so stay on it.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := ole.CoInitializeEx(0, ole.COINIT_APARTMENTTHREADED); err != nil {
		var failed *ole.OleError
		if !errors.As(err, &failed) || failed.Code() != 1 { // 1: already done
			return err
		}
	}
	defer ole.CoUninitialize()
	object, err := oleutil.CreateObject("WScript.Shell")
	if err != nil {
		return err
	}
	defer object.Release()
	shell, err := object.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return err
	}
	defer shell.Release()
	made, err := oleutil.CallMethod(shell, "CreateShortcut", path)
	if err != nil {
		return err
	}
	link := made.ToIDispatch()
	defer link.Release()
	if _, err := oleutil.PutProperty(link, "TargetPath", target); err != nil {
		return err
	}
	_, err = oleutil.CallMethod(link, "Save")
	return err
}

// register lists Recli under the installed apps in root, so that it can be
// removed from there.
func register(root registry.Key, key, dir, version string, size int64) error {
	entry, _, err := registry.CreateKey(root, key, registry.SET_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return err
	}
	defer entry.Close()
	exe := filepath.Join(dir, exeName)
	var failed []error
	for name, value := range map[string]string{
		"DisplayName":          "Recli",
		"DisplayVersion":       version,
		"Publisher":            "Recli",
		"DisplayIcon":          exe,
		"InstallLocation":      dir,
		"UninstallString":      `"` + exe + `" --uninstall`,
		"QuietUninstallString": `"` + exe + `" --uninstall --quiet`,
	} {
		failed = append(failed, entry.SetStringValue(name, value))
	}
	failed = append(failed,
		entry.SetDWordValue("EstimatedSize", uint32(size/1024)),
		entry.SetDWordValue("NoModify", 1),
		entry.SetDWordValue("NoRepair", 1))
	return errors.Join(failed...)
}

// Install copies source to Program Files and lists it. It needs to be run as
// administrator, and replaces any version already there.
func Install(source, version string, licence []byte) error {
	dir, err := Folder()
	if err != nil {
		return err
	}
	if err := writeFiles(dir, source, licence); err != nil {
		return err
	}
	target := filepath.Join(dir, exeName)
	// A copy that was still running goes when the computer next starts.
	left, _ := filepath.Glob(target + "*.old")
	for _, path := range left {
		if name, err := windows.UTF16PtrFromString(path); err == nil {
			windows.MoveFileEx(name, nil, windows.MOVEFILE_DELAY_UNTIL_REBOOT)
		}
	}
	paths, err := shortcuts()
	if err != nil {
		return err
	}
	for _, path := range paths {
		if err := shortcut(path, target); err != nil {
			return fmt.Errorf("the shortcut %s was not made: %w", path, err)
		}
	}
	info, err := os.Stat(target)
	if err != nil {
		return err
	}
	return register(registry.LOCAL_MACHINE, uninstallKey, dir, version, info.Size())
}

// mine are the entries Recli makes for the one using it, when asked to.
var mine = []string{
	`Software\Classes\Directory\shell\Recli\command`,
	`Software\Classes\Directory\shell\Recli`,
	`Software\Classes\Directory\Background\shell\Recli\command`,
	`Software\Classes\Directory\Background\shell\Recli`,
	`Software\Classes\Drive\shell\Recli\command`,
	`Software\Classes\Drive\shell\Recli`,
	`Software\Microsoft\Windows\CurrentVersion\App Paths\recli.exe`,
}

// Uninstall takes Recli off the computer. Settings and history stay. It needs to
// be run as administrator. The returned function deletes the program if it is
// the one running; call it just before ending.
func Uninstall(running string) (finish func() error, err error) {
	dir, err := Folder()
	if err != nil {
		return nil, err
	}
	paths, err := shortcuts()
	if err != nil {
		return nil, err
	}
	for _, path := range paths {
		os.Remove(path)
	}
	for _, key := range []string{uninstallKey, `SOFTWARE\Recli\Sessions`, `SOFTWARE\Recli\Layouts`, `SOFTWARE\Recli\AI`, `SOFTWARE\Recli`} {
		registry.DeleteKey(registry.LOCAL_MACHINE, key) // not all need be there
	}
	for _, key := range mine {
		registry.DeleteKey(registry.CURRENT_USER, key)
	}
	for _, key := range []string{`Software\Microsoft\Windows\CurrentVersion\Run`,
		`Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`} {
		if run, err := registry.OpenKey(registry.CURRENT_USER, key, registry.SET_VALUE); err == nil {
			run.DeleteValue("Recli")
			run.Close()
		}
	}
	// The web view's cache, not the settings.
	if data, err := os.UserConfigDir(); err == nil {
		os.RemoveAll(filepath.Join(data, exeName))
	}
	// Copies of the console component unpacked for runs that were not installed.
	if local, err := os.UserCacheDir(); err == nil {
		left, _ := filepath.Glob(filepath.Join(local, "Recli", "conpty-*"))
		for _, path := range left {
			os.RemoveAll(path)
		}
	}
	if !removeFiles(dir, running) {
		return func() error { return nil }, nil
	}
	return func() error { return deleteAfterExit(dir) }, nil
}

// deleteAfterExit has Command Prompt remove the program once this process has
// gone, as a running program cannot delete itself.
func deleteAfterExit(dir string) error {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return err
	}
	exe := filepath.Join(dir, exeName)
	command := exec.Command(filepath.Join(system, "cmd.exe"))
	command.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: windows.CREATE_NO_WINDOW,
		CmdLine: `cmd.exe /d /s /c "` + filepath.Join(system, "ping.exe") + ` -n 4 127.0.0.1 >nul & del /f /q "` +
			exe + `" & rmdir "` + dir + `""`,
	}
	command.Dir = system // not the folder being removed
	return command.Start()
}

// Running says whether the program at path is running, other than as one of the
// processes given.
func Running(path string, but ...uint32) bool {
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(snapshot)
	var entry windows.ProcessEntry32
	entry.Size = uint32(unsafe.Sizeof(entry))
	for err = windows.Process32First(snapshot, &entry); err == nil; err = windows.Process32Next(snapshot, &entry) {
		skip := entry.ProcessID == uint32(os.Getpid())
		for _, id := range but {
			skip = skip || entry.ProcessID == id
		}
		if skip || !strings.EqualFold(windows.UTF16ToString(entry.ExeFile[:]), filepath.Base(path)) {
			continue
		}
		process, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, entry.ProcessID)
		if err != nil {
			continue
		}
		name := make([]uint16, windows.MAX_LONG_PATH)
		size := uint32(len(name))
		err = windows.QueryFullProcessImageName(process, 0, &name[0], &size)
		windows.CloseHandle(process)
		if err == nil && Same(windows.UTF16ToString(name[:size]), path) {
			return true
		}
	}
	return false
}

// Wait waits for a process to end, if it has not already.
func Wait(id uint32, milliseconds uint32) {
	process, err := windows.OpenProcess(windows.SYNCHRONIZE, false, id)
	if err != nil {
		return
	}
	defer windows.CloseHandle(process)
	windows.WaitForSingleObject(process, milliseconds)
}

var shellExecuteEx = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")

// Elevate runs exe as administrator with args, waits for it and gives its exit
// code. The error is windows.ERROR_CANCELLED if the user says no.
func Elevate(exe string, args ...string) (int, error) {
	type info struct {
		size                       uint32
		mask                       uint32
		window                     uintptr
		verb, file, params, folder *uint16
		show                       int32
		instance                   uintptr
		idList                     uintptr
		class                      *uint16
		classKey                   uintptr
		hotKey                     uint32
		icon                       uintptr
		process                    windows.Handle
	}
	quoted := make([]string, len(args))
	for i, arg := range args {
		quoted[i] = syscall.EscapeArg(arg)
	}
	verb, _ := windows.UTF16PtrFromString("runas")
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return 1, err
	}
	params, err := windows.UTF16PtrFromString(strings.Join(quoted, " "))
	if err != nil {
		return 1, err
	}
	const keepProcess = 0x40
	run := info{mask: keepProcess, verb: verb, file: file, params: params, show: windows.SW_SHOWNORMAL}
	run.size = uint32(unsafe.Sizeof(run))
	if ok, _, failed := shellExecuteEx.Call(uintptr(unsafe.Pointer(&run))); ok == 0 {
		return 1, failed
	}
	defer windows.CloseHandle(run.process)
	if _, err := windows.WaitForSingleObject(run.process, windows.INFINITE); err != nil {
		return 1, err
	}
	var code uint32
	if err := windows.GetExitCodeProcess(run.process, &code); err != nil {
		return 1, err
	}
	return int(code), nil
}

// StartAsUser starts a program as the one signed in, not as administrator, by
// having Explorer do it.
func StartAsUser(exe string) error {
	windir, err := windows.GetSystemWindowsDirectory()
	if err != nil {
		return err
	}
	return exec.Command(filepath.Join(windir, "explorer.exe"), exe).Start()
}
