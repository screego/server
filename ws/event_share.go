package ws

import "errors"

func init() {
	register("share", func() Event {
		return &StartShare{}
	})
}

type StartShare struct{}

func (e *StartShare) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return err
	}

	user := room.Users[current.ID]
	if user.Role != RoleShare {
		return errors.New("this link can only be used to watch")
	}
	if user.Streaming {
		return nil
	}
	if room.Grants[current.ID] != 0 {
		// A reserved slot from the queue.
		delete(room.Grants, current.ID)
	} else if len(room.Queue) > 0 || room.freeSlots() <= 0 {
		room.notice(current.ID, "warning", "share-full", "")
		room.notifyInfoChanged(rooms)
		return nil
	}
	user.Streaming = true
	room.Used = true
	room.sessionToken++ // cancel a pending session end

	v4, v6, err := rooms.config.TurnIPProvider.Get()
	if err != nil {
		return err
	}

	for _, viewer := range room.Users {
		if viewer.Role == RoleView {
			room.newSession(current.ID, viewer.ID, rooms, v4, v6)
		}
	}

	room.notifyInfoChanged(rooms)
	return nil
}
