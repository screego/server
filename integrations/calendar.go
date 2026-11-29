package integrations

import (
	"bufio"
	"bytes"
	"context"
	"sort"
	"strings"
	"time"

	"github.com/teambition/rrule-go"
)

// Event is a meeting from a room calendar.
type Event struct {
	Title  string    `json:"title"`
	Start  time.Time `json:"start"`
	End    time.Time `json:"end"`
	AllDay bool      `json:"allDay"`
}

// Microsoft 365 / Exchange calendars use Windows time zone names.
var windowsZones = map[string]string{
	"W. Europe Standard Time":         "Europe/Amsterdam",
	"Romance Standard Time":           "Europe/Paris",
	"Central Europe Standard Time":    "Europe/Budapest",
	"Central European Standard Time":  "Europe/Warsaw",
	"GMT Standard Time":               "Europe/London",
	"Greenwich Standard Time":         "Atlantic/Reykjavik",
	"E. Europe Standard Time":         "Europe/Chisinau",
	"FLE Standard Time":               "Europe/Helsinki",
	"GTB Standard Time":               "Europe/Bucharest",
	"Russian Standard Time":           "Europe/Moscow",
	"UTC":                             "UTC",
	"Coordinated Universal Time":      "UTC",
	"Eastern Standard Time":           "America/New_York",
	"Central Standard Time":           "America/Chicago",
	"Mountain Standard Time":          "America/Denver",
	"Pacific Standard Time":           "America/Los_Angeles",
	"India Standard Time":             "Asia/Kolkata",
	"China Standard Time":             "Asia/Shanghai",
	"Tokyo Standard Time":             "Asia/Tokyo",
	"AUS Eastern Standard Time":       "Australia/Sydney",
	"South Africa Standard Time":      "Africa/Johannesburg",
	"Arabian Standard Time":           "Asia/Dubai",
	"Singapore Standard Time":         "Asia/Singapore",
	"Turkey Standard Time":            "Europe/Istanbul",
	"Israel Standard Time":            "Asia/Jerusalem",
	"E. South America Standard Time":  "America/Sao_Paulo",
	"Atlantic Standard Time":          "America/Halifax",
	"New Zealand Standard Time":       "Pacific/Auckland",
	"Egypt Standard Time":             "Africa/Cairo",
	"W. Central Africa Standard Time": "Africa/Lagos",
}

func location(tzid string, fallback *time.Location) *time.Location {
	tzid = strings.Trim(tzid, `"`)
	if tzid == "" {
		return fallback
	}
	if zone, ok := windowsZones[tzid]; ok {
		tzid = zone
	}
	if loc, err := time.LoadLocation(tzid); err == nil {
		return loc
	}
	return fallback
}

var calendars = newCache[[]byte]()

// Agenda returns the meetings of today and tomorrow from an iCal feed (cached for 5 minutes).
func Agenda(ctx context.Context, url string, now time.Time) ([]Event, error) {
	body, err := calendars.get(url, 5*time.Minute, func() ([]byte, error) {
		return get(ctx, url, map[string]string{"Accept": "text/calendar"})
	})
	if err != nil {
		return nil, err
	}
	return parseAgenda(body, now), nil
}

type property struct {
	name   string
	params map[string]string
	value  string
}

// unfold joins folded iCal lines (continuation lines start with a space or tab).
func unfold(body []byte) []string {
	var lines []string
	scanner := bufio.NewScanner(bytes.NewReader(body))
	scanner.Buffer(make([]byte, 64*1024), maxBody)
	for scanner.Scan() {
		line := strings.TrimRight(scanner.Text(), "\r")
		if (strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t")) && len(lines) > 0 {
			lines[len(lines)-1] += line[1:]
			continue
		}
		lines = append(lines, line)
	}
	return lines
}

func parseProperty(line string) (property, bool) {
	colon := strings.Index(line, ":")
	if colon == -1 {
		return property{}, false
	}
	head, value := line[:colon], line[colon+1:]
	parts := strings.Split(head, ";")
	p := property{name: strings.ToUpper(parts[0]), params: map[string]string{}, value: value}
	for _, param := range parts[1:] {
		if k, v, ok := strings.Cut(param, "="); ok {
			p.params[strings.ToUpper(k)] = v
		}
	}
	return p, true
}

// parseTime parses DATE and DATE-TIME values; allDay is true for DATE values.
func parseTime(p property, fallback *time.Location) (t time.Time, allDay bool, ok bool) {
	value := strings.TrimSpace(p.value)
	if p.params["VALUE"] == "DATE" || len(value) == 8 {
		t, err := time.ParseInLocation("20060102", value, fallback)
		return t, true, err == nil
	}
	if strings.HasSuffix(value, "Z") {
		t, err := time.Parse("20060102T150405Z", value)
		return t, false, err == nil
	}
	t, err := time.ParseInLocation("20060102T150405", value, location(p.params["TZID"], fallback))
	return t, false, err == nil
}

func unescape(s string) string {
	return strings.NewReplacer(`\n`, " ", `\N`, " ", `\,`, ",", `\;`, ";", `\\`, `\`).Replace(s)
}

type vevent struct {
	uid, summary, status string
	start, end           time.Time
	allDay               bool
	duration             time.Duration
	rrule                string
	exdates              []time.Time
	recurrenceID         time.Time
}

func parseEvents(lines []string, loc *time.Location) []vevent {
	var events []vevent
	var current *vevent
	depth := 0
	for _, line := range lines {
		p, ok := parseProperty(line)
		if !ok {
			continue
		}
		switch {
		case p.name == "BEGIN" && strings.EqualFold(p.value, "VEVENT"):
			current = &vevent{}
			depth = 0
		case current == nil:
		case p.name == "BEGIN":
			depth++ // nested component, e.g. VALARM
		case p.name == "END" && depth > 0:
			depth--
		case p.name == "END" && strings.EqualFold(p.value, "VEVENT"):
			if !current.start.IsZero() {
				if current.end.IsZero() {
					if current.duration > 0 {
						current.end = current.start.Add(current.duration)
					} else if current.allDay {
						current.end = current.start.AddDate(0, 0, 1)
					} else {
						current.end = current.start
					}
				}
				events = append(events, *current)
			}
			current = nil
		case depth > 0:
		case p.name == "UID":
			current.uid = p.value
		case p.name == "SUMMARY":
			current.summary = unescape(p.value)
		case p.name == "STATUS":
			current.status = strings.ToUpper(p.value)
		case p.name == "DTSTART":
			current.start, current.allDay, _ = parseTime(p, loc)
		case p.name == "DTEND":
			current.end, _, _ = parseTime(p, loc)
		case p.name == "DURATION":
			current.duration = parseDuration(p.value)
		case p.name == "RRULE":
			current.rrule = p.value
		case p.name == "EXDATE":
			for _, v := range strings.Split(p.value, ",") {
				if t, _, ok := parseTime(property{params: p.params, value: v}, loc); ok {
					current.exdates = append(current.exdates, t)
				}
			}
		case p.name == "RECURRENCE-ID":
			current.recurrenceID, _, _ = parseTime(p, loc)
		}
	}
	return events
}

// parseDuration supports the common forms like PT1H30M, P1D and PT45M.
func parseDuration(value string) time.Duration {
	var d time.Duration
	number := 0
	for _, r := range strings.TrimPrefix(strings.TrimPrefix(value, "+"), "P") {
		switch {
		case r >= '0' && r <= '9':
			number = number*10 + int(r-'0')
		case r == 'W':
			d += time.Duration(number) * 7 * 24 * time.Hour
			number = 0
		case r == 'D':
			d += time.Duration(number) * 24 * time.Hour
			number = 0
		case r == 'H':
			d += time.Duration(number) * time.Hour
			number = 0
		case r == 'M':
			d += time.Duration(number) * time.Minute
			number = 0
		case r == 'S':
			d += time.Duration(number) * time.Second
			number = 0
		}
	}
	return d
}

// parseAgenda returns the events of today and tomorrow (in the location of now) that have not ended.
func parseAgenda(body []byte, now time.Time) []Event {
	loc := now.Location()
	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	windowEnd := dayStart.AddDate(0, 0, 2)
	events := parseEvents(unfold(body), loc)

	// Modified occurrences of a recurring event replace the generated ones.
	overrides := map[string]bool{}
	for _, e := range events {
		if !e.recurrenceID.IsZero() {
			overrides[e.uid+"|"+e.recurrenceID.UTC().Format(time.RFC3339)] = true
		}
	}

	result := []Event{}
	add := func(e vevent, start time.Time) {
		end := start.Add(e.end.Sub(e.start))
		if e.status == "CANCELLED" || !end.After(now) || !start.Before(windowEnd) {
			return
		}
		result = append(result, Event{Title: e.summary, Start: start, End: end, AllDay: e.allDay})
	}

	for _, e := range events {
		if e.rrule == "" || !e.recurrenceID.IsZero() {
			add(e, e.start)
			continue
		}
		option, err := rrule.StrToROptionInLocation(e.rrule, e.start.Location())
		if err != nil {
			continue
		}
		option.Dtstart = e.start
		rule, err := rrule.NewRRule(*option)
		if err != nil {
			continue
		}
		set := rrule.Set{}
		set.RRule(rule)
		for _, ex := range e.exdates {
			set.ExDate(ex)
		}
		duration := e.end.Sub(e.start)
		for _, start := range set.Between(dayStart.Add(-duration), windowEnd, true) {
			if overrides[e.uid+"|"+start.UTC().Format(time.RFC3339)] {
				continue
			}
			add(e, start)
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Start.Before(result[j].Start) })
	return result
}
