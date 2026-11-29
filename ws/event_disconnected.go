package ws

import (
	"bytes"

	"github.com/rs/xid"

	"github.com/Innovits/RoomCast/ws/outgoing"
)

type Disconnected struct {
	Code   int
	Reason string
}

func (e *Disconnected) Execute(rooms *Rooms, current ClientInfo) error {
	e.executeNoError(rooms, current)
	return nil
}

func (e *Disconnected) executeNoError(rooms *Rooms, current ClientInfo) {
	e.disconnect(rooms, current.ID, current.Write)
}

// disconnect closes the connection of a user and removes it from its room.
func (e *Disconnected) disconnect(rooms *Rooms, id xid.ID, write chan<- outgoing.Message) {
	roomID := rooms.connected[id]
	delete(rooms.connected, id)
	writeTimeout[outgoing.Message](write, outgoing.CloseWriter{Code: e.Code, Reason: e.Reason})

	if roomID == "" {
		return
	}

	room, ok := rooms.Rooms[roomID]
	if !ok {
		// room may already be removed
		return
	}

	if _, ok := room.Users[id]; !ok {
		// room may already be removed
		return
	}

	delete(room.Users, id)
	room.leaveQueue(id)
	usersLeftTotal.Inc()

	for id, session := range room.Sessions {
		if bytes.Equal(session.Client.Bytes(), id.Bytes()) {
			host, ok := room.Users[session.Host]
			if ok {
				host.WriteTimeout(outgoing.EndShare(id))
			}
			room.closeSession(rooms, id)
		}
		if bytes.Equal(session.Host.Bytes(), id.Bytes()) {
			client, ok := room.Users[session.Client]
			if ok {
				client.WriteTimeout(outgoing.EndShare(id))
			}
			room.closeSession(rooms, id)
		}
	}

	if len(room.Users) == 0 {
		room.rotateCode(rooms)
		rooms.closeRoom(roomID)
		return
	}

	if room.Spotlight == id {
		room.Spotlight = xid.NilID()
	}
	room.promote(rooms)
	room.scheduleSessionEnd(rooms)
	room.notifyInfoChanged(rooms)
}
