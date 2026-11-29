package integrations

import (
	"net/http"
	"sync"

	"github.com/Innovits/RoomCast/admin"
)

type overviewRoom struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Location   string   `json:"location"`
	Live       bool     `json:"live"`
	Presenters []string `json:"presenters"`
	Displays   int      `json:"displays"`
	Configured bool     `json:"configured"`
	Events     []Event  `json:"events"`
}

// overview returns all rooms with their agenda and live state for the overview screen.
func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	if !h.store.CheckOverviewKey(r.URL.Query().Get("key")) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "invalid overview link"})
		return
	}
	live := map[string]RoomLive{}
	if h.live != nil {
		if status, err := h.live(); err == nil {
			live = status
		}
	}

	// ?location= limits the overview to one location (e.g. the screen at its reception).
	filter := r.URL.Query().Get("location")
	rooms := []admin.MeetingRoom{}
	for _, room := range h.store.Rooms() {
		if filter == "" || room.Location == filter {
			rooms = append(rooms, room)
		}
	}
	result := make([]overviewRoom, len(rooms))
	ctx, cancel := timeout(r)
	defer cancel()
	var wg sync.WaitGroup
	for i, room := range rooms {
		state := live[room.ID]
		presenters := state.Presenters
		if room.HideTitles || presenters == nil {
			// Rooms that hide meeting titles don't show who is presenting either.
			presenters = []string{}
		}
		result[i] = overviewRoom{
			ID:         room.ID,
			Name:       room.Name,
			Location:   room.Location,
			Live:       len(state.Presenters) > 0,
			Presenters: presenters,
			Displays:   state.Displays,
			Configured: room.Calendar != "",
			Events:     []Event{},
		}
		if room.Calendar == "" {
			continue
		}
		wg.Add(1)
		go func(i int, room admin.MeetingRoom) {
			defer wg.Done()
			result[i].Events = roomEvents(ctx, room)
		}(i, room)
	}
	wg.Wait()
	writeJSON(w, http.StatusOK, map[string]interface{}{"rooms": result, "locations": h.store.PublicLocations()})
}
