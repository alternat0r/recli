// Package sysinfo reads how busy the computer is, for the status bar.
package sysinfo

import (
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Stats is one reading. A percentage that cannot be had is -1.
type Stats struct {
	CPU         float64 `json:"cpu"`
	GPU         float64 `json:"gpu"`
	MemoryFree  uint64  `json:"memoryFree"` // bytes
	MemoryTotal uint64  `json:"memoryTotal"`
	Uptime      uint64  `json:"uptime"` // seconds since Windows started
}

var (
	kernel32       = windows.NewLazySystemDLL("kernel32.dll")
	getSystemTimes = kernel32.NewProc("GetSystemTimes")
	memoryStatus   = kernel32.NewProc("GlobalMemoryStatusEx")
	tickCount      = kernel32.NewProc("GetTickCount64")

	pdh           = windows.NewLazySystemDLL("pdh.dll")
	openQuery     = pdh.NewProc("PdhOpenQueryW")
	addCounter    = pdh.NewProc("PdhAddEnglishCounterW")
	collectQuery  = pdh.NewProc("PdhCollectQueryData")
	formattedList = pdh.NewProc("PdhGetFormattedCounterArrayW")
)

// Sampler keeps what is needed between readings: the processor's and the
// graphics card's use are measured over the time since the one before.
type Sampler struct {
	mu                  sync.Mutex
	idle, kernel, user  uint64
	query, counter      uintptr
	noGPU, gpuCollected bool
}

// Read takes a reading. The graphics card costs more to ask, so only when
// wanted. CPU and GPU are -1 the first time.
func (s *Sampler) Read(gpu bool) Stats {
	s.mu.Lock()
	defer s.mu.Unlock()
	stats := Stats{CPU: s.cpu(), GPU: -1}
	if gpu {
		stats.GPU = s.gpu()
	} else {
		s.gpuCollected = false
	}
	stats.MemoryFree, stats.MemoryTotal = memory()
	milliseconds, _, _ := tickCount.Call()
	stats.Uptime = uint64(milliseconds) / 1000
	return stats
}

func memory() (free, total uint64) {
	var status struct {
		length, load                               uint32
		total, free, pageTotal, pageFree           uint64
		virtualTotal, virtualFree, extendedVirtual uint64
	}
	status.length = uint32(unsafe.Sizeof(status))
	if ok, _, _ := memoryStatus.Call(uintptr(unsafe.Pointer(&status))); ok == 0 {
		return 0, 0
	}
	return status.free, status.total
}

func (s *Sampler) cpu() float64 {
	var idle, kernel, user uint64 // each a FILETIME
	if ok, _, _ := getSystemTimes.Call(uintptr(unsafe.Pointer(&idle)), uintptr(unsafe.Pointer(&kernel)), uintptr(unsafe.Pointer(&user))); ok == 0 {
		return -1
	}
	first := s.kernel == 0
	// Kernel time includes the idle time.
	all := (kernel - s.kernel) + (user - s.user)
	resting := idle - s.idle
	s.idle, s.kernel, s.user = idle, kernel, user
	if first || all == 0 || resting > all {
		return -1
	}
	return 100 * float64(all-resting) / float64(all)
}

type counterItem struct {
	name   *uint16
	status uint32
	_      uint32
	value  float64
}

// gpu gives what Task Manager does: the busiest of the card's engines, each
// the sum of what every program is asking of it.
func (s *Sampler) gpu() float64 {
	if s.noGPU {
		return -1
	}
	if s.query == 0 {
		path, _ := windows.UTF16PtrFromString(`\GPU Engine(*)\Utilization Percentage`)
		if r, _, _ := openQuery.Call(0, 0, uintptr(unsafe.Pointer(&s.query))); r != 0 {
			s.noGPU = true
			return -1
		}
		if r, _, _ := addCounter.Call(s.query, uintptr(unsafe.Pointer(path)), 0, uintptr(unsafe.Pointer(&s.counter))); r != 0 {
			s.noGPU = true // Windows before 10, or no such counter
			return -1
		}
	}
	if r, _, _ := collectQuery.Call(s.query); r != 0 {
		return -1
	}
	if !s.gpuCollected {
		s.gpuCollected = true
		return -1
	}
	const asDouble, moreData = 0x200, 0x800007D2
	var size, count uint32
	r, _, _ := formattedList.Call(s.counter, asDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), 0)
	if uint32(r) != moreData || size == 0 {
		return -1
	}
	// Made of uint64 so that it is aligned for the items at its start.
	buffer := make([]uint64, (size+7)/8)
	r, _, _ = formattedList.Call(s.counter, asDouble, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), uintptr(unsafe.Pointer(&buffer[0])))
	if r != 0 || count == 0 {
		return -1
	}
	engines := map[string]float64{}
	for _, item := range unsafe.Slice((*counterItem)(unsafe.Pointer(&buffer[0])), count) {
		if item.status > 1 { // not valid, and not new
			continue
		}
		engines[engine(windows.UTF16PtrToString(item.name))] += item.value
	}
	return busiest(engines)
}

// engine drops the program from a counter's name, "pid_4_luid_..._engtype_3D".
func engine(name string) string {
	if at := strings.Index(name, "_luid_"); at >= 0 {
		return name[at:]
	}
	return name
}

func busiest(engines map[string]float64) float64 {
	most := 0.0
	for _, used := range engines {
		most = max(most, used)
	}
	return min(most, 100)
}
