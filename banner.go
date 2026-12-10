package main

import (
	"net"
	"os/user"
	"strings"
	"time"
)

const bannerArt = ` ____  _____ ____ _     ___
|  _ \| ____/ ___| |   |_ _|
| |_) |  _|| |   | |    | |
|  _ <| |__| |___| |___ | |
|_| \_\_____\____|_____|___|
 Reincarnate Command Line Interface`

// bannerLines is what a new terminal prints before its first prompt.
func bannerLines() []string {
	name := "unknown"
	if current, err := user.Current(); err == nil {
		name = current.Username
	}
	if isAdmin() {
		name += " (administrator)"
	}
	return append(strings.Split(bannerArt, "\n"), "",
		" Time : "+time.Now().Format("2006-01-02 15:04:05 -07:00"),
		" User : "+name,
		" IP   : "+localAddress(),
		"")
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

// cmdEscape protects text that Command Prompt will read again after putting it
// in place of a variable.
var cmdEscape = strings.NewReplacer("^", "^^", "&", "^&", "|", "^|", "<", "^<", ">", "^>",
	"(", "^(", ")", "^)", `"`, "", "%", "", "\r", "", "\n", " ")
