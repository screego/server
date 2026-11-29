package outgoing

import (
	"encoding/json"

	"github.com/rs/xid"
)

type Message interface {
	Type() string
}

type Room struct {
	ID         string       `json:"id"`
	MaxStreams int          `json:"maxStreams"`
	Users      []User       `json:"users"`
	Queue      []QueueEntry `json:"queue"`
	Display    DisplayState `json:"display"`
	Code       string       `json:"code,omitempty"`
}

// DisplayState is controlled by the presenters and applied by the room displays.
type DisplayState struct {
	Volume    int    `json:"volume"`
	Muted     bool   `json:"muted"`
	Spotlight string `json:"spotlight,omitempty"`
}

// QueueEntry is a presenter waiting for a slot (Position > 0) or with a reserved slot (Granted).
type QueueEntry struct {
	ID       xid.ID `json:"id"`
	Name     string `json:"name"`
	Position int    `json:"position,omitempty"`
	Granted  bool   `json:"granted,omitempty"`
}

type User struct {
	ID        xid.ID `json:"id"`
	Name      string `json:"name"`
	Role      string `json:"role"`
	Streaming bool   `json:"streaming"`
	Paused    string `json:"paused,omitempty"`
	You       bool   `json:"you"`
}

func (Room) Type() string {
	return "room"
}

type HostSession struct {
	ID         xid.ID      `json:"id"`
	Peer       xid.ID      `json:"peer"`
	ICEServers []ICEServer `json:"iceServers"`
}

func (HostSession) Type() string {
	return "hostsession"
}

type ClientSession struct {
	ID         xid.ID      `json:"id"`
	Peer       xid.ID      `json:"peer"`
	ICEServers []ICEServer `json:"iceServers"`
}

func (ClientSession) Type() string {
	return "clientsession"
}

type ICEServer struct {
	URLs       []string `json:"urls"`
	Credential string   `json:"credential"`
	Username   string   `json:"username"`
}

type P2PMessage struct {
	SID   xid.ID          `json:"sid"`
	Value json.RawMessage `json:"value"`
}

type HostICE P2PMessage

func (HostICE) Type() string {
	return "hostice"
}

type ClientICE P2PMessage

func (ClientICE) Type() string {
	return "clientice"
}

type ClientAnswer P2PMessage

func (ClientAnswer) Type() string {
	return "clientanswer"
}

type HostOffer P2PMessage

func (HostOffer) Type() string {
	return "hostoffer"
}

// Notice is a message for a single user; the connection stays open.
// Key identifies the (translated) text in the UI, Name is an optional person in it.
type Notice struct {
	Level string `json:"level"` // info, success, warning
	Key   string `json:"key"`
	Name  string `json:"name,omitempty"`
}

func (Notice) Type() string {
	return "notice"
}

type EndShare xid.ID

func (EndShare) Type() string {
	return "endshare"
}

// MarshalText encodes the session id as string, like xid.ID does.
func (e EndShare) MarshalText() ([]byte, error) {
	return xid.ID(e).MarshalText()
}

type CloseWriter struct {
	Code   int
	Reason string
}

func (CloseWriter) Type() string {
	return "closewriter"
}

// Annotation is a pen or laser stroke (or undo/clear) from a presenter, drawn on the displays
// over that presenter's stream. Points are x,y pairs relative to the video (0..1).
type Annotation struct {
	User   xid.ID    `json:"user"`
	Op     string    `json:"op"`
	ID     string    `json:"id,omitempty"`
	Tool   string    `json:"tool,omitempty"`
	Color  string    `json:"color,omitempty"`
	Points []float64 `json:"points,omitempty"`
}

func (Annotation) Type() string {
	return "annotation"
}
