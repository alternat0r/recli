package main

import "testing"

func TestTheBuildKnowsItsVersion(t *testing.T) {
	if v := version(); v == "" || v == "0.0.0" {
		t.Errorf("version is %q", v)
	}
}
