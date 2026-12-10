package desktop

// Pictures to put behind the panes: the desktop's own, or a file of the user's.

import (
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/sys/windows/registry"
)

const pictureLimit = 30 << 20

// DesktopPicture is the file behind the Windows desktop.
func DesktopPicture() (string, error) {
	key, err := registry.OpenKey(registry.CURRENT_USER, `Control Panel\Desktop`, registry.QUERY_VALUE)
	if err != nil {
		return "", err
	}
	defer key.Close()
	chosen, _, err := key.GetStringValue("WallPaper")
	if err != nil || chosen == "" {
		return "", errors.New("the Windows desktop has a plain colour, not a picture")
	}
	// Windows keeps its own copy of the picture on show, which is still there if
	// the original has been moved.
	if appData, err := os.UserConfigDir(); err == nil {
		copied := filepath.Join(appData, `Microsoft\Windows\Themes\TranscodedWallpaper`)
		if _, err := os.Stat(copied); err == nil {
			return copied, nil
		}
	}
	return chosen, nil
}

// Picture reads an image file and gives it as a "data:" address for the page.
// Anything that is not an image is refused.
func Picture(path string) (string, error) {
	// A path to another computer would send this user's sign-in to it, perhaps
	// an administrator's, on the say of the settings file.
	if !filepath.IsAbs(path) || strings.HasPrefix(filepath.ToSlash(path), "//") {
		return "", errors.New("choose a picture on this computer")
	}
	file, err := os.Open(path)
	if err != nil {
		return "", fmt.Errorf("the wallpaper could not be opened: %w", err)
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, pictureLimit+1))
	if err != nil {
		return "", err
	}
	if len(data) > pictureLimit {
		return "", errors.New("the wallpaper is larger than 30 MB")
	}
	kind := http.DetectContentType(data)
	if !slices.Contains([]string{"image/jpeg", "image/png", "image/gif", "image/bmp", "image/webp"}, kind) {
		return "", errors.New("the wallpaper is not a JPEG, PNG, GIF, BMP or WebP picture")
	}
	return "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}
