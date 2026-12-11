package ai

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func server(t *testing.T, handle http.HandlerFunc) string {
	s := httptest.NewServer(handle)
	t.Cleanup(s.Close)
	return s.URL + "/v1"
}

func TestAnAnswerArrivesInPieces(t *testing.T) {
	address := server(t, func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer k" ||
			!strings.Contains(string(body), `"stream":true`) {
			t.Errorf("asked %s %s", r.URL.Path, body)
		}
		io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"hm\"}}]}\n\n"+
			"data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n"+
			"data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\ndata: [DONE]\n\n")
	})
	var got strings.Builder
	err := Chat(context.Background(), address+"/", "k", "m", []Message{{"user", "hi"}}, func(s string) { got.WriteString(s) })
	if err != nil || got.String() != "Hello" {
		t.Fatalf("%q, %v", got.String(), err)
	}
}

func TestProblemsAreSaidWithoutTheKey(t *testing.T) {
	address := server(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		io.WriteString(w, `{"error":{"message":"bad key sk-secret"}}`)
	})
	_, err := Models(context.Background(), address, "sk-secret")
	if err == nil || strings.Contains(err.Error(), "sk-secret") || !strings.Contains(err.Error(), "401") {
		t.Fatal(err)
	}
}

func TestACutOffAnswerIsNotTakenForAWholeOne(t *testing.T) {
	address := server(t, func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n")
	})
	if err := Chat(context.Background(), address, "", "m", nil, func(string) {}); err == nil {
		t.Fatal("no problem said")
	}
}

func TestARedirectIsNotFollowed(t *testing.T) {
	elsewhere := server(t, func(http.ResponseWriter, *http.Request) { t.Error("followed") })
	address := server(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, elsewhere, http.StatusTemporaryRedirect)
	})
	if _, err := Models(context.Background(), address, "k"); err == nil {
		t.Fatal("no problem said")
	}
}

func TestTheKeyIsNotSentInTheClear(t *testing.T) {
	if _, err := Models(context.Background(), "http://example.invalid/v1", "k"); err == nil || !strings.Contains(err.Error(), "https") {
		t.Fatal(err)
	}
	for _, bad := range []string{"", "example.com", "file:///c:/x", "https://user:pw@example.com"} {
		if _, err := Server(bad); err == nil {
			t.Errorf("%q passed", bad)
		}
	}
}

func TestSealedTextComesBack(t *testing.T) {
	sealed, err := Seal("sk-test")
	if err != nil || strings.Contains(sealed, "sk-test") {
		t.Fatal(sealed, err)
	}
	if text, err := Open(sealed); err != nil || text != "sk-test" {
		t.Fatal(text, err)
	}
	if _, err := Open("AAAA"); err == nil {
		t.Fatal("opened nonsense")
	}
}
