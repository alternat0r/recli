package app

import (
	"path/filepath"
	"sync"
	"time"

	"recli/internal/settings"
	"recli/internal/stats"
)

const (
	countEvery = 15 * time.Second
	stillThere = time.Minute // typing within this counts as time in use
)

// counter holds what has been counted and not yet saved.
type counter struct {
	mu      sync.Mutex
	path    string // "" until counting has started, and nothing is saved
	unsaved stats.Totals
	run     time.Duration // how long this run has lasted
	counted time.Time     // when time was last added
	typed   time.Time     // when something was last typed
	panes   map[int]bool  // panes already counted
}

func (c *counter) start() {
	path, err := settings.Path()
	if err != nil {
		return
	}
	c.mu.Lock()
	c.path = filepath.Join(filepath.Dir(path), "stats.json")
	c.counted = time.Now()
	c.unsaved.Launches++
	c.mu.Unlock()
	c.save()
	go func() {
		for range time.Tick(countEvery) {
			c.save()
		}
	}()
}

// save adds the time since the last one, and writes what is waiting.
func (c *counter) save() {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.path == "" {
		return
	}
	now := time.Now()
	// A long gap is a computer that slept, which is not time spent.
	passed := min(now.Sub(c.counted), 2*countEvery)
	c.counted = now
	c.run += passed
	// Whole seconds are saved; the rest of one is kept for next time.
	whole := int64(c.run.Seconds()) - int64((c.run - passed).Seconds())
	c.unsaved.Open += whole
	if now.Sub(c.typed) < stillThere {
		c.unsaved.Active += whole
	}
	c.unsaved.Longest = int64(c.run.Seconds())
	if err := stats.Save(c.path, c.unsaved); err != nil {
		println("statistics:", err.Error())
		return // try again with the next one
	}
	c.unsaved = stats.Totals{}
}

func (c *counter) count(more stats.Totals) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.unsaved.Add(more)
	if more.Typed > 0 {
		c.typed = time.Now()
	}
}

// opened counts a terminal once, however often its shell is started.
func (c *counter) opened(pane int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.panes == nil {
		c.panes = map[int]bool{}
	}
	if !c.panes[pane] {
		c.panes[pane] = true
		c.unsaved.Terminals++
	}
}

// Statistics gives the totals up to now.
func (a *App) Statistics() stats.Totals {
	a.counter.save()
	a.counter.mu.Lock()
	defer a.counter.mu.Unlock()
	if a.counter.path == "" {
		return stats.Totals{}
	}
	return stats.Load(a.counter.path)
}

// CountTyped notes characters typed; only how many.
func (a *App) CountTyped(n int) {
	if n > 0 {
		a.counter.count(stats.Totals{Typed: int64(n)})
	}
}
