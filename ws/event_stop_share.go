package ws

func init() {
	register("stopshare", func() Event {
		return &StopShare{}
	})
}

type StopShare struct{}

func (e *StopShare) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return err
	}

	room.stopSharing(rooms, current.ID)
	room.promote(rooms)
	room.scheduleSessionEnd(rooms)
	room.notifyInfoChanged(rooms)
	return nil
}
