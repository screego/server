package ws

import (
	"errors"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/xid"
	"github.com/rs/zerolog/log"
)

// SessionIdle is how long a room may be without any screen share before the session ends.
// When code rotation is enabled the room then gets a new code and idle presenters are signed out,
// so someone who was in the room earlier cannot present from elsewhere later.
const SessionIdle = 3 * time.Minute

func init() {
	register("displaycontrol", func() Event { return &DisplayControl{} })
}

// scheduleSessionEnd starts the idle timer when nobody is sharing.
func (r *Room) scheduleSessionEnd(rooms *Rooms) {
	if r.streamCount() > 0 || !rooms.managed.RotateCodes() {
		return
	}
	r.sessionToken++
	token, roomID := r.sessionToken, r.ID
	time.AfterFunc(SessionIdle, func() {
		rooms.Incoming <- ClientMessage{SkipConnectedCheck: true, Incoming: &sessionEnded{RoomID: roomID, Token: token}}
	})
}

// rotateCode gives the room a new presenter code after it was used.
func (r *Room) rotateCode(rooms *Rooms) {
	if !r.Used || !rooms.managed.RotateCodes() {
		return
	}
	r.Used = false
	if _, err := rooms.managed.RotateCode(r.ID); err != nil {
		log.Error().Err(err).Str("room", r.ID).Msg("could not rotate room code")
	}
}

type sessionEnded struct {
	RoomID string
	Token  int64
}

func (e *sessionEnded) Execute(rooms *Rooms, _ ClientInfo) error {
	room, ok := rooms.Rooms[e.RoomID]
	if !ok || room.sessionToken != e.Token || room.streamCount() > 0 || len(room.Grants) > 0 {
		return nil
	}
	room.rotateCode(rooms)

	// Sign out presenters that are still connected; they need the new code.
	var idle []*User
	for _, user := range room.Users {
		if user.Role == RoleShare {
			idle = append(idle, user)
		}
	}
	for _, user := range idle {
		dis := Disconnected{Code: websocket.CloseNormalClosure, Reason: authPrefix + "session ended"}
		dis.disconnect(rooms, user.ID, user._write)
	}
	if room, ok := rooms.Rooms[e.RoomID]; ok {
		room.notifyInfoChanged(rooms)
	}
	return nil
}

// DisplayControl lets a presenter that is sharing control the displays in the room.
type DisplayControl struct {
	Volume    *int    `json:"volume,omitempty"`
	Muted     *bool   `json:"muted,omitempty"`
	Spotlight *string `json:"spotlight,omitempty"`
}

func (e *DisplayControl) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := streamingPresenter(rooms, current)
	if err != nil {
		return err
	}
	if e.Volume != nil {
		room.Volume = min(max(*e.Volume, 0), 100)
	}
	if e.Muted != nil {
		room.Muted = *e.Muted
	}
	if e.Spotlight != nil {
		if *e.Spotlight == "" {
			room.Spotlight = xid.NilID()
		} else {
			id, err := xid.FromString(*e.Spotlight)
			if err != nil {
				return errors.New("invalid spotlight")
			}
			if user, ok := room.Users[id]; ok && user.Streaming {
				room.Spotlight = id
			}
		}
	}
	room.notifyInfoChanged(rooms)
	return nil
}
