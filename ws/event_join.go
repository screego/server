package ws

import (
	"fmt"

	"github.com/rs/xid"
)

func init() {
	register("join", func() Event {
		return &Join{}
	})
}

// Join enters a meeting room that was created in the admin panel.
// The room is opened on the first join and closed when the last user leaves.
type Join struct {
	ID       string `json:"id"`
	Role     Role   `json:"role"`
	UserName string `json:"username,omitempty"`
	// Code is the current presenter code (role share).
	Code string `json:"code,omitempty"`
	// Key is the secret of the display link (role view).
	Key string `json:"key,omitempty"`
}

// Close reasons starting with this prefix tell the client not to reconnect automatically.
const authPrefix = "auth: "

func (e *Join) Execute(rooms *Rooms, current ClientInfo) error {
	if rooms.connected[current.ID] != "" {
		return fmt.Errorf("cannot join room, you are already in one")
	}
	if e.Role != RoleView && e.Role != RoleShare {
		return fmt.Errorf("invalid role %q", e.Role)
	}
	if !rooms.managed.HasRoom(e.ID) {
		return fmt.Errorf("%smeeting room %q does not exist", authPrefix, e.ID)
	}
	if e.Role == RoleView && !rooms.managed.CheckDisplayKey(e.ID, e.Key) {
		return fmt.Errorf("%sinvalid display link", authPrefix)
	}
	if e.Role == RoleShare {
		ip := current.Addr.String()
		if rooms.managed.CodeWait(ip) > 0 {
			return fmt.Errorf("%stoo many attempts", authPrefix)
		}
		if !rooms.managed.CheckCode(e.ID, e.Code) {
			rooms.managed.CodeFailed(ip)
			return fmt.Errorf("%sinvalid code", authPrefix)
		}
	}
	if e.Role == RoleShare {
		if ok, location := rooms.managed.CanPresent(e.ID, current.Addr); !ok {
			return fmt.Errorf("%snetwork:%s", authPrefix, location)
		}
	}

	room, ok := rooms.Rooms[e.ID]
	if !ok {
		room = &Room{
			ID:       e.ID,
			Sessions: map[xid.ID]*RoomSession{},
			Users:    map[xid.ID]*User{},
			Grants:   map[xid.ID]int64{},
			Volume:   100,
		}
		rooms.Rooms[e.ID] = room
		roomsCreatedTotal.Inc()
	}

	name := cleanName(e.UserName)
	if name == "" {
		name = rooms.RandUserName()
	}

	room.Users[current.ID] = &User{
		ID:     current.ID,
		Name:   name,
		Role:   e.Role,
		Addr:   current.Addr,
		_write: current.Write,
	}
	rooms.connected[current.ID] = room.ID
	room.notifyInfoChanged(rooms)
	usersJoinedTotal.Inc()

	if e.Role != RoleView {
		room.scheduleSessionEnd(rooms)
		return nil
	}

	v4, v6, err := rooms.config.TurnIPProvider.Get()
	if err != nil {
		return err
	}
	for _, user := range room.Users {
		if user.Streaming {
			room.newSession(user.ID, current.ID, rooms, v4, v6)
		}
	}
	return nil
}
