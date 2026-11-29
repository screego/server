package admin

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Device is a screen that shows RoomCast: a room display or an overview screen, in a browser
// or on a kiosk device. Screens report themselves with a heartbeat; kiosk devices also run an
// agent that can restart the browser or the device.
type Device struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Room is the room it shows; empty for an overview screen.
	Room string `json:"room"`
	// Location is the location of an overview screen limited to one location.
	Location  string    `json:"location"`
	IP        string    `json:"ip"`
	Kiosk     bool      `json:"kiosk"`
	Screen    string    `json:"screen"`
	UserAgent string    `json:"userAgent"`
	Message   string    `json:"message"`
	MessageAt time.Time `json:"messageAt"`
	LastSeen  time.Time `json:"lastSeen"`
	// AgentSeen is the last contact of the kiosk agent (that can restart the device).
	AgentSeen time.Time `json:"agentSeen"`
	// KioskVersion is the version of the kiosk script the agent was installed with.
	KioskVersion string    `json:"kioskVersion"`
	FirstSeen    time.Time `json:"firstSeen"`
	// Pending are commands that the screen or agent picks up with its next heartbeat.
	Pending []string `json:"pending"`
	// named is set when the admin gave the device a name; the screen can't overwrite it.
	Named bool `json:"named"`
}

// Heartbeat is what a screen or kiosk agent reports.
type Heartbeat struct {
	Device    string `json:"device"`
	Name      string `json:"name"`
	Key       string `json:"key"`
	Room      string `json:"room"`
	Location  string `json:"location"`
	Kiosk     bool   `json:"kiosk"`
	Agent     bool   `json:"agent"`
	Screen    string `json:"screen"`
	Message   string `json:"message"`
	Version   string `json:"version"`
	UserAgent string `json:"-"`
	IP        string `json:"-"`
}

// Commands for the screen (browser) and for the kiosk agent (device).
const (
	CommandReload   = "reload"
	CommandIdentify = "identify"
	CommandRestart  = "restart" // restart the browser (agent)
	CommandReboot   = "reboot"  // reboot the device (agent)
	CommandUpdate   = "update"  // install the newest kiosk script and browser (agent)
)

var (
	ErrInvalidDevice = errors.New("invalid device")
	ErrDeniedDevice  = errors.New("invalid screen link")
	ErrTooMany       = errors.New("too many devices")

	deviceID = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
)

const maxDevices = 500

func agentCommand(c string) bool {
	return c == CommandRestart || c == CommandReboot || c == CommandUpdate
}

func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// DeviceHeartbeat registers a screen (or its kiosk agent) and returns the command it should run,
// if any. The key must be the display key of the room or the key of the overview screen.
func (s *Store) DeviceHeartbeat(hb Heartbeat, now time.Time) (string, error) {
	if !deviceID.MatchString(hb.Device) {
		return "", ErrInvalidDevice
	}
	valid := s.CheckOverviewKey(hb.Key)
	if hb.Room != "" {
		valid = s.CheckDisplayKey(hb.Room, hb.Key)
	}
	if !valid {
		return "", ErrDeniedDevice
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.devices == nil {
		s.devices = map[string]*Device{}
	}
	d, ok := s.devices[hb.Device]
	changed := false
	if !ok {
		if len(s.devices) >= maxDevices {
			return "", ErrTooMany
		}
		d = &Device{ID: hb.Device, FirstSeen: now, Pending: []string{}}
		s.devices[hb.Device] = d
		changed = true
	}
	d.IP = hb.IP
	if hb.Agent {
		d.AgentSeen = now
		d.Kiosk = true
		if v := clip(hb.Version, 20); v != "" && v != d.KioskVersion {
			d.KioskVersion = v
			changed = true
		}
		// The agent reports the result of an update.
		if msg := clip(hb.Message, 300); msg != "" && msg != d.Message {
			d.Message = msg
			d.MessageAt = now
			changed = true
		}
	} else {
		d.LastSeen = now
		d.Kiosk = d.Kiosk || hb.Kiosk
		if d.Room != hb.Room || d.Location != hb.Location {
			d.Room, d.Location = hb.Room, hb.Location
			changed = true
		}
		if name := clip(hb.Name, 60); name != "" && !d.Named && d.Name != name {
			d.Name = name
			changed = true
		}
		d.Screen = clip(hb.Screen, 40)
		d.UserAgent = clip(hb.UserAgent, 200)
		if msg := clip(hb.Message, 300); msg != "" && msg != d.Message {
			d.Message = msg
			d.MessageAt = now
			changed = true
		}
	}

	// Hand out the first command meant for this side (screen or agent).
	command := ""
	for i, c := range d.Pending {
		if agentCommand(c) == hb.Agent {
			command = c
			d.Pending = append(d.Pending[:i:i], d.Pending[i+1:]...)
			changed = true
			break
		}
	}
	if changed {
		return command, s.saveDevices()
	}
	return command, nil
}

// Devices returns all known screens, newest contact first.
func (s *Store) Devices() []Device {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]Device, 0, len(s.devices))
	for _, d := range s.devices {
		c := *d
		c.Pending = append([]string{}, d.Pending...)
		result = append(result, c)
	}
	sort.Slice(result, func(i, j int) bool {
		if result[i].Name != result[j].Name {
			return result[i].Name < result[j].Name
		}
		return result[i].ID < result[j].ID
	})
	return result
}

// RenameDevice gives a screen a name chosen by the admin.
func (s *Store) RenameDevice(id, name string) (Device, error) {
	name = clip(name, 60)
	s.mu.Lock()
	defer s.mu.Unlock()
	d, ok := s.devices[id]
	if !ok {
		return Device{}, ErrNotFound
	}
	d.Name = name
	d.Named = name != ""
	return *d, s.saveDevices()
}

// QueueCommand asks a screen or its kiosk agent to reload, identify, restart or reboot.
func (s *Store) QueueCommand(id, command string) error {
	switch command {
	case CommandReload, CommandIdentify, CommandRestart, CommandReboot, CommandUpdate:
	default:
		return ErrInvalidDevice
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	d, ok := s.devices[id]
	if !ok {
		return ErrNotFound
	}
	for _, c := range d.Pending {
		if c == command {
			return nil
		}
	}
	d.Pending = append(d.Pending, command)
	return s.saveDevices()
}

// RemoveDevice forgets a screen (it comes back when it reports again).
func (s *Store) RemoveDevice(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.devices[id]; !ok {
		return ErrNotFound
	}
	delete(s.devices, id)
	return s.saveDevices()
}

const devicesFile = "devices.json"

func (s *Store) loadDevices() error {
	content, err := os.ReadFile(filepath.Join(s.dir, devicesFile))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var list []*Device
	if err := json.Unmarshal(content, &list); err != nil {
		return fmt.Errorf("parse %s: %w", devicesFile, err)
	}
	for _, d := range list {
		if d.Pending == nil {
			d.Pending = []string{}
		}
		s.devices[d.ID] = d
	}
	return nil
}

// saveDevices writes the screens to their own file, so heartbeats don't rewrite the settings.
// Callers hold the lock.
func (s *Store) saveDevices() error {
	list := make([]*Device, 0, len(s.devices))
	for _, d := range s.devices {
		list = append(list, d)
	}
	content, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(s.dir, devicesFile+".tmp")
	if err := os.WriteFile(tmp, content, 0o640); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(s.dir, devicesFile))
}
