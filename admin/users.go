package admin

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Roles of administrators. The service account from the environment can always do everything.
const (
	RoleAll      = "all"      // manages everything, including other administrators
	RoleLocation = "location" // manages only its own locations (rooms, screens, calendars, …)
)

// AdminUser is an administrator stored in the data directory.
type AdminUser struct {
	ID        string    `json:"id"`
	Username  string    `json:"username"`
	Name      string    `json:"name"`
	Role      string    `json:"role"`
	Locations []string  `json:"locations"`
	Hash      string    `json:"hash,omitempty"`
	Created   time.Time `json:"created"`
}

// UserUpdate holds the editable fields of an administrator. An empty password keeps the current one.
type UserUpdate struct {
	Username  string   `json:"username"`
	Name      string   `json:"name"`
	Password  string   `json:"password"`
	Role      string   `json:"role"`
	Locations []string `json:"locations"`
}

var (
	ErrInvalidUser  = errors.New("username (3-60 characters: a-z, 0-9, . _ @ -), a password of at least 10 characters and a role are required; a location administrator needs at least one location")
	ErrUserExists   = errors.New("this username is already in use")
	usernamePattern = regexp.MustCompile(`^[a-z0-9._@-]{3,60}$`)
)

const (
	pbkdf2Iterations = 210_000
	minPassword      = 10
)

func hashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, pbkdf2Iterations, 32)
	if err != nil {
		return "", err
	}
	enc := base64.RawStdEncoding
	return fmt.Sprintf("pbkdf2-sha256$%d$%s$%s", pbkdf2Iterations, enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

func checkPassword(hash, password string) bool {
	parts := strings.Split(hash, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sha256" {
		return false
	}
	iterations, err := strconv.Atoi(parts[1])
	if err != nil || iterations < 1 {
		return false
	}
	enc := base64.RawStdEncoding
	salt, err1 := enc.DecodeString(parts[2])
	want, err2 := enc.DecodeString(parts[3])
	if err1 != nil || err2 != nil {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, iterations, len(want))
	return err == nil && subtle.ConstantTimeCompare(got, want) == 1
}

func (u AdminUser) public() AdminUser {
	u.Hash = ""
	u.Locations = append([]string{}, u.Locations...)
	return u
}

func (s *Store) userIndex(id string) int {
	for i, u := range s.state.Users {
		if u.ID == id {
			return i
		}
	}
	return -1
}

// validUser checks and normalizes an update. Callers hold the lock.
func (s *Store) validUser(update *UserUpdate, id string, newUser bool) error {
	update.Username = strings.ToLower(strings.TrimSpace(update.Username))
	update.Name = clip(update.Name, 60)
	if !usernamePattern.MatchString(update.Username) ||
		(newUser && len([]rune(update.Password)) < minPassword) ||
		(update.Password != "" && len([]rune(update.Password)) < minPassword) {
		return ErrInvalidUser
	}
	switch update.Role {
	case RoleAll:
		update.Locations = []string{}
	case RoleLocation:
		seen := map[string]bool{}
		locations := []string{}
		for _, l := range update.Locations {
			if s.locationIndex(l) == -1 {
				return ErrInvalidUser
			}
			if !seen[l] {
				seen[l] = true
				locations = append(locations, l)
			}
		}
		if len(locations) == 0 {
			return ErrInvalidUser
		}
		update.Locations = locations
	default:
		return ErrInvalidUser
	}
	for _, u := range s.state.Users {
		if u.Username == update.Username && u.ID != id {
			return ErrUserExists
		}
	}
	return nil
}

// Users returns the administrators without their password hashes.
func (s *Store) Users() []AdminUser {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]AdminUser, 0, len(s.state.Users))
	for _, u := range s.state.Users {
		result = append(result, u.public())
	}
	return result
}

// User returns one administrator without the password hash.
func (s *Store) User(id string) (AdminUser, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	i := s.userIndex(id)
	if i == -1 {
		return AdminUser{}, false
	}
	return s.state.Users[i].public(), true
}

// AddUser creates an administrator.
func (s *Store) AddUser(update UserUpdate) (AdminUser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.validUser(&update, "", true); err != nil {
		return AdminUser{}, err
	}
	hash, err := hashPassword(update.Password)
	if err != nil {
		return AdminUser{}, err
	}
	id, err := newKey()
	if err != nil {
		return AdminUser{}, err
	}
	user := AdminUser{ID: id[:12], Username: update.Username, Name: update.Name, Role: update.Role, Locations: update.Locations, Hash: hash, Created: time.Now()}
	s.state.Users = append(s.state.Users, user)
	return user.public(), s.save()
}

// UpdateUser changes an administrator; an empty password keeps the current one.
func (s *Store) UpdateUser(id string, update UserUpdate) (AdminUser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.userIndex(id)
	if i == -1 {
		return AdminUser{}, ErrNotFound
	}
	if err := s.validUser(&update, id, false); err != nil {
		return AdminUser{}, err
	}
	u := &s.state.Users[i]
	if update.Password != "" {
		hash, err := hashPassword(update.Password)
		if err != nil {
			return AdminUser{}, err
		}
		u.Hash = hash
	}
	u.Username, u.Name, u.Role, u.Locations = update.Username, update.Name, update.Role, update.Locations
	return u.public(), s.save()
}

// DeleteUser removes an administrator; its sessions stop working immediately.
func (s *Store) DeleteUser(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.userIndex(id)
	if i == -1 {
		return ErrNotFound
	}
	s.state.Users = append(s.state.Users[:i], s.state.Users[i+1:]...)
	return s.save()
}

// Authenticate checks the username and password of an administrator.
func (s *Store) Authenticate(username, password string) (AdminUser, bool) {
	username = strings.ToLower(strings.TrimSpace(username))
	s.mu.RLock()
	var found *AdminUser
	for i := range s.state.Users {
		if s.state.Users[i].Username == username {
			u := s.state.Users[i]
			found = &u
		}
	}
	s.mu.RUnlock()
	if found == nil {
		// Spend the same time as a real check, so usernames can't be guessed by timing.
		checkPassword("pbkdf2-sha256$210000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", password)
		return AdminUser{}, false
	}
	if !checkPassword(found.Hash, password) {
		return AdminUser{}, false
	}
	return found.public(), true
}

// RoomLocation returns the location of a room ("" when the room doesn't exist).
func (s *Store) RoomLocation(id string) string {
	room, _ := s.Room(id)
	return room.Location
}

// Principal is the administrator of a request: the service account or a stored administrator.
type Principal struct {
	UserID    string   `json:"id"`
	Username  string   `json:"username"`
	Name      string   `json:"name"`
	Role      string   `json:"role"`
	Locations []string `json:"locations"`
	// Service is the account from the environment (ROOMCAST_ADMIN_USER).
	Service bool `json:"service"`
}

// All reports whether the administrator manages everything.
func (p Principal) All() bool { return p.Service || p.Role == RoleAll }

// CanLocation reports whether the administrator manages the location.
func (p Principal) CanLocation(id string) bool {
	if p.All() {
		return true
	}
	for _, l := range p.Locations {
		if l == id && id != "" {
			return true
		}
	}
	return false
}
