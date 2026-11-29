package admin

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// MeetingRoom is a room managed by the administrator. Only these rooms can be used.
type MeetingRoom struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Code is a 6 digit code that presenters can enter on the start page.
	Code string `json:"code"`
	// Layout is the idle screen shown on the room display while nobody is presenting.
	Layout Layout `json:"layout"`
	// Message is an optional text shown on the idle screen.
	Message string `json:"message"`
	// DisplayKey is the secret in the display link; only displays with this key can watch.
	DisplayKey string `json:"displayKey"`
	// Calendar is an iCal (.ics) URL of the room calendar (Google Calendar, Microsoft 365, ...).
	Calendar string `json:"calendar"`
	// HideTitles shows "Busy" instead of the meeting titles from the calendar.
	HideTitles bool `json:"hideTitles"`
	// Location is the id of the location (vestiging) the room belongs to, or empty.
	Location string `json:"location"`
}

// PublicRoom is what everybody may see: no code, display key or calendar URL.
type PublicRoom struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Layout      Layout `json:"layout"`
	Message     string `json:"message"`
	HasCalendar bool   `json:"hasCalendar"`
	Location    string `json:"location"`
}

// Public strips the secrets of a room.
func (r MeetingRoom) Public() PublicRoom {
	return PublicRoom{ID: r.ID, Name: r.Name, Layout: r.Layout, Message: r.Message, HasCalendar: r.Calendar != "", Location: r.Location}
}

// RoomUpdate holds the editable fields of a room.
type RoomUpdate struct {
	Name       string `json:"name"`
	Layout     Layout `json:"layout"`
	Message    string `json:"message"`
	Calendar   string `json:"calendar"`
	HideTitles bool   `json:"hideTitles"`
	Location   string `json:"location"`
}

// Layout is an idle screen design for the room display.
type Layout string

const (
	LayoutWelcome   Layout = "welcome"   // logo, clock and QR code
	LayoutClock     Layout = "clock"     // large clock with logo
	LayoutQR        Layout = "qr"        // large QR code with instructions
	LayoutDashboard Layout = "dashboard" // clock, weather, agenda and news
	LayoutLogo      Layout = "logo"      // logo only
	LayoutCountdown Layout = "countdown" // countdown ring to the next meeting or the end of the current one
)

func (l Layout) valid() bool {
	switch l {
	case LayoutWelcome, LayoutClock, LayoutQR, LayoutDashboard, LayoutLogo, LayoutCountdown:
		return true
	}
	return false
}

// Branding holds the customizable look of the app.
type Branding struct {
	CompanyName     string `json:"companyName"`
	PrimaryColor    string `json:"primaryColor"`
	BackgroundColor string `json:"backgroundColor"`
	// HideRoomList hides the list of rooms on the start page, so presenters must enter a room code.
	HideRoomList bool `json:"hideRoomList"`
	// RotateCodes gives a room a new code after every session.
	RotateCodes bool `json:"rotateCodes"`
	// Language is the default language of the app ("nl" or "en").
	Language string `json:"language"`
	// Logo is the file name of the uploaded logo inside the data directory.
	Logo        string `json:"-"`
	LogoVersion int64  `json:"logoVersion"`
}

// WeatherSettings configures the weather widget (data from Open-Meteo, no API key needed).
type WeatherSettings struct {
	Enabled   bool    `json:"enabled"`
	Place     string  `json:"place"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// SharePointSettings configures the news from a SharePoint site via Microsoft Graph
// (app registration with the application permission Sites.Read.All or Sites.Selected).
type SharePointSettings struct {
	Enabled      bool   `json:"enabled"`
	TenantID     string `json:"tenantId"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret"`
	SiteURL      string `json:"siteUrl"`
	MaxItems     int    `json:"maxItems"`
}

// Integrations are the external data sources shown on the room displays.
type Integrations struct {
	Weather    WeatherSettings    `json:"weather"`
	SharePoint SharePointSettings `json:"sharepoint"`
}

type state struct {
	Rooms     []MeetingRoom `json:"rooms"`
	Locations []Location    `json:"locations"`
	// Users are the administrators besides the service account from the environment.
	Users        []AdminUser  `json:"users"`
	Branding     Branding     `json:"branding"`
	Logo         string       `json:"logo,omitempty"`
	Integrations Integrations `json:"integrations"`
	// OverviewKey protects the overview screen with all rooms (e.g. at the reception).
	OverviewKey string `json:"overviewKey"`
}

var (
	ErrNotFound     = errors.New("room not found")
	ErrInvalidName  = errors.New("name must be between 1 and 60 characters")
	ErrInvalidColor = errors.New("colors must be in the format #rrggbb")
	ErrInvalidRoom  = errors.New("invalid layout, message (max 200 characters), calendar link (http/https) or location")

	colorRegex = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	slugStrip  = regexp.MustCompile(`[^a-z0-9]+`)
	codeRegex  = regexp.MustCompile(`^[0-9]{6}$`)
)

const stateFile = "state.json"

// Store persists meeting rooms and branding as JSON inside the data directory.
type Store struct {
	mu      sync.RWMutex
	dir     string
	state   state
	devices map[string]*Device
	// codes limits guessing room codes (shared by the start page and the presenter connection).
	codes *attemptLimiter
}

// Open loads (or initializes) the store in dir.
func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, fmt.Errorf("create data dir: %w", err)
	}
	s := &Store{dir: dir, devices: map[string]*Device{}, codes: newLimiter(MaxCodeAttempts, CodeWindow)}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

// load reads the state and the screens from the data directory and migrates older data.
// Callers hold the lock or own the store exclusively.
func (s *Store) load() error {
	s.state = state{}
	s.devices = map[string]*Device{}
	if err := s.loadDevices(); err != nil {
		return err
	}
	content, err := os.ReadFile(filepath.Join(s.dir, stateFile))
	if errors.Is(err, os.ErrNotExist) {
		// A new installation.
		s.state.Branding.Language = "nl"
		if s.state.OverviewKey, err = newKey(); err != nil {
			return err
		}
		return s.save()
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(content, &s.state); err != nil {
		return fmt.Errorf("parse %s: %w", stateFile, err)
	}
	changed := false
	for i := range s.state.Rooms {
		if !s.state.Rooms[i].Layout.valid() {
			s.state.Rooms[i].Layout = LayoutWelcome
			changed = true
		}
		if !codeRegex.MatchString(s.state.Rooms[i].Code) {
			if s.state.Rooms[i].Code, err = s.newCode(); err != nil {
				return err
			}
			changed = true
		}
		if len(s.state.Rooms[i].DisplayKey) < 20 {
			if s.state.Rooms[i].DisplayKey, err = newKey(); err != nil {
				return err
			}
			changed = true
		}
	}
	if s.state.Branding.Language != "nl" && s.state.Branding.Language != "en" {
		s.state.Branding.Language = "nl"
		changed = true
	}
	if s.assignDefaultLocation() {
		changed = true
	}
	if len(s.state.OverviewKey) < 20 {
		if s.state.OverviewKey, err = newKey(); err != nil {
			return err
		}
		changed = true
	}
	s.state.Branding.Logo = s.state.Logo
	if changed {
		return s.save()
	}
	return nil
}

func (s *Store) save() error {
	s.state.Logo = s.state.Branding.Logo
	content, err := json.MarshalIndent(s.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(s.dir, stateFile+".tmp")
	if err := os.WriteFile(tmp, content, 0o640); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(s.dir, stateFile))
}

// Rooms returns all meeting rooms.
func (s *Store) Rooms() []MeetingRoom {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]MeetingRoom{}, s.state.Rooms...)
}

// HasRoom reports whether a meeting room with the given id exists.
func (s *Store) HasRoom(id string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.indexOf(id) != -1
}

func (s *Store) indexOf(id string) int {
	for i, room := range s.state.Rooms {
		if room.ID == id {
			return i
		}
	}
	return -1
}

func cleanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > 60 {
		return "", ErrInvalidName
	}
	return name, nil
}

func slugify(name string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(name)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	slug := strings.Trim(slugStrip.ReplaceAllString(b.String(), "-"), "-")
	if slug == "" {
		slug = "room"
	}
	return slug
}

// AddRoom creates a meeting room with an id derived from its name in a location.
func (s *Store) AddRoom(name, location string) (MeetingRoom, error) {
	name, err := cleanName(name)
	if err != nil {
		return MeetingRoom{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.locationIndex(location) == -1 {
		return MeetingRoom{}, ErrNoLocation
	}

	base := slugify(name)
	id := base
	for i := 2; s.indexOf(id) != -1; i++ {
		id = fmt.Sprintf("%s-%d", base, i)
	}
	code, err := s.newCode()
	if err != nil {
		return MeetingRoom{}, err
	}
	key, err := newKey()
	if err != nil {
		return MeetingRoom{}, err
	}
	room := MeetingRoom{ID: id, Name: name, Code: code, DisplayKey: key, Layout: LayoutWelcome, Location: location}
	s.state.Rooms = append(s.state.Rooms, room)
	return room, s.save()
}

// UpdateRoom changes the editable fields of a room. The id (and therefore its links) stays the same.
func (s *Store) UpdateRoom(id string, update RoomUpdate) (MeetingRoom, error) {
	name, err := cleanName(update.Name)
	if err != nil {
		return MeetingRoom{}, err
	}
	message := strings.TrimSpace(update.Message)
	calendar := strings.TrimSpace(update.Calendar)
	if strings.HasPrefix(calendar, "webcal://") {
		calendar = "https://" + strings.TrimPrefix(calendar, "webcal://")
	}
	if !update.Layout.valid() || len([]rune(message)) > 200 || !validCalendarURL(calendar) {
		return MeetingRoom{}, ErrInvalidRoom
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.indexOf(id)
	if i == -1 {
		return MeetingRoom{}, ErrNotFound
	}
	if s.locationIndex(update.Location) == -1 {
		return MeetingRoom{}, ErrNoLocation
	}
	room := &s.state.Rooms[i]
	room.Location = update.Location
	room.Name = name
	room.Layout = update.Layout
	room.Message = message
	room.Calendar = calendar
	room.HideTitles = update.HideTitles
	return *room, s.save()
}

func validCalendarURL(raw string) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && len(raw) <= 2000
}

// Room returns a single room.
func (s *Store) Room(id string) (MeetingRoom, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	i := s.indexOf(id)
	if i == -1 {
		return MeetingRoom{}, false
	}
	return s.state.Rooms[i], true
}

// PublicRooms returns all rooms without secrets.
func (s *Store) PublicRooms() []PublicRoom {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]PublicRoom, 0, len(s.state.Rooms))
	for _, room := range s.state.Rooms {
		result = append(result, room.Public())
	}
	return result
}

// RoomByCode finds the room with the given presenter code.
func (s *Store) RoomByCode(code string) (MeetingRoom, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !codeRegex.MatchString(code) {
		return MeetingRoom{}, false
	}
	for _, room := range s.state.Rooms {
		if subtle.ConstantTimeCompare([]byte(room.Code), []byte(code)) == 1 {
			return room, true
		}
	}
	return MeetingRoom{}, false
}

// CheckCode reports whether code is the current presenter code of the room.
func (s *Store) CheckCode(id, code string) bool {
	room, ok := s.Room(id)
	return ok && subtle.ConstantTimeCompare([]byte(room.Code), []byte(code)) == 1
}

// CheckDisplayKey reports whether key is the display key of the room.
func (s *Store) CheckDisplayKey(id, key string) bool {
	room, ok := s.Room(id)
	return ok && room.DisplayKey != "" && subtle.ConstantTimeCompare([]byte(room.DisplayKey), []byte(key)) == 1
}

// RotateCodes reports whether codes should change after every session.
func (s *Store) RotateCodes() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state.Branding.RotateCodes
}

// CurrentCode returns the presenter code of a room.
func (s *Store) CurrentCode(id string) string {
	room, _ := s.Room(id)
	return room.Code
}

func newKey() (string, error) {
	raw := make([]byte, 18)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}

// OverviewKey returns the key of the overview screen link.
func (s *Store) OverviewKey() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state.OverviewKey
}

// CheckOverviewKey reports whether key opens the overview screen.
func (s *Store) CheckOverviewKey(key string) bool {
	expected := s.OverviewKey()
	return expected != "" && subtle.ConstantTimeCompare([]byte(expected), []byte(key)) == 1
}

// newCode returns a random 6 digit code that no other room uses. Callers hold the lock.
func (s *Store) newCode() (string, error) {
	for {
		n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
		if err != nil {
			return "", err
		}
		code := fmt.Sprintf("%06d", n.Int64())
		taken := false
		for _, room := range s.state.Rooms {
			if room.Code == code {
				taken = true
				break
			}
		}
		if !taken {
			return code, nil
		}
	}
}

// RotateCode gives a room a new random code and returns it.
func (s *Store) RotateCode(id string) (string, error) {
	room, err := s.RegenerateCode(id)
	return room.Code, err
}

// RegenerateCode gives a room a new random code.
func (s *Store) RegenerateCode(id string) (MeetingRoom, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.indexOf(id)
	if i == -1 {
		return MeetingRoom{}, ErrNotFound
	}
	code, err := s.newCode()
	if err != nil {
		return MeetingRoom{}, err
	}
	s.state.Rooms[i].Code = code
	return s.state.Rooms[i], s.save()
}

// DeleteRoom removes a meeting room.
func (s *Store) DeleteRoom(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.indexOf(id)
	if i == -1 {
		return ErrNotFound
	}
	s.state.Rooms = append(s.state.Rooms[:i], s.state.Rooms[i+1:]...)
	return s.save()
}

// Branding returns the current branding.
func (s *Store) Branding() Branding {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state.Branding
}

// SetBranding updates company name and colors. Empty colors reset to the default theme.
// BrandingUpdate holds the editable branding and app settings.
type BrandingUpdate struct {
	CompanyName     string `json:"companyName"`
	PrimaryColor    string `json:"primaryColor"`
	BackgroundColor string `json:"backgroundColor"`
	HideRoomList    bool   `json:"hideRoomList"`
	RotateCodes     bool   `json:"rotateCodes"`
	Language        string `json:"language"`
}

func (s *Store) SetBranding(update BrandingUpdate) (Branding, error) {
	companyName := strings.TrimSpace(update.CompanyName)
	primary, background := update.PrimaryColor, update.BackgroundColor
	if update.Language != "nl" && update.Language != "en" {
		update.Language = "nl"
	}
	if len([]rune(companyName)) > 60 {
		return Branding{}, ErrInvalidName
	}
	for _, c := range []string{primary, background} {
		if c != "" && !colorRegex.MatchString(c) {
			return Branding{}, ErrInvalidColor
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state.Branding.CompanyName = companyName
	s.state.Branding.PrimaryColor = strings.ToLower(primary)
	s.state.Branding.BackgroundColor = strings.ToLower(background)
	s.state.Branding.HideRoomList = update.HideRoomList
	s.state.Branding.RotateCodes = update.RotateCodes
	s.state.Branding.Language = update.Language
	return s.state.Branding, s.save()
}

// SetLogo stores a new logo file with the given extension (including dot).
func (s *Store) SetLogo(content []byte, ext string, version int64) (Branding, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	name := "logo" + ext
	if err := os.WriteFile(filepath.Join(s.dir, name), content, 0o640); err != nil {
		return Branding{}, err
	}
	if old := s.state.Branding.Logo; old != "" && old != name {
		_ = os.Remove(filepath.Join(s.dir, old))
	}
	s.state.Branding.Logo = name
	s.state.Branding.LogoVersion = version
	return s.state.Branding, s.save()
}

// RemoveLogo deletes the uploaded logo.
func (s *Store) RemoveLogo() (Branding, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Branding.Logo != "" {
		_ = os.Remove(filepath.Join(s.dir, s.state.Branding.Logo))
	}
	s.state.Branding.Logo = ""
	s.state.Branding.LogoVersion = 0
	return s.state.Branding, s.save()
}

// Integrations returns the integration settings (including secrets: server side only).
func (s *Store) Integrations() Integrations {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state.Integrations
}

// ErrInvalidIntegration is returned for incomplete integration settings.
var ErrInvalidIntegration = errors.New("invalid integration settings")

// SetIntegrations stores the integration settings. An empty client secret keeps the current one.
func (s *Store) SetIntegrations(in Integrations) (Integrations, error) {
	in.Weather.Place = strings.TrimSpace(in.Weather.Place)
	sp := &in.SharePoint
	sp.TenantID = strings.TrimSpace(sp.TenantID)
	sp.ClientID = strings.TrimSpace(sp.ClientID)
	sp.ClientSecret = strings.TrimSpace(sp.ClientSecret)
	sp.SiteURL = strings.TrimRight(strings.TrimSpace(sp.SiteURL), "/")
	if sp.MaxItems <= 0 || sp.MaxItems > 20 {
		sp.MaxItems = 6
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if sp.ClientSecret == "" {
		sp.ClientSecret = s.state.Integrations.SharePoint.ClientSecret
	}
	if in.Weather.Enabled && (in.Weather.Place == "" || (in.Weather.Latitude == 0 && in.Weather.Longitude == 0)) {
		return Integrations{}, fmt.Errorf("%w: choose a place for the weather", ErrInvalidIntegration)
	}
	if sp.Enabled {
		u, err := url.Parse(sp.SiteURL)
		if sp.TenantID == "" || sp.ClientID == "" || sp.ClientSecret == "" || err != nil || u.Scheme != "https" || u.Host == "" {
			return Integrations{}, fmt.Errorf("%w: SharePoint needs tenant ID, client ID, client secret and an https site URL", ErrInvalidIntegration)
		}
	}
	s.state.Integrations = in
	return in, s.save()
}

// LogoPath returns the path to the uploaded logo, or "" if none.
func (s *Store) LogoPath() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.state.Branding.Logo == "" {
		return ""
	}
	return filepath.Join(s.dir, s.state.Branding.Logo)
}
