//go:build amd64

package window

import "testing"

func TestOnlyRecliAddressesGetAWindow(t *testing.T) {
	if got := popAddress.FindStringSubmatch("about:blank#recli-3-640x480"); got == nil || got[1] != "3" {
		t.Errorf("own address not recognised: %v", got)
	}
	for _, other := range []string{"about:blank", "https://example.com/#recli-3-640x480", "about:blank#recli-x-1x1"} {
		if popAddress.MatchString(other) {
			t.Errorf("%q was taken for ours", other)
		}
	}
}

func TestFieldReadsWhatIsThereAndSaysWhatIsNot(t *testing.T) {
	type hidden struct{ secret int }
	object := &hidden{secret: 7}
	value, err := field(object, "secret")
	if err != nil || value.Interface() != 7 {
		t.Fatalf("got %v, %v", value, err)
	}
	for _, bad := range []any{object, nil, 3} {
		if _, err := field(bad, "missing"); err == nil {
			t.Errorf("%v: no error", bad)
		}
	}
}
