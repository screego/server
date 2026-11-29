package integrations

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VTIMEZONE
TZID:W. Europe Standard Time
END:VTIMEZONE
BEGIN:VEVENT
UID:weekly
SUMMARY:Weekstart
DTSTART;TZID=W. Europe Standard Time:20260105T090000
DTEND;TZID=W. Europe Standard Time:20260105T100000
RRULE:FREQ=WEEKLY;BYDAY=MO
END:VEVENT
BEGIN:VEVENT
UID:once
SUMMARY:Klantgesprek
DTSTART:20261130T130000Z
DTEND:20261130T140000Z
END:VEVENT
BEGIN:VEVENT
UID:cancelled
SUMMARY:Geannuleerd
STATUS:CANCELLED
DTSTART:20261130T150000Z
DTEND:20261130T160000Z
END:VEVENT
BEGIN:VEVENT
UID:weekly
RECURRENCE-ID;TZID=W. Europe Standard Time:20261207T090000
SUMMARY:Weekstart (verplaatst)
DTSTART;TZID=W. Europe Standard Time:20261207T110000
DTEND;TZID=W. Europe Standard Time:20261207T120000
END:VEVENT
BEGIN:VEVENT
UID:folded
SUMMARY:Lange titel die over meerdere
  regels gaat
DTSTART:20261130T160000Z
DURATION:PT30M
BEGIN:VALARM
TRIGGER:-PT15M
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:allday
SUMMARY:Teamdag
DTSTART;VALUE=DATE:20261201
DTEND;VALUE=DATE:20261202
END:VEVENT
END:VCALENDAR
`

func TestParseAgenda(t *testing.T) {
	ams, err := time.LoadLocation("Europe/Amsterdam")
	require.NoError(t, err)
	// Monday 30 November 2026, 08:00 in Amsterdam
	now := time.Date(2026, 11, 30, 8, 0, 0, 0, ams)

	events := parseAgenda([]byte(ics), now)

	titles := []string{}
	for _, e := range events {
		titles = append(titles, e.Title)
	}
	require.Equal(t, []string{"Weekstart", "Klantgesprek", "Lange titel die over meerdere regels gaat", "Teamdag"}, titles)
	require.Equal(t, 9, events[0].Start.In(ams).Hour(), "recurring event in Windows time zone")
	require.Equal(t, 30, int(events[2].End.Sub(events[2].Start).Minutes()))
	require.True(t, events[3].AllDay)

	// A week later the moved occurrence replaces the generated one.
	next := parseAgenda([]byte(ics), now.AddDate(0, 0, 7))
	require.Equal(t, "Weekstart (verplaatst)", next[0].Title)
	require.Equal(t, 11, next[0].Start.In(ams).Hour())
	require.Len(t, next, 1)
}
