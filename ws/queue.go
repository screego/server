package ws

import (
	"errors"
	"time"

	"github.com/Innovits/RoomCast/ws/outgoing"
	"github.com/rs/xid"
)

// GrantTimeout is how long a freed slot stays reserved for the next presenter in the queue.
// Browsers only allow screen capture after a click, so the presenter has to confirm.
const GrantTimeout = 60 * time.Second

func init() {
	register("requestshare", func() Event { return &RequestShare{} })
	register("cancelrequest", func() Event { return &CancelRequest{} })
	register("declinerequest", func() Event { return &DeclineRequest{} })
	register("handover", func() Event { return &Handover{} })
}

func (r *Room) streamCount() int {
	count := 0
	for _, user := range r.Users {
		if user.Streaming {
			count++
		}
	}
	return count
}

// freeSlots is the number of streams that can still start without waiting.
func (r *Room) freeSlots() int {
	return MaxStreams - r.streamCount() - len(r.Grants)
}

func (r *Room) queueIndex(id xid.ID) int {
	for i, queued := range r.Queue {
		if queued == id {
			return i
		}
	}
	return -1
}

// leaveQueue removes a user from the queue and releases a reserved slot.
func (r *Room) leaveQueue(id xid.ID) {
	if i := r.queueIndex(id); i != -1 {
		r.Queue = append(r.Queue[:i], r.Queue[i+1:]...)
	}
	delete(r.Grants, id)
}

func (r *Room) notice(id xid.ID, level, key, name string) {
	if user, ok := r.Users[id]; ok {
		user.WriteTimeout(outgoing.Notice{Level: level, Key: key, Name: name})
	}
}

// grant reserves a slot for a presenter for GrantTimeout.
func (r *Room) grant(rooms *Rooms, id xid.ID) {
	rooms.grantSeq++
	token := rooms.grantSeq
	r.Grants[id] = token
	r.notice(id, "success", "turn-granted", "")

	roomID := r.ID
	time.AfterFunc(GrantTimeout, func() {
		rooms.Incoming <- ClientMessage{
			SkipConnectedCheck: true,
			Incoming:           &grantExpired{RoomID: roomID, UserID: id, Token: token},
		}
	})
}

// promote gives free slots to the presenters that are waiting longest.
func (r *Room) promote(rooms *Rooms) {
	for len(r.Queue) > 0 && r.freeSlots() > 0 {
		next := r.Queue[0]
		r.Queue = r.Queue[1:]
		r.grant(rooms, next)
	}
}

// stopSharing ends all sessions where the user is the host.
func (r *Room) stopSharing(rooms *Rooms, id xid.ID) {
	if user, ok := r.Users[id]; ok {
		user.Streaming = false
		user.Paused = ""
	}
	if r.Spotlight == id {
		r.Spotlight = xid.NilID()
	}
	for sid, session := range r.Sessions {
		if session.Host == id {
			if client, ok := r.Users[session.Client]; ok {
				client.WriteTimeout(outgoing.EndShare(sid))
			}
			r.closeSession(rooms, sid)
		}
	}
}

func streamingPresenter(rooms *Rooms, current ClientInfo) (*Room, error) {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return nil, err
	}
	if !room.Users[current.ID].Streaming {
		return nil, errors.New("only presenters that are sharing can do this")
	}
	return room, nil
}

// RequestShare asks for a slot when all slots are taken.
type RequestShare struct{}

func (e *RequestShare) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return err
	}
	user := room.Users[current.ID]
	if user.Role != RoleShare {
		return errors.New("this link can only be used to watch")
	}
	if user.Streaming || room.queueIndex(current.ID) != -1 || room.Grants[current.ID] != 0 {
		return nil
	}
	if len(room.Queue) == 0 && room.freeSlots() > 0 {
		room.grant(rooms, current.ID)
	} else {
		room.Queue = append(room.Queue, current.ID)
		for _, presenter := range room.Users {
			if presenter.Streaming {
				room.notice(presenter.ID, "info", "request-new", user.Name)
			}
		}
	}
	room.notifyInfoChanged(rooms)
	return nil
}

// CancelRequest leaves the queue or gives up a reserved slot.
type CancelRequest struct{}

func (e *CancelRequest) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return err
	}
	room.leaveQueue(current.ID)
	room.promote(rooms)
	room.scheduleSessionEnd(rooms)
	room.notifyInfoChanged(rooms)
	return nil
}

// DeclineRequest lets a presenter that is sharing refuse a waiting presenter.
type DeclineRequest struct {
	ID xid.ID `json:"id"`
}

func (e *DeclineRequest) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := streamingPresenter(rooms, current)
	if err != nil {
		return err
	}
	if room.queueIndex(e.ID) == -1 {
		return nil
	}
	room.leaveQueue(e.ID)
	room.notice(e.ID, "warning", "request-declined", room.Users[current.ID].Name)
	room.notifyInfoChanged(rooms)
	return nil
}

// Handover stops the current presenter and gives the slot to a waiting presenter.
type Handover struct {
	ID xid.ID `json:"id"`
}

func (e *Handover) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := streamingPresenter(rooms, current)
	if err != nil {
		return err
	}
	if room.queueIndex(e.ID) == -1 {
		return nil
	}
	room.leaveQueue(e.ID)
	room.stopSharing(rooms, current.ID)
	room.notice(current.ID, "info", "handover-done", room.Users[e.ID].Name)
	room.grant(rooms, e.ID)
	room.notifyInfoChanged(rooms)
	return nil
}

// grantExpired releases a reserved slot that was not used in time.
type grantExpired struct {
	RoomID string
	UserID xid.ID
	Token  int64
}

func (e *grantExpired) Execute(rooms *Rooms, _ ClientInfo) error {
	room, ok := rooms.Rooms[e.RoomID]
	if !ok || room.Grants[e.UserID] != e.Token {
		return nil
	}
	delete(room.Grants, e.UserID)
	room.notice(e.UserID, "warning", "turn-expired", "")
	room.promote(rooms)
	room.scheduleSessionEnd(rooms)
	room.notifyInfoChanged(rooms)
	return nil
}
