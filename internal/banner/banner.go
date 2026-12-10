// Package banner is what a new terminal prints before its first prompt.
package banner

import (
	"net"
	"os/user"
	"time"
	"unicode/utf8"
)

// Lines gives the banner: the lettering, then Recli's version, the time, user
// and address. In a pane too small for the lettering the name is just written.
// width is the columns the lettering needs, or 0 if there is none.
func Lines(version string, random, admin bool, cols, rows int) (lines []string, width int) {
	name := "unknown"
	if current, err := user.Current(); err == nil {
		name = current.Username
	}
	if admin {
		name += " (administrator)"
	}
	details := []string{"",
		" Version : " + version,
		" Time    : " + time.Now().Format("2006-01-02 15:04:05 -07:00"),
		" User    : " + name,
		" IP      : " + localAddress(),
		""}
	art := Art(random)
	// One more row is needed for the prompt.
	if !fits(art, cols, rows-len(details)-1) {
		return append([]string{" RECLI"}, details...), 0
	}
	for _, line := range art {
		width = max(width, utf8.RuneCountInString(line))
	}
	return append(art, details...), width
}

// fits reports whether art can be shown whole, without wrapping.
func fits(art []string, cols, rows int) bool {
	for _, line := range art {
		if utf8.RuneCountInString(line) > cols {
			return false
		}
	}
	return len(art) <= rows
}

// localAddress is this computer's address on its own network, not the one the
// internet sees. Nothing is sent: connecting a UDP socket only picks the route.
func localAddress() string {
	// An address set aside for documentation, reached by the default route.
	if conn, err := net.Dial("udp4", "192.0.2.1:9"); err == nil {
		defer conn.Close()
		if local, ok := conn.LocalAddr().(*net.UDPAddr); ok && !local.IP.IsUnspecified() {
			return local.IP.String()
		}
	}
	// No default route, as on a network without a way out.
	addresses, _ := net.InterfaceAddrs()
	for _, address := range addresses {
		if ip, ok := address.(*net.IPNet); ok && ip.IP.To4() != nil && !ip.IP.IsLoopback() && !ip.IP.IsLinkLocalUnicast() {
			return ip.IP.String()
		}
	}
	return "not connected"
}
