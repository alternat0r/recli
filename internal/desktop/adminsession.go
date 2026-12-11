package desktop

// An administrator window keeps its session apart from the usual one. The usual
// file can be written by any program the user runs, and it says which folders
// administrator shells would open in, so this one is kept in the registry where
// only administrators can read or write it.

import (
	"errors"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// SessionStore keeps one saved session for each user.
type SessionStore struct {
	Root       registry.Key
	Path       string
	AdminsOnly bool // Root is then registry.LOCAL_MACHINE
}

// AdminSessions is where administrator windows keep theirs.
var AdminSessions = SessionStore{registry.LOCAL_MACHINE, `SOFTWARE\Recli\Sessions`, true}

// AdminLayouts is where they keep the layouts saved under a name.
var AdminLayouts = SessionStore{registry.LOCAL_MACHINE, `SOFTWARE\Recli\Layouts`, true}

// AdminAI is where the permission for them to use the AI is kept.
var AdminAI = SessionStore{registry.LOCAL_MACHINE, `SOFTWARE\Recli\AI`, true}

// currentUser names the value, so that one user is not offered another's.
func currentUser() (string, error) {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return "", err
	}
	return user.User.Sid.String(), nil
}

// restrict leaves the key to administrators and Windows itself.
func (s SessionStore) restrict() error {
	descriptor, err := windows.SecurityDescriptorFromString("D:P(A;;KA;;;BA)(A;;KA;;;SY)")
	if err != nil {
		return err
	}
	acl, _, err := descriptor.DACL()
	if err != nil {
		return err
	}
	return windows.SetNamedSecurityInfo(`MACHINE\`+s.Path, windows.SE_REGISTRY_KEY,
		windows.DACL_SECURITY_INFORMATION|windows.PROTECTED_DACL_SECURITY_INFORMATION, nil, nil, acl, nil)
}

// Load returns the saved session, or "" if there is none.
func (s SessionStore) Load() string {
	user, err := currentUser()
	if err != nil {
		return ""
	}
	key, err := registry.OpenKey(s.Root, s.Path, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer key.Close()
	session, _, err := key.GetStringValue(user)
	if err != nil || len(session) > 1<<20 {
		return ""
	}
	return session
}

// Save keeps the session; "" forgets it.
func (s SessionStore) Save(session string) error {
	user, err := currentUser()
	if err != nil {
		return err
	}
	key, _, err := registry.CreateKey(s.Root, s.Path, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	if session == "" {
		if err := key.DeleteValue(user); err != nil && !errors.Is(err, registry.ErrNotExist) {
			return err
		}
		return nil
	}
	// Before anything is written into it.
	if s.AdminsOnly {
		if err := s.restrict(); err != nil {
			return err
		}
	}
	return key.SetStringValue(user, session)
}
