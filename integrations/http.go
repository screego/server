package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Innovits/RoomCast/admin"
	"github.com/gorilla/mux"
	"github.com/rs/zerolog/log"
)

// Handler serves the integration data for the displays and the settings for the admin panel.
type Handler struct {
	store *admin.Store
	live  LiveFunc
}

// RoomLive is what is going on in a room right now.
type RoomLive struct {
	Presenters []string // names of the people sharing
	Displays   int
}

// LiveFunc returns the live state per room id.
type LiveFunc func() (map[string]RoomLive, error)

// Register adds the public and admin routes.
func Register(r *mux.Router, store *admin.Store, adm *admin.Admin, live LiveFunc) {
	h := &Handler{store: store, live: live}
	r.Methods("GET").Path("/api/widgets").HandlerFunc(h.widgets)
	r.Methods("GET").Path("/api/rooms/{id}/agenda").HandlerFunc(h.agenda)
	r.Methods("GET").Path("/api/overview").HandlerFunc(h.overview)

	r.Methods("GET").Path("/admin/api/integrations").Handler(adm.Protect(h.getSettings))
	r.Methods("PUT").Path("/admin/api/integrations").Handler(adm.ProtectAll(h.putSettings))
	r.Methods("GET").Path("/admin/api/places").Handler(adm.Protect(h.places))
	r.Methods("POST").Path("/admin/api/integrations/sharepoint/test").Handler(adm.Protect(h.testSharePoint))
}

func writeJSON(w http.ResponseWriter, status int, value interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func timeout(r *http.Request) (context.Context, context.CancelFunc) {
	return context.WithTimeout(r.Context(), 20*time.Second)
}

// widgets returns weather and news for the displays. Errors are logged, not shown.
func (h *Handler) widgets(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := timeout(r)
	defer cancel()
	settings := h.store.Integrations()
	result := struct {
		Weather *Weather   `json:"weather"`
		News    []NewsItem `json:"news"`
	}{News: []NewsItem{}}

	// Weather and news are set per location; a location without them shows neither.
	location := r.URL.Query().Get("location")
	if room, ok := h.store.Room(r.URL.Query().Get("room")); ok {
		location = room.Location
	}
	ws := admin.WeatherSettings{}
	if lw, ok := h.store.WeatherFor(location); ok {
		ws = admin.WeatherSettings{Enabled: true, Place: lw.Place, Latitude: lw.Latitude, Longitude: lw.Longitude}
	}
	settings.SharePoint.Enabled = false
	if ln, ok := h.store.NewsFor(location); ok {
		settings.SharePoint.Enabled = settings.SharePoint.ClientSecret != ""
		settings.SharePoint.SiteURL = ln.SiteURL
		settings.SharePoint.MaxItems = ln.MaxItems
	}
	if ws.Enabled {
		if weather, err := CurrentWeather(ctx, ws.Place, ws.Latitude, ws.Longitude); err == nil {
			result.Weather = &weather
		} else {
			log.Warn().Err(err).Msg("weather")
		}
	}
	if sp := settings.SharePoint; sp.Enabled {
		if items, err := News(ctx, sp); err == nil {
			result.News = items
		} else {
			log.Warn().Err(err).Msg("sharepoint news")
		}
	}
	writeJSON(w, http.StatusOK, result)
}

func (h *Handler) agenda(w http.ResponseWriter, r *http.Request) {
	room, ok := h.store.Room(mux.Vars(r)["id"])
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "room not found"})
		return
	}
	result := struct {
		Configured bool    `json:"configured"`
		Events     []Event `json:"events"`
	}{Configured: room.Calendar != "", Events: []Event{}}
	if room.Calendar != "" {
		ctx, cancel := timeout(r)
		defer cancel()
		result.Events = roomEvents(ctx, room)
	}
	writeJSON(w, http.StatusOK, result)
}

// roomEvents returns today's and tomorrow's meetings of a room, without titles when the room hides them.
func roomEvents(ctx context.Context, room admin.MeetingRoom) []Event {
	result := []Event{}
	events, err := Agenda(ctx, room.Calendar, time.Now())
	if err != nil {
		log.Warn().Err(err).Str("room", room.ID).Msg("calendar")
	}
	for _, e := range events {
		if room.HideTitles {
			e.Title = ""
		}
		result = append(result, e)
	}
	return result
}

// settingsView never sends the client secret back to the browser.
func settingsView(in admin.Integrations) map[string]interface{} {
	sp := in.SharePoint
	return map[string]interface{}{
		"weather": in.Weather,
		"sharepoint": map[string]interface{}{
			"enabled":   sp.Enabled,
			"tenantId":  sp.TenantID,
			"clientId":  sp.ClientID,
			"siteUrl":   sp.SiteURL,
			"maxItems":  sp.MaxItems,
			"hasSecret": sp.ClientSecret != "",
		},
	}
}

func (h *Handler) getSettings(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, settingsView(h.store.Integrations()))
}

func (h *Handler) putSettings(w http.ResponseWriter, r *http.Request) {
	var body admin.Integrations
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": err.Error()})
		return
	}
	saved, err := h.store.SetIntegrations(body)
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, admin.ErrInvalidIntegration) {
			status = http.StatusBadRequest
		}
		writeJSON(w, status, map[string]string{"message": err.Error()})
		return
	}
	weatherCache.clear()
	news.clear()
	writeJSON(w, http.StatusOK, settingsView(saved))
}

func (h *Handler) places(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(query) < 2 {
		writeJSON(w, http.StatusOK, []Place{})
		return
	}
	ctx, cancel := timeout(r)
	defer cancel()
	language := h.store.Branding().Language
	places, err := SearchPlaces(ctx, query, language)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, places)
}

// testSharePoint checks the SharePoint settings without the cache.
func (h *Handler) testSharePoint(w http.ResponseWriter, r *http.Request) {
	sp := h.store.Integrations().SharePoint
	// Optionally test the news site of a location with the saved Microsoft 365 connection.
	var body struct {
		SiteURL string `json:"siteUrl"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&body)
	if site := strings.TrimSpace(body.SiteURL); site != "" {
		if !strings.HasPrefix(site, "https://") {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "the site URL must start with https://"})
			return
		}
		sp.SiteURL = site
	}
	if sp.MaxItems < 1 {
		sp.MaxItems = 3
	}
	if sp.TenantID == "" || sp.ClientID == "" || sp.ClientSecret == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "save tenant ID, client ID and client secret first"})
		return
	}
	if strings.TrimSpace(body.SiteURL) == "" {
		// Only check that RoomCast can sign in to Microsoft 365.
		ctx, cancel := timeout(r)
		defer cancel()
		if _, err := graphAccessToken(ctx, sp); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"message": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"connected": true})
		return
	}
	ctx, cancel := timeout(r)
	defer cancel()
	items, err := fetchNews(ctx, sp)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"count": len(items), "items": items})
}
