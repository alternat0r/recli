package app

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"

	"recli/internal/ai"
	"recli/internal/desktop"
	"recli/internal/settings"
)

func TestAnAdministratorWindowTrustsOnlyWhatAnAdministratorAllowed(t *testing.T) {
	store := desktop.SessionStore{Root: registry.CURRENT_USER, Path: `Software\Recli-test-ai`}
	wasElevated, wasStore := elevated, adminAIStore
	adminAIStore = &store
	t.Cleanup(func() {
		elevated, adminAIStore = wasElevated, wasStore
		registry.DeleteKey(store.Root, store.Path)
	})
	t.Setenv("AppData", t.TempDir())
	path, err := settings.Path()
	if err != nil {
		t.Fatal(err)
	}

	asked := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = r.Header.Get("Authorization")
		io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"content\":\"yes\"}}]}\n\ndata: [DONE]\n\n")
	}))
	defer server.Close()
	a := &App{ctx: context.Background()}
	say := func() (string, error) {
		var got strings.Builder
		err := a.chat(1, []ai.Message{{Role: "user", Content: "hi"}}, func(s string) { got.WriteString(s) })
		return got.String(), err
	}

	elevated = func() bool { return false }
	if err := a.AllowAdminAI(server.URL, "m", true); err == nil {
		t.Fatal("allowed without rights")
	}
	elevated = func() bool { return true }
	if _, err := say(); err == nil || a.AdminAI().Allowed {
		t.Fatal("on before it was allowed", err)
	}
	if err := saveKey(path, server.URL, "sk-test"); err != nil {
		t.Fatal(err)
	}
	if err := a.AllowAdminAI(server.URL, "m", false); err != nil {
		t.Fatal(err)
	}
	// What an ordinary program writes into the settings file changes nothing.
	settings.Set(path, "aiURL", "https://elsewhere.invalid/v1")
	saveKey(path, "https://elsewhere.invalid/v1", "other")
	if got, err := say(); err != nil || got != "yes" || asked != "Bearer sk-test" {
		t.Fatal(got, asked, err)
	}
	if err := a.ForbidAdminAI(); err != nil || a.AdminAI().Allowed {
		t.Fatal("still allowed", err)
	}
}

func TestTheProtectedFolderIsForAdministratorsOnly(t *testing.T) {
	if !windows.GetCurrentProcessToken().IsElevated() {
		t.Skip("needs administrator rights")
	}
	folder := protectedFolder()
	t.Cleanup(removeProtectedFolder)
	descriptor, err := windows.GetNamedSecurityInfo(folder, windows.SE_FILE_OBJECT,
		windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(folder, err)
	}
	if got := descriptor.String(); got != "O:BAD:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)" &&
		got != "O:BAD:P(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)" && got != "O:BAD:PAI(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)" {
		t.Fatal(got)
	}
}

// So that allowing the AI works in the panes already open, without a restart.
func TestAnAdministratorShellCanShowAnswersBeforeTheAIIsAllowed(t *testing.T) {
	if !windows.GetCurrentProcessToken().IsElevated() {
		t.Skip("needs administrator rights")
	}
	store := desktop.SessionStore{Root: registry.CURRENT_USER, Path: `Software\Recli-test-ai-off`}
	wasElevated, wasStore := elevated, adminAIStore
	adminAIStore, elevated = &store, func() bool { return true }
	t.Cleanup(func() { elevated, adminAIStore = wasElevated, wasStore })

	file := newAIFile()
	if file == "" || !strings.HasPrefix(file, filepath.ToSlash(protectedFolder())+"/") {
		t.Fatalf("%q is not in the protected folder", file)
	}
}
