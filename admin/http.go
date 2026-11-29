package admin

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/mux"
	"github.com/rs/zerolog/log"
)

const (
	cookieName     = "roomcast_admin"
	sessionTTL     = 12 * time.Hour
	maxLogoSize    = 2 << 20
	failedLoginLag = 750 * time.Millisecond
)

// Admin serves the administration API: login with the service account, manage
// meeting rooms and customize the branding.
type Admin struct {
	store      *Store
	user       string
	password   string
	trustProxy bool
	// KioskVersion is the newest kiosk script version; older kiosks can be updated.
	KioskVersion string

	mu       sync.Mutex
	sessions map[string]session
	attempts map[string][]time.Time
	status   StatusFunc
}

// StatusFunc returns the live state of the active rooms per room id.
type StatusFunc func() (map[string]interface{}, error)

// session is a logged in administrator; userID is empty for the service account.
type session struct {
	expires time.Time
	userID  string
}

type principalKey struct{}

// New creates the admin handlers. When user or password is empty, administration is disabled.
func New(store *Store, user, password string, trustProxy bool) *Admin {
	return &Admin{store: store, user: user, password: password, trustProxy: trustProxy, sessions: map[string]session{}, attempts: map[string][]time.Time{}}
}

// Enabled reports whether a service account is configured.
func (a *Admin) Enabled() bool {
	return a.user != "" && a.password != ""
}

// Register adds the public and admin routes.
func (a *Admin) Register(r *mux.Router, status StatusFunc) {
	a.status = status
	r.Methods("GET").Path("/api/rooms").HandlerFunc(a.publicRooms)
	r.Methods("POST").Path("/api/join").HandlerFunc(a.joinByCode)
	r.Methods("GET").Path("/branding/logo").HandlerFunc(a.logo)

	r.Methods("GET").Path("/admin/api/session").HandlerFunc(a.session)
	r.Methods("POST").Path("/admin/api/login").HandlerFunc(a.login)
	r.Methods("POST").Path("/admin/api/logout").HandlerFunc(a.logout)

	r.Methods("GET").Path("/admin/api/rooms").Handler(a.protect(a.listRooms))
	r.Methods("POST").Path("/admin/api/rooms").Handler(a.protect(a.createRoom))
	r.Methods("PUT").Path("/admin/api/rooms/{id}").Handler(a.protectRoom(a.updateRoom))
	r.Methods("GET").Path("/admin/api/status").Handler(a.protect(a.liveStatus))
	r.Methods("DELETE").Path("/admin/api/rooms/{id}").Handler(a.protectRoom(a.deleteRoom))
	r.Methods("POST").Path("/admin/api/rooms/{id}/code").Handler(a.protectRoom(a.regenerateCode))
	r.Methods("GET").Path("/admin/api/locations").Handler(a.protect(a.listLocations))
	r.Methods("POST").Path("/admin/api/locations").Handler(a.protectAll(a.createLocation))
	r.Methods("PUT").Path("/admin/api/locations/{id}").Handler(a.protectLocation(a.updateLocation))
	r.Methods("DELETE").Path("/admin/api/locations/{id}").Handler(a.protectAll(a.deleteLocation))
	r.Methods("GET").Path("/admin/api/whoami").Handler(a.protect(a.whoami))
	r.Methods("POST").Path("/api/devices/heartbeat").HandlerFunc(a.heartbeat)
	r.Methods("GET").Path("/admin/api/devices").Handler(a.protect(a.listDevices))
	r.Methods("PUT").Path("/admin/api/devices/{id}").Handler(a.protectDevice(a.renameDevice))
	r.Methods("DELETE").Path("/admin/api/devices/{id}").Handler(a.protectDevice(a.removeDevice))
	r.Methods("POST").Path("/admin/api/devices/{id}/command").Handler(a.protectDevice(a.deviceCommand))
	r.Methods("PUT").Path("/admin/api/rooms/{id}/calendar").Handler(a.protectRoom(a.setCalendar))
	r.Methods("GET").Path("/admin/api/overview").Handler(a.protect(a.overviewKey))
	r.Methods("GET").Path("/admin/api/backup").Handler(a.protectAll(a.downloadBackup))
	r.Methods("POST").Path("/admin/api/restore").Handler(a.protectAll(a.restoreUpload))
	r.Methods("GET").Path("/admin/api/users").Handler(a.protectAll(a.listUsers))
	r.Methods("POST").Path("/admin/api/users").Handler(a.protectAll(a.createUser))
	r.Methods("PUT").Path("/admin/api/users/{id}").Handler(a.protectAll(a.updateUser))
	r.Methods("DELETE").Path("/admin/api/users/{id}").Handler(a.protectAll(a.deleteUser))
	r.Methods("GET").Path("/admin/api/branding").Handler(a.protect(a.getBranding))
	r.Methods("PUT").Path("/admin/api/branding").Handler(a.protectAll(a.updateBranding))
	r.Methods("POST").Path("/admin/api/branding/logo").Handler(a.protectAll(a.uploadLogo))
	r.Methods("DELETE").Path("/admin/api/branding/logo").Handler(a.protectAll(a.deleteLogo))
}

// BasicAuth protects a handler with the service account credentials.
func (a *Admin) BasicAuth(handler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		if !ok || !a.valid(user, pass) {
			w.Header().Set("WWW-Authenticate", `Basic realm="roomcast"`)
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte("Unauthorized.\n"))
			return
		}
		handler.ServeHTTP(w, r)
	})
}

func equal(a, b string) bool {
	ha := sha256.Sum256([]byte(a))
	hb := sha256.Sum256([]byte(b))
	return subtle.ConstantTimeCompare(ha[:], hb[:]) == 1
}

func (a *Admin) valid(user, pass string) bool {
	if !a.Enabled() {
		return false
	}
	userOK := equal(user, a.user)
	passOK := equal(pass, a.password)
	return userOK && passOK
}

// principal returns the administrator of the request. A deleted administrator is logged out.
func (a *Admin) principal(r *http.Request) (Principal, bool) {
	cookie, err := r.Cookie(cookieName)
	if err != nil || cookie.Value == "" {
		return Principal{}, false
	}
	a.mu.Lock()
	s, ok := a.sessions[cookie.Value]
	if ok && time.Now().After(s.expires) {
		delete(a.sessions, cookie.Value)
		ok = false
	}
	a.mu.Unlock()
	if !ok {
		return Principal{}, false
	}
	if s.userID == "" {
		return Principal{Username: a.user, Name: a.user, Role: RoleAll, Locations: []string{}, Service: true}, true
	}
	user, found := a.store.User(s.userID)
	if !found {
		return Principal{}, false
	}
	return Principal{UserID: user.ID, Username: user.Username, Name: user.Name, Role: user.Role, Locations: user.Locations}, true
}

func (a *Admin) loggedIn(r *http.Request) bool {
	_, ok := a.principal(r)
	return ok
}

// PrincipalFrom returns the administrator of a request that passed Protect.
func PrincipalFrom(r *http.Request) Principal {
	p, _ := r.Context().Value(principalKey{}).(Principal)
	return p
}

func forbidden(w http.ResponseWriter) {
	writeError(w, http.StatusForbidden, "you don't have access to this")
}

// Protect only lets requests with a valid admin session through.
func (a *Admin) Protect(handler http.HandlerFunc) http.Handler {
	return a.protect(handler)
}

// ProtectAll only lets administrators through that manage everything.
func (a *Admin) ProtectAll(handler http.HandlerFunc) http.Handler {
	return a.protectAll(handler)
}

func (a *Admin) guard(handler http.HandlerFunc, allowed func(Principal, *http.Request) bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, ok := a.principal(r)
		if !ok {
			writeError(w, http.StatusUnauthorized, "not logged in")
			return
		}
		if allowed != nil && !allowed(p, r) {
			forbidden(w)
			return
		}
		handler(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
	})
}

func (a *Admin) protect(handler http.HandlerFunc) http.Handler {
	return a.guard(handler, nil)
}

func (a *Admin) protectAll(handler http.HandlerFunc) http.Handler {
	return a.guard(handler, func(p Principal, _ *http.Request) bool { return p.All() })
}

// protectRoom only lets administrators of the location of room {id} through.
func (a *Admin) protectRoom(handler http.HandlerFunc) http.Handler {
	return a.guard(handler, func(p Principal, r *http.Request) bool {
		id := mux.Vars(r)["id"]
		return !a.store.HasRoom(id) || p.CanLocation(a.store.RoomLocation(id))
	})
}

// protectLocation only lets administrators of location {id} through.
func (a *Admin) protectLocation(handler http.HandlerFunc) http.Handler {
	return a.guard(handler, func(p Principal, r *http.Request) bool {
		return p.CanLocation(mux.Vars(r)["id"])
	})
}

// protectDevice only lets administrators of the location of screen {id} through.
func (a *Admin) protectDevice(handler http.HandlerFunc) http.Handler {
	return a.guard(handler, func(p Principal, r *http.Request) bool {
		for _, d := range a.store.Devices() {
			if d.ID == mux.Vars(r)["id"] {
				return a.canDevice(p, d)
			}
		}
		return true
	})
}

func (a *Admin) canDevice(p Principal, d Device) bool {
	if d.Room != "" {
		return p.CanLocation(a.store.RoomLocation(d.Room))
	}
	return p.All() || (d.Location != "" && p.CanLocation(d.Location))
}

func secureRequest(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func writeJSON(w http.ResponseWriter, status int, value interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"message": message})
}

func readJSON(r *http.Request, target interface{}) error {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		return errors.New("content type must be application/json")
	}
	return json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(target)
}

func (a *Admin) session(w http.ResponseWriter, r *http.Request) {
	p, ok := a.principal(r)
	result := map[string]interface{}{"enabled": a.Enabled(), "loggedIn": ok}
	if ok {
		result["user"] = p
	}
	writeJSON(w, http.StatusOK, result)
}

func (a *Admin) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		User     string `json:"user"`
		Password string `json:"password"`
	}
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if !a.Enabled() {
		writeError(w, http.StatusForbidden, "administration is disabled: set ROOMCAST_ADMIN_USER and ROOMCAST_ADMIN_PASSWORD")
		return
	}
	if a.tooManyAttempts(a.ClientIP(r), false) {
		writeError(w, http.StatusTooManyRequests, "too many attempts, try again in a minute")
		return
	}
	userID := ""
	if !a.valid(body.User, body.Password) {
		user, ok := a.store.Authenticate(body.User, body.Password)
		if !ok {
			a.tooManyAttempts(a.ClientIP(r), true)
			time.Sleep(failedLoginLag)
			log.Warn().Str("ip", r.RemoteAddr).Msg("Failed admin login")
			writeError(w, http.StatusUnauthorized, "invalid username or password")
			return
		}
		userID = user.ID
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create session")
		return
	}
	token := hex.EncodeToString(raw)
	now := time.Now()
	a.mu.Lock()
	for t, s := range a.sessions {
		if now.After(s.expires) {
			delete(a.sessions, t)
		}
	}
	a.sessions[token] = session{expires: now.Add(sessionTTL), userID: userID}
	a.mu.Unlock()

	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(sessionTTL.Seconds()),
		HttpOnly: true,
		Secure:   secureRequest(r),
		SameSite: http.SameSiteStrictMode,
	})
	writeJSON(w, http.StatusOK, map[string]bool{"loggedIn": true})
}

func (a *Admin) logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(cookieName); err == nil {
		a.mu.Lock()
		delete(a.sessions, cookie.Value)
		a.mu.Unlock()
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true,
		Secure: secureRequest(r), SameSite: http.SameSiteStrictMode,
	})
	writeJSON(w, http.StatusOK, map[string]bool{"loggedIn": false})
}

func (a *Admin) listRooms(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFrom(r)
	rooms := []MeetingRoom{}
	for _, room := range a.store.Rooms() {
		if p.CanLocation(room.Location) {
			rooms = append(rooms, room)
		}
	}
	writeJSON(w, http.StatusOK, rooms)
}

func (a *Admin) publicRooms(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, a.store.PublicRooms())
}

const (
	maxCodeAttempts = 10
	attemptWindow   = time.Minute
)

// tooManyAttempts limits guessing room codes: at most maxCodeAttempts wrong codes per IP per minute.
func (a *Admin) tooManyAttempts(ip string, failed bool) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	recent := a.attempts[ip][:0]
	for _, t := range a.attempts[ip] {
		if now.Sub(t) < attemptWindow {
			recent = append(recent, t)
		}
	}
	if failed {
		recent = append(recent, now)
	}
	if len(recent) == 0 {
		delete(a.attempts, ip)
	} else {
		a.attempts[ip] = recent
	}
	return len(recent) >= maxCodeAttempts
}

// ClientIP returns the address of the visitor; behind a trusted proxy from X-Real-IP.
func (a *Admin) ClientIP(r *http.Request) string {
	if real := strings.TrimSpace(r.Header.Get("X-Real-IP")); a.trustProxy && real != "" {
		return real
	}
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// joinByCode resolves a presenter code to its room.
func (a *Admin) joinByCode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code string `json:"code"`
	}
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ip := a.ClientIP(r)
	if wait := a.store.CodeWait(ip); wait > 0 {
		tooManyCodes(w, wait)
		return
	}
	room, ok := a.store.RoomByCode(strings.TrimSpace(body.Code))
	if !ok {
		if wait := a.store.CodeFailed(ip); wait > 0 {
			tooManyCodes(w, wait)
			return
		}
		writeError(w, http.StatusNotFound, "unknown code")
		return
	}
	if allowed, location := a.store.CanPresent(room.ID, net.ParseIP(ip)); !allowed {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "not on the network of this location", "location": location})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"id": room.ID, "code": room.Code})
}

func storeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		writeError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrInvalidName), errors.Is(err, ErrInvalidColor), errors.Is(err, ErrInvalidRoom), errors.Is(err, ErrInvalidNetwork), errors.Is(err, ErrInvalidWeather), errors.Is(err, ErrInvalidNews), errors.Is(err, ErrInvalidUser):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrNoLocation):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrUserExists):
		writeError(w, http.StatusConflict, err.Error())
	case errors.Is(err, ErrLocationInUse):
		writeError(w, http.StatusConflict, err.Error())
	default:
		log.Error().Err(err).Msg("admin store")
		writeError(w, http.StatusInternalServerError, "could not save changes")
	}
}

func (a *Admin) createRoom(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string `json:"name"`
		Location string `json:"location"`
	}
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if !PrincipalFrom(r).CanLocation(body.Location) {
		forbidden(w)
		return
	}
	room, err := a.store.AddRoom(body.Name, body.Location)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, room)
}

func (a *Admin) liveStatus(w http.ResponseWriter, r *http.Request) {
	status, err := a.status()
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	p := PrincipalFrom(r)
	for id := range status {
		if !p.CanLocation(a.store.RoomLocation(id)) {
			delete(status, id)
		}
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *Admin) updateRoom(w http.ResponseWriter, r *http.Request) {
	var body RoomUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if !PrincipalFrom(r).CanLocation(body.Location) {
		forbidden(w)
		return
	}
	room, err := a.store.UpdateRoom(mux.Vars(r)["id"], body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (a *Admin) regenerateCode(w http.ResponseWriter, r *http.Request) {
	room, err := a.store.RegenerateCode(mux.Vars(r)["id"])
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (a *Admin) deleteRoom(w http.ResponseWriter, r *http.Request) {
	if err := a.store.DeleteRoom(mux.Vars(r)["id"]); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *Admin) getBranding(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, a.store.Branding())
}

func (a *Admin) updateBranding(w http.ResponseWriter, r *http.Request) {
	var body BrandingUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	branding, err := a.store.SetBranding(body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, branding)
}

var imageTypes = map[string]string{
	"image/png":  ".png",
	"image/jpeg": ".jpg",
	"image/gif":  ".gif",
	"image/webp": ".webp",
}

func (a *Admin) uploadLogo(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxLogoSize+(64<<10))
	file, header, err := r.FormFile("logo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "upload a file in the 'logo' field (max 2 MB)")
		return
	}
	defer file.Close()
	content, err := io.ReadAll(io.LimitReader(file, maxLogoSize+1))
	if err != nil || len(content) > maxLogoSize {
		writeError(w, http.StatusBadRequest, "logo must be at most 2 MB")
		return
	}

	ext, ok := imageTypes[http.DetectContentType(content)]
	if !ok && strings.EqualFold(filepath.Ext(header.Filename), ".svg") && bytes.Contains(content, []byte("<svg")) {
		ext, ok = ".svg", true
	}
	if !ok {
		writeError(w, http.StatusBadRequest, "logo must be a PNG, JPG, GIF, WebP or SVG image")
		return
	}

	branding, err := a.store.SetLogo(content, ext, time.Now().Unix())
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, branding)
}

func (a *Admin) deleteLogo(w http.ResponseWriter, _ *http.Request) {
	branding, err := a.store.RemoveLogo()
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, branding)
}

func (a *Admin) logo(w http.ResponseWriter, r *http.Request) {
	path := a.store.LogoPath()
	if path == "" {
		http.NotFound(w, r)
		return
	}
	if strings.HasSuffix(path, ".svg") {
		w.Header().Set("Content-Type", "image/svg+xml")
	}
	// Uploaded SVGs must never be able to run scripts.
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, path)
}

func (a *Admin) overviewKey(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"key": a.store.OverviewKey()})
}

func (a *Admin) listLocations(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFrom(r)
	locations := []Location{}
	for _, l := range a.store.Locations() {
		if p.CanLocation(l.ID) {
			locations = append(locations, l)
		}
	}
	writeJSON(w, http.StatusOK, locations)
}

func (a *Admin) createLocation(w http.ResponseWriter, r *http.Request) {
	var body LocationUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	location, err := a.store.AddLocation(body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, location)
}

func (a *Admin) updateLocation(w http.ResponseWriter, r *http.Request) {
	var body LocationUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	location, err := a.store.UpdateLocation(mux.Vars(r)["id"], body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, location)
}

func (a *Admin) deleteLocation(w http.ResponseWriter, r *http.Request) {
	if err := a.store.DeleteLocation(mux.Vars(r)["id"]); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// whoami shows the admin the address the server sees, to add it as a location network.
func (a *Admin) whoami(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"ip": a.ClientIP(r)})
}

func (a *Admin) setCalendar(w http.ResponseWriter, r *http.Request) {
	var body CalendarUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	room, err := a.store.SetCalendar(mux.Vars(r)["id"], body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

// heartbeat is called every minute by every screen and by every kiosk agent.
func (a *Admin) heartbeat(w http.ResponseWriter, r *http.Request) {
	var hb Heartbeat
	if err := readJSON(r, &hb); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	hb.IP = a.ClientIP(r)
	hb.UserAgent = r.UserAgent()
	command, err := a.store.DeviceHeartbeat(hb, time.Now())
	switch {
	case errors.Is(err, ErrDeniedDevice):
		writeError(w, http.StatusUnauthorized, err.Error())
	case errors.Is(err, ErrInvalidDevice), errors.Is(err, ErrTooMany):
		writeError(w, http.StatusBadRequest, err.Error())
	case err != nil:
		writeError(w, http.StatusInternalServerError, "could not save the device")
	default:
		writeJSON(w, http.StatusOK, map[string]string{"command": command})
	}
}

func (a *Admin) listDevices(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFrom(r)
	devices := []Device{}
	for _, d := range a.store.Devices() {
		if a.canDevice(p, d) {
			devices = append(devices, d)
		}
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"devices": devices, "now": time.Now(), "kioskVersion": a.KioskVersion})
}

func (a *Admin) renameDevice(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	device, err := a.store.RenameDevice(mux.Vars(r)["id"], body.Name)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, device)
}

func (a *Admin) removeDevice(w http.ResponseWriter, r *http.Request) {
	if err := a.store.RemoveDevice(mux.Vars(r)["id"]); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *Admin) deviceCommand(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Command string `json:"command"`
	}
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := a.store.QueueCommand(mux.Vars(r)["id"], body.Command); err != nil {
		if errors.Is(err, ErrInvalidDevice) {
			writeError(w, http.StatusBadRequest, "unknown command")
			return
		}
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *Admin) listUsers(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{"service": a.user, "users": a.store.Users()})
}

func (a *Admin) createUser(w http.ResponseWriter, r *http.Request) {
	var body UserUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.EqualFold(strings.TrimSpace(body.Username), a.user) {
		writeError(w, http.StatusConflict, ErrUserExists.Error())
		return
	}
	user, err := a.store.AddUser(body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, user)
}

func (a *Admin) updateUser(w http.ResponseWriter, r *http.Request) {
	var body UserUpdate
	if err := readJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.EqualFold(strings.TrimSpace(body.Username), a.user) {
		writeError(w, http.StatusConflict, ErrUserExists.Error())
		return
	}
	user, err := a.store.UpdateUser(mux.Vars(r)["id"], body)
	if err != nil {
		storeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, user)
}

func (a *Admin) deleteUser(w http.ResponseWriter, r *http.Request) {
	if err := a.store.DeleteUser(mux.Vars(r)["id"]); err != nil {
		storeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func sendBackup(w http.ResponseWriter, name string, data []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

func (a *Admin) downloadBackup(w http.ResponseWriter, _ *http.Request) {
	data, err := a.store.Backup()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create the backup")
		return
	}
	sendBackup(w, "roomcast-"+time.Now().Format("20060102-150405")+".json", data)
}

func (a *Admin) restore(w http.ResponseWriter, data []byte) {
	if err := a.store.Restore(data); err != nil {
		if errors.Is(err, ErrInvalidBackup) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		log.Error().Err(err).Msg("restore backup")
		writeError(w, http.StatusInternalServerError, "could not restore the backup")
		return
	}
	log.Warn().Msg("Backup restored")
	w.WriteHeader(http.StatusNoContent)
}

// restoreUpload restores a backup file uploaded as the request body.
func (a *Admin) restoreUpload(w http.ResponseWriter, r *http.Request) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBackupSize))
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "the backup is too large")
		return
	}
	a.restore(w, data)
}

// tooManyCodes tells the browser how many seconds to wait before trying a code again.
func tooManyCodes(w http.ResponseWriter, wait time.Duration) {
	seconds := int(wait.Seconds() + 0.999)
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeJSON(w, http.StatusTooManyRequests, map[string]interface{}{"message": "too many attempts", "retryAfter": seconds})
}
