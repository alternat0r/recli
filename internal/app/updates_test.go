package app

import (
	"os"
	"testing"
)

func TestTheBuildKnowsItsVersion(t *testing.T) {
	data, err := os.ReadFile("../../wails.json")
	if err != nil {
		t.Fatal(err)
	}
	projectFile = data
	if v := version(); v == "" || v == "0.0.0" {
		t.Errorf("version is %q", v)
	}
}
