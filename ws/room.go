package ws

import (
	"fmt"
	"net"
	"sort"
	"strings"
	"time"

	"github.com/Innovits/RoomCast/ws/outgoing"
	"github.com/rs/xid"
	"github.com/rs/zerolog/log"
)

// MaxStreams is the maximum number of people that can share their screen in a room at once.
const MaxStreams = 4

// Role determines what a user may do in a room.
type Role string

const (
	// RoleView can only watch streams (e.g. the display in the meeting room).
	RoleView Role = "view"
	// RoleShare can only share its screen.
	RoleShare Role = "share"
)

type Room struct {
	ID       string
	Users    map[xid.ID]*User
	Sessions map[xid.ID]*RoomSession
	// Queue holds presenters waiting for a free slot, oldest first.
	Queue []xid.ID
	// Grants are slots reserved for presenters from the queue (value: grant token).
	Grants map[xid.ID]int64

	// Display state, controlled by the presenters.
	Volume    int
	Muted     bool
	Spotlight xid.ID

	// Used is true when someone shared since the code was last rotated.
	Used bool
	// sessionToken invalidates pending session end timers.
	sessionToken int64
}

func (r *Room) newSession(host, client xid.ID, rooms *Rooms, v4, v6 net.IP) {
	id := xid.New()
	r.Sessions[id] = &RoomSession{
		Host:   host,
		Client: client,
	}
	sessionCreatedTotal.Inc()

	// RoomCast always relays media through its own TURN server.
	hostName, hostPW := rooms.turnServer.Credentials(id.String()+"host", r.Users[host].Addr)
	clientName, clientPW := rooms.turnServer.Credentials(id.String()+"client", r.Users[client].Addr)
	iceHost := []outgoing.ICEServer{{
		URLs:       rooms.addresses("turn", v4, v6, true),
		Credential: hostPW,
		Username:   hostName,
	}}
	iceClient := []outgoing.ICEServer{{
		URLs:       rooms.addresses("turn", v4, v6, true),
		Credential: clientPW,
		Username:   clientName,
	}}
	r.Users[host].WriteTimeout(outgoing.HostSession{Peer: client, ID: id, ICEServers: iceHost})
	r.Users[client].WriteTimeout(outgoing.ClientSession{Peer: host, ID: id, ICEServers: iceClient})
}

func (r *Rooms) addresses(prefix string, v4, v6 net.IP, tcp bool) (result []string) {
	if v4 != nil {
		result = append(result, fmt.Sprintf("%s:%s:%s", prefix, v4.String(), r.config.TurnPort))
		if tcp {
			result = append(result, fmt.Sprintf("%s:%s:%s?transport=tcp", prefix, v4.String(), r.config.TurnPort))
		}
	}
	if v6 != nil {
		result = append(result, fmt.Sprintf("%s:[%s]:%s", prefix, v6.String(), r.config.TurnPort))
		if tcp {
			result = append(result, fmt.Sprintf("%s:[%s]:%s?transport=tcp", prefix, v6.String(), r.config.TurnPort))
		}
	}
	return
}

func (r *Room) closeSession(rooms *Rooms, id xid.ID) {
	rooms.turnServer.Disallow(id.String() + "host")
	rooms.turnServer.Disallow(id.String() + "client")
	delete(r.Sessions, id)
	sessionClosedTotal.Inc()
}

type RoomSession struct {
	Host   xid.ID
	Client xid.ID
}

func (r *Room) notifyInfoChanged(rooms *Rooms) {
	queue := []outgoing.QueueEntry{}
	for id := range r.Grants {
		if user, ok := r.Users[id]; ok {
			queue = append(queue, outgoing.QueueEntry{ID: id, Name: user.Name, Granted: true})
		}
	}
	for i, id := range r.Queue {
		if user, ok := r.Users[id]; ok {
			queue = append(queue, outgoing.QueueEntry{ID: id, Name: user.Name, Position: i + 1})
		}
	}

	display := outgoing.DisplayState{Volume: r.Volume, Muted: r.Muted}
	if !r.Spotlight.IsNil() {
		display.Spotlight = r.Spotlight.String()
	}
	code := rooms.managed.CurrentCode(r.ID)

	for _, current := range r.Users {
		users := []outgoing.User{}
		for _, user := range r.Users {
			users = append(users, outgoing.User{
				ID:        user.ID,
				Name:      user.Name,
				Streaming: user.Streaming,
				Paused:    user.Paused,
				Role:      string(user.Role),
				You:       current == user,
			})
		}

		sort.Slice(users, func(i, j int) bool {
			left := users[i]
			right := users[j]

			if left.Streaming != right.Streaming {
				return left.Streaming
			}

			return left.Name < right.Name
		})

		info := outgoing.Room{
			ID:         r.ID,
			MaxStreams: MaxStreams,
			Users:      users,
			Queue:      queue,
			Display:    display,
		}
		if current.Role == RoleView {
			// Only the room display shows the code; presenters already know it.
			info.Code = code
		}
		current.WriteTimeout(info)
	}
}

const maxNameLength = 40

// cleanName trims a user supplied display name and limits its length.
func cleanName(name string) string {
	runes := []rune(strings.TrimSpace(name))
	if len(runes) > maxNameLength {
		runes = runes[:maxNameLength]
	}
	return string(runes)
}

type User struct {
	ID        xid.ID
	Addr      net.IP
	Name      string
	Role      Role
	Streaming bool
	// Paused is "freeze" or "black" while a presenter pauses the share, else empty.
	Paused string
	_write chan<- outgoing.Message
}

func (u *User) WriteTimeout(msg outgoing.Message) {
	writeTimeout(u._write, msg)
}

func writeTimeout[T any](ch chan<- T, msg T) {
	select {
	case <-time.After(2 * time.Second):
		log.Warn().Interface("event", fmt.Sprintf("%T", msg)).Interface("payload", msg).Msg("Client write loop didn't accept the message.")
	case ch <- msg:
	}
}
