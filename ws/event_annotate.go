package ws

import (
	"errors"
	"regexp"

	"github.com/Innovits/RoomCast/ws/outgoing"
)

func init() {
	register("annotate", func() Event { return &Annotate{} })
}

// MaxAnnotationPoints limits the coordinates (x and y count separately) in one message.
const MaxAnnotationPoints = 512

var (
	annotationColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	annotationID    = regexp.MustCompile(`^[0-9a-zA-Z_-]{1,24}$`)
)

// Annotate is a drawing operation from a presenter that is sharing.
// op "draw" appends points to stroke ID (created on first use), "undo" removes the
// presenter's last stroke and "clear" removes all of them.
type Annotate struct {
	Op     string    `json:"op"`
	ID     string    `json:"id"`
	Tool   string    `json:"tool"`
	Color  string    `json:"color"`
	Points []float64 `json:"points"`
}

func (e *Annotate) validate() error {
	switch e.Op {
	case "undo", "clear":
		e.ID, e.Tool, e.Color, e.Points = "", "", "", nil
		return nil
	case "draw":
	default:
		return errors.New("invalid annotation op")
	}
	if !annotationID.MatchString(e.ID) || !annotationColor.MatchString(e.Color) ||
		(e.Tool != "pen" && e.Tool != "laser") ||
		len(e.Points) == 0 || len(e.Points)%2 != 0 || len(e.Points) > MaxAnnotationPoints {
		return errors.New("invalid annotation")
	}
	for i, p := range e.Points {
		e.Points[i] = min(max(p, -0.05), 1.05)
	}
	return nil
}

func (e *Annotate) Execute(rooms *Rooms, current ClientInfo) error {
	room, err := rooms.CurrentRoom(current)
	if err != nil {
		return err
	}
	// Strokes that arrive just after the presenter stopped are dropped, not treated as an error.
	if user, ok := room.Users[current.ID]; !ok || !user.Streaming || e.validate() != nil {
		return nil
	}
	msg := outgoing.Annotation{User: current.ID, Op: e.Op, ID: e.ID, Tool: e.Tool, Color: e.Color, Points: e.Points}
	for _, user := range room.Users {
		if user.Role != RoleView {
			continue
		}
		// Never block the room loop for drawings; a slow display skips a segment.
		select {
		case user._write <- msg:
		default:
		}
	}
	return nil
}
