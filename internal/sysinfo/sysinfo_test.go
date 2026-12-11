package sysinfo

import (
	"testing"
	"time"
)

func TestReadingTheComputer(t *testing.T) {
	var s Sampler
	first := s.Read(true)
	if first.CPU != -1 || first.GPU != -1 {
		t.Errorf("there is nothing to measure from yet: %+v", first)
	}
	if first.MemoryTotal == 0 || first.MemoryFree == 0 || first.MemoryFree > first.MemoryTotal || first.Uptime == 0 {
		t.Errorf("memory or uptime: %+v", first)
	}
	time.Sleep(time.Second)
	next := s.Read(true)
	if next.CPU < 0 || next.CPU > 100 {
		t.Errorf("CPU %v", next.CPU)
	}
	// A machine without a graphics card, as a build server is, has no reading.
	if next.GPU < -1 || next.GPU > 100 {
		t.Errorf("GPU %v", next.GPU)
	}
	t.Logf("CPU %.1f%%, GPU %.1f%%, %d MB free", next.CPU, next.GPU, next.MemoryFree>>20)
}

func TestTheBusiestEngine(t *testing.T) {
	engines := map[string]float64{}
	for name, used := range map[string]float64{
		"pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D":   30,
		"pid_2_luid_0x0_0x1_phys_0_eng_0_engtype_3D":   25,
		"pid_2_luid_0x0_0x1_phys_0_eng_1_engtype_Copy": 40,
	} {
		engines[engine(name)] += used
	}
	if got := busiest(engines); got != 55 {
		t.Errorf("got %v", got)
	}
}
