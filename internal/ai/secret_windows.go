package ai

import (
	"encoding/base64"
	"errors"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Seal encrypts text so that only this Windows account on this PC can open it.
func Seal(text string) (string, error) {
	return protect([]byte(text), func(in, out *windows.DataBlob) error {
		return windows.CryptProtectData(in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, out)
	}, base64.StdEncoding.EncodeToString)
}

// Open reads what Seal made.
func Open(sealed string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(sealed)
	if err != nil {
		return "", errors.New("the saved key is damaged")
	}
	return protect(data, func(in, out *windows.DataBlob) error {
		return windows.CryptUnprotectData(in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, out)
	}, func(b []byte) string { return string(b) })
}

func protect(data []byte, with func(in, out *windows.DataBlob) error, give func([]byte) string) (string, error) {
	if len(data) == 0 {
		return "", errors.New("there is nothing to keep")
	}
	in := windows.DataBlob{Size: uint32(len(data)), Data: &data[0]}
	var out windows.DataBlob
	if err := with(&in, &out); err != nil {
		return "", err
	}
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	return give(unsafe.Slice(out.Data, out.Size)), nil
}
