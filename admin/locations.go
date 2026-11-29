package admin

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
)

// Location is an office (vestiging) with meeting rooms. Presenting in its rooms is only
// possible from its networks, so people have to be on site to cast.
type Location struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Networks are IP addresses or CIDR ranges (e.g. 10.20.0.0/16 or the public office IP).
	// Empty means presenting is possible from any network that can reach the server.
	Networks []string `json:"networks"`
	// Weather is the place for the weather on the displays of this location; empty uses the general setting.
	Weather LocationWeather `json:"weather"`
	// News is the SharePoint site with the news of this location; it uses the Microsoft 365
	// connection (app registration) from the integrations.
	News LocationNews `json:"news"`
}

// LocationNews is the SharePoint news site of a location.
type LocationNews struct {
	Enabled  bool   `json:"enabled"`
	SiteURL  string `json:"siteUrl"`
	MaxItems int    `json:"maxItems"`
}

// LocationWeather is the place (from the place search) for the weather of a location.
type LocationWeather struct {
	Place     string  `json:"place"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// LocationUpdate holds the editable fields of a location.
type LocationUpdate struct {
	Name     string          `json:"name"`
	Networks []string        `json:"networks"`
	Weather  LocationWeather `json:"weather"`
	News     LocationNews    `json:"news"`
}

var ErrInvalidNews = errors.New("news needs an https SharePoint site URL, e.g. https://contoso.sharepoint.com/sites/gent")

func cleanNews(n LocationNews) (LocationNews, error) {
	n.SiteURL = strings.TrimSpace(n.SiteURL)
	n.MaxItems = min(max(n.MaxItems, 1), 10)
	if n.MaxItems == 1 && n.SiteURL == "" && !n.Enabled {
		n.MaxItems = 3
	}
	if n.SiteURL != "" || n.Enabled {
		u, err := url.Parse(n.SiteURL)
		if err != nil || u.Scheme != "https" || u.Host == "" || len(n.SiteURL) > 500 {
			return LocationNews{}, ErrInvalidNews
		}
	}
	return n, nil
}

var ErrInvalidWeather = errors.New("weather place needs valid coordinates")

func cleanWeather(w LocationWeather) (LocationWeather, error) {
	w.Place = strings.TrimSpace(w.Place)
	if w.Place == "" {
		return LocationWeather{}, nil
	}
	if len([]rune(w.Place)) > 100 || w.Latitude < -90 || w.Latitude > 90 || w.Longitude < -180 || w.Longitude > 180 ||
		(w.Latitude == 0 && w.Longitude == 0) {
		return LocationWeather{}, ErrInvalidWeather
	}
	return w, nil
}

// PublicLocation is what everybody may see: no networks.
type PublicLocation struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// reservedPaths are used by the server itself and can't be the page of a location (/gent).
var reservedPaths = map[string]bool{
	"admin": true, "api": true, "assets": true, "branding": true, "config": true, "health": true,
	"kiosk": true, "metrics": true, "stream": true, "index": true, "room": true,
}

var (
	ErrNoLocation    = errors.New("a meeting room needs a location")
	ErrLocationInUse = errors.New("move or delete the rooms of this location first")
)

var ErrInvalidNetwork = errors.New("networks must be IP addresses or CIDR ranges such as 192.168.1.0/24 (max 50)")

// parseNetworks normalizes IP addresses and CIDR ranges; a single IP becomes a /32 or /128.
func parseNetworks(in []string) ([]string, error) {
	result := []string{}
	seen := map[string]bool{}
	for _, raw := range in {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		if !strings.Contains(raw, "/") {
			ip := net.ParseIP(raw)
			if ip == nil {
				return nil, ErrInvalidNetwork
			}
			if ip.To4() != nil {
				raw += "/32"
			} else {
				raw += "/128"
			}
		}
		_, network, err := net.ParseCIDR(raw)
		if err != nil {
			return nil, ErrInvalidNetwork
		}
		if s := network.String(); !seen[s] {
			seen[s] = true
			result = append(result, s)
		}
	}
	if len(result) > 50 {
		return nil, ErrInvalidNetwork
	}
	return result, nil
}

func inNetworks(networks []string, ip net.IP) bool {
	if ip == nil {
		return false
	}
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}
	for _, raw := range networks {
		if _, network, err := net.ParseCIDR(raw); err == nil && network.Contains(ip) {
			return true
		}
	}
	return false
}

func (s *Store) locationIndex(id string) int {
	for i, l := range s.state.Locations {
		if l.ID == id {
			return i
		}
	}
	return -1
}

// Locations returns all locations.
func (s *Store) Locations() []Location {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]Location, 0, len(s.state.Locations))
	for _, l := range s.state.Locations {
		l.Networks = append([]string{}, l.Networks...)
		result = append(result, l)
	}
	return result
}

// PublicLocations returns the locations without their networks.
func (s *Store) PublicLocations() []PublicLocation {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]PublicLocation, 0, len(s.state.Locations))
	for _, l := range s.state.Locations {
		result = append(result, PublicLocation{ID: l.ID, Name: l.Name})
	}
	return result
}

// AddLocation creates a location with an id derived from its name.
func (s *Store) AddLocation(update LocationUpdate) (Location, error) {
	name, err := cleanName(update.Name)
	if err != nil {
		return Location{}, err
	}
	networks, err := parseNetworks(update.Networks)
	if err != nil {
		return Location{}, err
	}
	weather, err := cleanWeather(update.Weather)
	if err != nil {
		return Location{}, err
	}
	news, err := cleanNews(update.News)
	if err != nil {
		return Location{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	base := slugify(name)
	id := base
	for i := 2; s.locationIndex(id) != -1 || reservedPaths[id]; i++ {
		id = fmt.Sprintf("%s-%d", base, i)
	}
	location := Location{ID: id, Name: name, Networks: networks, Weather: weather, News: news}
	s.state.Locations = append(s.state.Locations, location)
	return location, s.save()
}

// UpdateLocation changes the name and networks of a location.
func (s *Store) UpdateLocation(id string, update LocationUpdate) (Location, error) {
	name, err := cleanName(update.Name)
	if err != nil {
		return Location{}, err
	}
	networks, err := parseNetworks(update.Networks)
	if err != nil {
		return Location{}, err
	}
	weather, err := cleanWeather(update.Weather)
	if err != nil {
		return Location{}, err
	}
	news, err := cleanNews(update.News)
	if err != nil {
		return Location{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.locationIndex(id)
	if i == -1 {
		return Location{}, ErrNotFound
	}
	s.state.Locations[i].Name = name
	s.state.Locations[i].Networks = networks
	s.state.Locations[i].Weather = weather
	s.state.Locations[i].News = news
	return s.state.Locations[i], s.save()
}

// DeleteLocation removes a location without rooms.
func (s *Store) DeleteLocation(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.locationIndex(id)
	if i == -1 {
		return ErrNotFound
	}
	for _, room := range s.state.Rooms {
		if room.Location == id {
			return ErrLocationInUse
		}
	}
	s.state.Locations = append(s.state.Locations[:i], s.state.Locations[i+1:]...)
	// Location administrators lose access to the deleted location.
	for u := range s.state.Users {
		kept := []string{}
		for _, l := range s.state.Users[u].Locations {
			if l != id {
				kept = append(kept, l)
			}
		}
		s.state.Users[u].Locations = kept
	}
	return s.save()
}

// DefaultLocationName is the location that rooms without a location get when upgrading.
const DefaultLocationName = "Hoofdvestiging"

// assignDefaultLocation puts rooms without a (valid) location in a default location, which is
// created when needed. Every room needs a location. Callers hold the lock.
func (s *Store) assignDefaultLocation() bool {
	changed := false
	for i := range s.state.Rooms {
		if s.locationIndex(s.state.Rooms[i].Location) != -1 {
			continue
		}
		if len(s.state.Locations) == 0 {
			s.state.Locations = append(s.state.Locations, Location{ID: slugify(DefaultLocationName), Name: DefaultLocationName, Networks: []string{}})
		}
		s.state.Rooms[i].Location = s.state.Locations[0].ID
		changed = true
	}
	return changed
}

// CanPresent reports whether a presenter from ip may cast in the room, and the name of the
// location whose network is required.
func (s *Store) CanPresent(roomID string, ip net.IP) (bool, string) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	i := s.indexOf(roomID)
	if i == -1 {
		return false, ""
	}
	l := s.locationIndex(s.state.Rooms[i].Location)
	if l == -1 || len(s.state.Locations[l].Networks) == 0 {
		return true, ""
	}
	location := s.state.Locations[l]
	return inNetworks(location.Networks, ip), location.Name
}

// LocationForIP returns the id of the first location whose networks contain ip.
func (s *Store) LocationForIP(ip net.IP) string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, l := range s.state.Locations {
		if inNetworks(l.Networks, ip) {
			return l.ID
		}
	}
	return ""
}

// WeatherFor returns the weather place of a location, if it has its own.
func (s *Store) WeatherFor(locationID string) (LocationWeather, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	i := s.locationIndex(locationID)
	if i == -1 || s.state.Locations[i].Weather.Place == "" {
		return LocationWeather{}, false
	}
	return s.state.Locations[i].Weather, true
}

// HasLocation reports whether a location with the given id exists.
func (s *Store) HasLocation(id string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.locationIndex(id) != -1
}

// NewsFor returns the SharePoint news site of a location, if it has its own and it is enabled.
func (s *Store) NewsFor(locationID string) (LocationNews, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	i := s.locationIndex(locationID)
	if i == -1 || !s.state.Locations[i].News.Enabled || s.state.Locations[i].News.SiteURL == "" {
		return LocationNews{}, false
	}
	return s.state.Locations[i].News, true
}

// CalendarUpdate changes the calendar of a room (managed per location).
type CalendarUpdate struct {
	Calendar   string `json:"calendar"`
	HideTitles bool   `json:"hideTitles"`
}

// SetCalendar changes only the calendar link of a room.
func (s *Store) SetCalendar(id string, update CalendarUpdate) (MeetingRoom, error) {
	calendar := strings.TrimSpace(update.Calendar)
	if strings.HasPrefix(calendar, "webcal://") {
		calendar = "https://" + strings.TrimPrefix(calendar, "webcal://")
	}
	if !validCalendarURL(calendar) {
		return MeetingRoom{}, ErrInvalidRoom
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.indexOf(id)
	if i == -1 {
		return MeetingRoom{}, ErrNotFound
	}
	s.state.Rooms[i].Calendar = calendar
	s.state.Rooms[i].HideTitles = update.HideTitles
	return s.state.Rooms[i], s.save()
}
