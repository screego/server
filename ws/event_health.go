package ws

type Health struct {
	Response chan int
}

func (e *Health) Execute(rooms *Rooms, current ClientInfo) error {
	writeTimeout(e.Response, len(rooms.connected))
	return nil
}

// RoomStatus is the live state of an active meeting room.
type RoomStatus struct {
	Viewers    int      `json:"viewers"`
	Presenters int      `json:"presenters"`
	Streaming  []string `json:"streaming"`
	Waiting    int      `json:"waiting"`
}

type status struct {
	Response chan map[string]RoomStatus
}

func (e *status) Execute(rooms *Rooms, _ ClientInfo) error {
	result := map[string]RoomStatus{}
	for id, room := range rooms.Rooms {
		s := RoomStatus{Streaming: []string{}}
		for _, user := range room.Users {
			if user.Role == RoleView {
				s.Viewers++
			} else {
				s.Presenters++
			}
			if user.Streaming {
				s.Streaming = append(s.Streaming, user.Name)
			}
		}
		s.Waiting = len(room.Queue) + len(room.Grants)
		result[id] = s
	}
	writeTimeout(e.Response, result)
	return nil
}
