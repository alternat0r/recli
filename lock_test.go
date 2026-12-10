package main

import (
	"os"
	"strings"
	"testing"

	"recli/internal/settings"
)

func TestClosePassword(t *testing.T) {
	t.Setenv("AppData", t.TempDir())
	a := NewApp()
	if a.HasClosePassword() {
		t.Fatal("a new install has a password")
	}
	if a.SetClosePassword("", "abc") == nil {
		t.Fatal("a password that is too short was accepted")
	}
	if err := a.SetClosePassword("", "open sesame"); err != nil {
		t.Fatal(err)
	}

	path, _ := settings.Path()
	data, _ := os.ReadFile(path)
	if strings.Contains(string(data), "sesame") {
		t.Fatal("the password is in the file as typed")
	}
	// Saving the settings screen must not drop it.
	if err := a.SaveSettings(settings.Default()); err != nil {
		t.Fatal(err)
	}
	stored := storedPassword()
	if !passwordMatches(stored, "open sesame") || passwordMatches(stored, "wrong") {
		t.Fatal("the password is not checked correctly")
	}

	if a.SetClosePassword("wrong", "") == nil {
		t.Fatal("removed without the current password")
	}
	if err := a.SetClosePassword("open sesame", ""); err != nil {
		t.Fatal(err)
	}
	if a.HasClosePassword() {
		t.Fatal("still set after removing")
	}
}
