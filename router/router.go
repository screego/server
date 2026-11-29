package router

import (
	"encoding/json"
	"net"
	"net/http"
	"time"

	"github.com/Innovits/RoomCast/admin"
	"github.com/Innovits/RoomCast/config"
	"github.com/Innovits/RoomCast/integrations"
	"github.com/Innovits/RoomCast/kiosk"
	"github.com/Innovits/RoomCast/ui"
	"github.com/Innovits/RoomCast/ws"
	"github.com/gorilla/handlers"
	"github.com/gorilla/mux"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"github.com/rs/zerolog/hlog"
	"github.com/rs/zerolog/log"
)

type Health struct {
	Status  string `json:"status"`
	Clients int    `json:"clients"`
	Reason  string `json:"reason,omitempty"`
}

type UIConfig struct {
	Version  string             `json:"version"`
	Branding admin.Branding     `json:"branding"`
	Rooms    []admin.PublicRoom `json:"rooms"`
	// Locations without their networks; CurrentLocation is the one whose network the visitor is on.
	Locations       []admin.PublicLocation `json:"locations"`
	CurrentLocation string                 `json:"currentLocation"`
}

func Router(conf config.Config, rooms *ws.Rooms, store *admin.Store, adm *admin.Admin, version string) *mux.Router {
	router := mux.NewRouter()
	router.NotFoundHandler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// https://github.com/gorilla/mux/issues/416
		accessLogger(r, http.StatusNotFound, 0, 0)
		http.NotFound(w, r)
	})
	router.Use(hlog.AccessHandler(accessLogger))
	router.Use(handlers.CORS(handlers.AllowedMethods([]string{"GET", "POST", "PUT", "DELETE"}), handlers.AllowedOriginValidator(conf.CheckOrigin)))
	router.HandleFunc("/stream", rooms.Upgrade)
	router.Methods("GET").Path("/config").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(&UIConfig{
			Version:         version,
			Branding:        store.Branding(),
			Rooms:           store.PublicRooms(),
			Locations:       store.PublicLocations(),
			CurrentLocation: store.LocationForIP(net.ParseIP(adm.ClientIP(r))),
		})
	})
	router.Methods("GET").Path("/api/status").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		status, err := rooms.Status()
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		type publicStatus struct {
			Live     bool `json:"live"`
			Displays int  `json:"displays"`
		}
		result := map[string]publicStatus{}
		for id, s := range status {
			result[id] = publicStatus{Live: len(s.Streaming) > 0, Displays: s.Viewers}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(result)
	})
	router.Methods("GET").Path("/health").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		i, err := rooms.Count()
		status := "up"
		if err != "" {
			status = "down"
			w.WriteHeader(500)
		}
		_ = json.NewEncoder(w).Encode(Health{
			Status:  status,
			Clients: i,
			Reason:  err,
		})
	})
	integrations.Register(router, store, adm, func() (map[string]integrations.RoomLive, error) {
		status, err := rooms.Status()
		if err != nil {
			return nil, err
		}
		result := map[string]integrations.RoomLive{}
		for id, s := range status {
			result[id] = integrations.RoomLive{Presenters: s.Streaming, Displays: s.Viewers}
		}
		return result, nil
	})
	adm.Register(router, func() (map[string]interface{}, error) {
		status, err := rooms.Status()
		if err != nil {
			return nil, err
		}
		result := map[string]interface{}{}
		for id, s := range status {
			result[id] = s
		}
		return result, nil
	})
	if conf.Prometheus {
		log.Info().Msg("Prometheus enabled")
		router.Methods("GET").Path("/metrics").Handler(adm.BasicAuth(promhttp.Handler()))
	}

	adm.KioskVersion = kiosk.Version()
	kiosk.Register(router)
	ui.Register(router)

	// Every location has its own page, e.g. https://roomcast.example.com/gent
	index := ui.Index()
	router.Methods("GET").Path("/{location:[a-z0-9-]+}").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !store.HasLocation(mux.Vars(r)["location"]) {
			http.NotFound(w, r)
			return
		}
		index(w, r)
	})
	router.Methods("GET").Path("/{location:[a-z0-9-]+}/").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "../"+mux.Vars(r)["location"], http.StatusMovedPermanently)
	})

	return router
}

func accessLogger(r *http.Request, status, size int, dur time.Duration) {
	log.Debug().
		Str("host", r.Host).
		Int("status", status).
		Int("size", size).
		Str("ip", r.RemoteAddr).
		Str("path", r.URL.Path).
		Str("duration", dur.String()).
		Msg("HTTP")
}
