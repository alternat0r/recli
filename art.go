package main

// The banner's lettering. All of it is plain ASCII without " or %, which Command
// Prompt could not be handed, and narrow enough for a pane at half width.

import (
	"math/rand/v2"
	"strings"
	"sync"
)

// bannerStyles are the ways of writing RECLI. The first is the usual one.
var bannerStyles = []string{
	// Standard
	` ____  _____ ____ _     ___
|  _ \| ____/ ___| |   |_ _|
| |_) |  _|| |   | |    | |
|  _ <| |__| |___| |___ | |
|_| \_\_____\____|_____|___|`,
	// Slant
	`    ____  ________________    ____
   / __ \/ ____/ ____/ /    /  _/
  / /_/ / __/ / /   / /     / /
 / _, _/ /___/ /___/ /____ / /
/_/ |_/_____/\____/_____//___/`,
	// Small
	` ___ ___ ___ _    ___
| _ \ __/ __| |  |_ _|
|   / _| (__| |__ | |
|_|_\___\___|____|___|`,
	// Hash
	`######  #######  #####  #       ###
#     # #       #     # #        #
#     # #       #       #        #
######  #####   #       #        #
#   #   #       #       #        #
#    #  #       #     # #        #
#     # #######  #####  ####### ###`,
	// At signs
	` @@@@@    @@@@@@   @@@@@   @@       @@@@
 @@  @@   @@      @@       @@        @@
 @@@@@    @@@@    @@       @@        @@
 @@ @@    @@      @@       @@        @@
 @@  @@   @@@@@@   @@@@@   @@@@@@   @@@@`,
	// Rails
	` ======    =======   ======  ==       ====
 ==   ==   ==       ==       ==        ==
 ======    =====    ==       ==        ==
 ==  ==    ==       ==       ==        ==
 ==   ==   =======   ======  =======  ====`,
	// Block
	` [][][]    [][][][]    [][][]  []        [][][]
 []    []  []        []        []          []
 [][][]    [][][]    []        []          []
 []  []    []        []        []          []
 []    []  [][][][]    [][][]  [][][][]  [][][]`,
}

var lastStyle struct {
	sync.Mutex
	index int
}

// bannerArt gives the lettering and the line under it. A random one is never
// the one that was given last.
func bannerArt(random bool) []string {
	index := 0
	if random {
		lastStyle.Lock()
		index = rand.IntN(len(bannerStyles) - 1)
		if index >= lastStyle.index {
			index++
		}
		lastStyle.index = index
		lastStyle.Unlock()
	}
	return append(strings.Split(bannerStyles[index], "\n"), " Reincarnate Command Line Interface")
}
