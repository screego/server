package admin

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// A backup contains everything: locations, rooms (with their codes and screen links), screens,
// administrators, branding with logo and the integrations. Restoring it on a new server with the
// same domain keeps every screen and kiosk working, because their links stay the same.
type backupFile struct {
	Format  string          `json:"format"`
	Version int             `json:"version"`
	Created time.Time       `json:"created"`
	State   json.RawMessage `json:"state"`
	Devices json.RawMessage `json:"devices"`
	Logo    *backupLogo     `json:"logo,omitempty"`
}

type backupLogo struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}

const (
	backupFormat  = "roomcast-backup"
	maxBackupSize = 25 << 20
)

var (
	ErrInvalidBackup = errors.New("this is not a valid RoomCast backup")
	logoName         = regexp.MustCompile(`^logo\.(png|jpg|gif|webp|svg)$`)
)

// Backup returns a complete backup of the data directory as JSON.
func (s *Store) Backup() ([]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.backupLocked()
}

func (s *Store) backupLocked() ([]byte, error) {
	st := s.state
	st.Logo = st.Branding.Logo
	stateJSON, err := json.Marshal(st)
	if err != nil {
		return nil, err
	}
	devices := make([]*Device, 0, len(s.devices))
	for _, d := range s.devices {
		devices = append(devices, d)
	}
	devicesJSON, err := json.Marshal(devices)
	if err != nil {
		return nil, err
	}
	b := backupFile{Format: backupFormat, Version: 1, Created: time.Now(), State: stateJSON, Devices: devicesJSON}
	if name := st.Branding.Logo; name != "" {
		if data, err := os.ReadFile(filepath.Join(s.dir, name)); err == nil {
			b.Logo = &backupLogo{Name: name, Data: data}
		}
	}
	return json.MarshalIndent(b, "", " ")
}

// Restore replaces all data with a backup.
func (s *Store) Restore(data []byte) error {
	var b backupFile
	if err := json.Unmarshal(data, &b); err != nil || b.Format != backupFormat || b.Version != 1 || len(b.State) == 0 {
		return ErrInvalidBackup
	}
	var st state
	if err := json.Unmarshal(b.State, &st); err != nil {
		return ErrInvalidBackup
	}
	var devices []*Device
	if len(b.Devices) > 0 && string(b.Devices) != "null" {
		if err := json.Unmarshal(b.Devices, &devices); err != nil {
			return ErrInvalidBackup
		}
	}
	if b.Logo != nil && (!logoName.MatchString(b.Logo.Name) || len(b.Logo.Data) > maxLogoSize) {
		return ErrInvalidBackup
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if b.Logo != nil {
		if err := os.WriteFile(filepath.Join(s.dir, b.Logo.Name), b.Logo.Data, 0o640); err != nil {
			return err
		}
	} else {
		st.Logo, st.Branding.Logo, st.Branding.LogoVersion = "", "", 0
	}
	stateJSON, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return err
	}
	if err := writeAtomic(filepath.Join(s.dir, stateFile), stateJSON); err != nil {
		return err
	}
	if devices == nil {
		devices = []*Device{}
	}
	devicesJSON, err := json.MarshalIndent(devices, "", "  ")
	if err != nil {
		return err
	}
	if err := writeAtomic(filepath.Join(s.dir, devicesFile), devicesJSON); err != nil {
		return err
	}
	// Load it like at startup, so the same checks and migrations apply.
	return s.load()
}

func writeAtomic(path string, content []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, content, 0o640); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
