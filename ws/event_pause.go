package ws

func init() {
	register("pause", func() Event { return &Pause{} })
}

// Pause lets a presenter that is sharing freeze the displays on the last picture ("freeze"),
// make them black ("black") or continue (""), without stopping the share.
type Pause struct {
	Mode string `json:"mode"`
}

func (e *Pause) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := streamingPresenter(rooms, current)
	if err != nil {
		// A pause right after the share ended is not an error.
		return nil
	}
	switch e.Mode {
	case "", "freeze", "black":
	default:
		return nil
	}
	room.Users[current.ID].Paused = e.Mode
	room.notifyInfoChanged(rooms)
	return nil
}
