package settings

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func file(t *testing.T, content string) string {
	path := filepath.Join(t.TempDir(), "settings.json")
	if content != "" {
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return path
}

func TestMissingFileIsCreatedWithDefaults(t *testing.T) {
	path := file(t, "")
	for range 2 { // first creates it, second reads it back
		got, err := Load(path)
		if err != nil || !reflect.DeepEqual(got, Default()) {
			t.Fatalf("got %+v, %v", got, err)
		}
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal(err)
	}
}

func TestPartialFileKeepsOtherDefaults(t *testing.T) {
	got, err := Load(file(t, "\ufeff"+`{"colour":"#ff00aa","effect":false,"keys":{"zoom":"F11"}}`))
	if err != nil {
		t.Fatal(err)
	}
	if got.Colour != "#ff00aa" || got.Effect || got.Keys["zoom"] != "F11" {
		t.Errorf("own values lost: %+v", got)
	}
	if got.Shell != "powershell" || got.FontSize != 20 || got.Keys["rename"] != "F2" ||
		!got.ConfirmClose || !got.CopyOnSelect || got.LabelPosition != "center" {
		t.Errorf("defaults lost: %+v", got)
	}
}

func TestBadValuesFallBackAndAreReported(t *testing.T) {
	got, err := Load(file(t, `{"shell":"bash","colour":"pink","fontSize":500,"labelPosition":"top"}`))
	if err == nil || !reflect.DeepEqual(got, Default()) {
		t.Fatalf("got %+v, %v", got, err)
	}
}

func TestSetKeepsTheRestOfTheFile(t *testing.T) {
	path := file(t, `{"fontSize":24,"mine":"kept"}`)
	if err := Set(path, "colour", "amber"); err != nil {
		t.Fatal(err)
	}
	got, err := Load(path)
	if err != nil || got.Colour != "amber" || got.FontSize != 24 {
		t.Errorf("got %+v, %v", got, err)
	}
	if data, _ := os.ReadFile(path); !strings.Contains(string(data), `"mine": "kept"`) {
		t.Errorf("unknown field dropped: %s", data)
	}
}

func TestBrokenFileIsNeverOverwritten(t *testing.T) {
	const broken = `{"colour": "amber",`
	path := file(t, broken)
	if got, err := Load(path); err == nil || !reflect.DeepEqual(got, Default()) {
		t.Errorf("got %+v, %v", got, err)
	}
	if err := Set(path, "colour", "white"); err == nil {
		t.Error("expected Set to refuse")
	}
	if data, _ := os.ReadFile(path); string(data) != broken {
		t.Errorf("file changed: %s", data)
	}
}

func TestSaveReplacesValuesAndKeepsUnknownFields(t *testing.T) {
	for _, before := range []string{`{"mine":"kept","colour":"amber"}`, `{broken`, `null`} {
		path := file(t, before)
		next := Default()
		next.Colour = "#123456"
		next.Keys["zoom"] = ""
		if err := Save(path, next); err != nil {
			t.Fatal(err)
		}
		got, err := Load(path)
		if err != nil || !reflect.DeepEqual(got, next) {
			t.Errorf("after %s got %+v, %v", before, got, err)
		}
		if data, _ := os.ReadFile(path); strings.Contains(before, "mine") && !strings.Contains(string(data), `"mine": "kept"`) {
			t.Errorf("unknown field dropped: %s", data)
		}
	}
}

func TestChoicesOutsideTheListFallBack(t *testing.T) {
	got, err := Load(file(t, `{"scheme":"pink","scrollback":5,"lineHeight":9,"bell":"gong","padding":-1}`))
	if err == nil || !reflect.DeepEqual(got, Default()) {
		t.Fatalf("got %+v, %v", got, err)
	}
}

func TestNotAskingBeforeClosingStillClosesEndedShells(t *testing.T) {
	got, err := Load(file(t, `{"confirmClose":false}`))
	if err != nil || got.CloseOnExit != "close" {
		t.Errorf("got %q, %v", got.CloseOnExit, err)
	}
}
