// Package banner is what a new terminal prints before its first prompt.
package banner

import (
	"net"
	"os/user"
	"time"
	"unicode/utf8"
)

// Lines gives the banner: the user's own if there is one, else the lettering,
// then Recli's version, the time, user and address. A pane too small for it gets
// the version alone. width is the columns the full banner needs, or 0 if it was
// left out.
func Lines(version, own, shell string, random, admin bool, cols, rows int) (lines []string, width int) {
	name := "unknown"
	if current, err := user.Current(); err == nil {
		name = current.Username
	}
	if admin {
		name += " (administrator)"
	}
	if lines = custom(own, version, shell, name); lines != nil {
		lines = append(lines, "")
	} else {
		lines = append(Art(random), "",
			" Version : "+version,
			" Time    : "+time.Now().Format("2006-01-02 15:04:05 -07:00"),
			" User    : "+name,
			" IP      : "+localAddress(),
			"")
	}
	for _, line := range lines {
		width = max(width, utf8.RuneCountInString(line))
	}
	// One more row is needed for the prompt.
	if width > cols || len(lines) >= rows {
		return []string{" Version : " + version, ""}, 0
	}
	return lines, width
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
