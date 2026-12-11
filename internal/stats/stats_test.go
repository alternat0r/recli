package stats

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func TestTotalsAddUp(t *testing.T) {
	path := filepath.Join(t.TempDir(), "stats.json")
	var all sync.WaitGroup
	for i := range 20 { // as several windows saving at once
		all.Go(func() {
			if err := Save(path, Totals{Typed: 5, Open: 10, Longest: int64(i)}); err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	got := Load(path)
	if got.Typed != 100 || got.Open != 200 || got.Longest != 19 {
		t.Errorf("%+v", got)
	}
	if since := time.Since(time.Unix(got.FirstUsed, 0)); since < -time.Minute || since > time.Minute {
		t.Errorf("first used %v ago", since)
	}
}

func TestADamagedFileStartsAgain(t *testing.T) {
	path := filepath.Join(t.TempDir(), "stats.json")
	if err := os.WriteFile(path, []byte("{nonsense"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := Save(path, Totals{Launches: 1}); err != nil {
		t.Fatal(err)
	}
	if got := Load(path); got.Launches != 1 || got.FirstUsed == 0 {
		t.Errorf("%+v", got)
	}
}
