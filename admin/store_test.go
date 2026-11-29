package admin

import (
	"net"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStoreRooms(t *testing.T) {
	dir := t.TempDir()
	store, err := Open(dir)
	require.NoError(t, err)

	_, err = store.AddRoom("Zaal", "")
	require.ErrorIs(t, err, ErrNoLocation, "a room needs a location")
	hq, err := store.AddLocation(LocationUpdate{Name: "Hoofdkantoor"})
	require.NoError(t, err)

	room, err := store.AddRoom("  Vergaderzaal Één ", hq.ID)
	require.NoError(t, err)
	require.Equal(t, "vergaderzaal-een", room.ID)
	require.Equal(t, "Vergaderzaal Één", room.Name)
	require.Equal(t, LayoutWelcome, room.Layout)
	require.Regexp(t, `^[0-9]{6}$`, room.Code)
	require.GreaterOrEqual(t, len(room.DisplayKey), 20)
	require.True(t, store.CheckDisplayKey(room.ID, room.DisplayKey))
	require.False(t, store.CheckDisplayKey(room.ID, "wrong"))
	require.True(t, store.CheckCode(room.ID, room.Code))
	found, ok := store.RoomByCode(room.Code)
	require.True(t, ok)
	require.Equal(t, room.ID, found.ID)
	require.Empty(t, store.PublicRooms()[0].HasCalendar)

	duplicate, err := store.AddRoom("Vergaderzaal één", hq.ID)
	require.NoError(t, err)
	require.Equal(t, "vergaderzaal-een-2", duplicate.ID)
	require.NotEqual(t, room.Code, duplicate.Code)

	_, err = store.AddRoom("   ", hq.ID)
	require.ErrorIs(t, err, ErrInvalidName)

	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutQR})
	require.ErrorIs(t, err, ErrNoLocation)
	updated, err := store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutQR, Message: "Welkom!", Calendar: "webcal://calendar.example.com/room.ics", Location: hq.ID})
	require.NoError(t, err)
	require.Equal(t, MeetingRoom{ID: "vergaderzaal-een", Name: "Boardroom", Code: room.Code, DisplayKey: room.DisplayKey, Layout: LayoutQR, Message: "Welkom!", Calendar: "https://calendar.example.com/room.ics", Location: hq.ID}, updated)

	regenerated, err := store.RegenerateCode(room.ID)
	require.NoError(t, err)
	require.Regexp(t, `^[0-9]{6}$`, regenerated.Code)
	updated.Code = regenerated.Code

	for _, layout := range []Layout{LayoutWelcome, LayoutClock, LayoutQR, LayoutDashboard, LayoutLogo, LayoutCountdown} {
		_, err = store.UpdateRoom(duplicate.ID, RoomUpdate{Name: "Zaal", Layout: layout, Location: hq.ID})
		require.NoError(t, err, layout)
	}
	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: "unknown", Location: hq.ID})
	require.ErrorIs(t, err, ErrInvalidRoom)
	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutQR, Calendar: "file:///etc/passwd", Location: hq.ID})
	require.ErrorIs(t, err, ErrInvalidRoom)
	_, err = store.UpdateRoom("missing", RoomUpdate{Name: "x", Layout: LayoutLogo, Location: hq.ID})
	require.ErrorIs(t, err, ErrNotFound)

	require.NoError(t, store.DeleteRoom(duplicate.ID))
	require.True(t, store.HasRoom(room.ID))
	require.False(t, store.HasRoom(duplicate.ID))

	reopened, err := Open(dir)
	require.NoError(t, err)
	require.Equal(t, []MeetingRoom{updated}, reopened.Rooms())
}

func TestStoreBranding(t *testing.T) {
	dir := t.TempDir()
	store, err := Open(dir)
	require.NoError(t, err)

	_, err = store.SetBranding(BrandingUpdate{CompanyName: "Acme", PrimaryColor: "red"})
	require.ErrorIs(t, err, ErrInvalidColor)

	branding, err := store.SetBranding(BrandingUpdate{CompanyName: " Acme ", PrimaryColor: "#FF0000", BackgroundColor: "#101010", HideRoomList: true, RotateCodes: true, Language: "en"})
	require.NoError(t, err)
	require.Equal(t, "Acme", branding.CompanyName)
	require.Equal(t, "#ff0000", branding.PrimaryColor)
	require.True(t, branding.HideRoomList)
	require.True(t, branding.RotateCodes)
	require.Equal(t, "en", branding.Language)

	_, err = store.SetLogo([]byte("png"), ".png", 42)
	require.NoError(t, err)
	require.FileExists(t, store.LogoPath())

	reopened, err := Open(dir)
	require.NoError(t, err)
	require.Equal(t, int64(42), reopened.Branding().LogoVersion)
	require.Equal(t, store.LogoPath(), reopened.LogoPath())

	_, err = reopened.RemoveLogo()
	require.NoError(t, err)
	require.Equal(t, "", reopened.LogoPath())
}

func TestOverviewKey(t *testing.T) {
	dir := t.TempDir()
	store, err := Open(dir)
	require.NoError(t, err)
	key := store.OverviewKey()
	require.GreaterOrEqual(t, len(key), 20)
	require.True(t, store.CheckOverviewKey(key))
	require.False(t, store.CheckOverviewKey(""))
	require.False(t, store.CheckOverviewKey("wrong"))

	reopened, err := Open(dir)
	require.NoError(t, err)
	require.Equal(t, key, reopened.OverviewKey(), "key is persisted")

}

func TestLocations(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)

	_, err = store.AddLocation(LocationUpdate{Name: "Gent", Networks: []string{"not-an-ip"}})
	require.ErrorIs(t, err, ErrInvalidNetwork)

	gent, err := store.AddLocation(LocationUpdate{Name: "Gent", Networks: []string{"10.20.0.0/16", " 203.0.113.7 ", "10.20.1.0/16"}})
	require.NoError(t, err)
	require.Equal(t, "gent", gent.ID)
	require.Equal(t, []string{"10.20.0.0/16", "203.0.113.7/32"}, gent.Networks, "normalized and deduplicated")

	open, err := store.AddLocation(LocationUpdate{Name: "Thuiswerk"})
	require.NoError(t, err)

	room, err := store.AddRoom("Boardroom", gent.ID)
	require.NoError(t, err)
	require.Equal(t, gent.ID, room.Location)
	_, err = store.AddRoom("Zaal", "missing")
	require.ErrorIs(t, err, ErrNoLocation)

	ok, name := store.CanPresent(room.ID, net.ParseIP("10.20.5.9"))
	require.True(t, ok)
	ok, name = store.CanPresent(room.ID, net.ParseIP("192.168.1.10"))
	require.False(t, ok)
	require.Equal(t, "Gent", name)
	ok, _ = store.CanPresent(room.ID, net.ParseIP("::ffff:203.0.113.7"))
	require.True(t, ok, "IPv4-mapped IPv6")
	require.Equal(t, gent.ID, store.LocationForIP(net.ParseIP("10.20.0.1")))
	require.Equal(t, "", store.LocationForIP(net.ParseIP("8.8.8.8")))

	// A location without networks allows presenting from anywhere.
	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutWelcome, Location: open.ID})
	require.NoError(t, err)
	ok, _ = store.CanPresent(room.ID, net.ParseIP("8.8.8.8"))
	require.True(t, ok)

	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutWelcome, Location: gent.ID})
	require.NoError(t, err)
	require.ErrorIs(t, store.DeleteLocation(gent.ID), ErrLocationInUse, "a location with rooms can't be deleted")
	_, err = store.UpdateRoom(room.ID, RoomUpdate{Name: "Boardroom", Layout: LayoutWelcome, Location: open.ID})
	require.NoError(t, err)
	require.NoError(t, store.DeleteLocation(gent.ID))
}

func TestLocationWeather(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)
	_, err = store.AddLocation(LocationUpdate{Name: "Gent", Weather: LocationWeather{Place: "Gent"}})
	require.ErrorIs(t, err, ErrInvalidWeather, "a place needs coordinates")
	gent, err := store.AddLocation(LocationUpdate{Name: "Gent", Weather: LocationWeather{Place: " Gent ", Latitude: 51.05, Longitude: 3.72}})
	require.NoError(t, err)
	weather, ok := store.WeatherFor(gent.ID)
	require.True(t, ok)
	require.Equal(t, "Gent", weather.Place)
	_, ok = store.WeatherFor("")
	require.False(t, ok)
}

func TestLocationReservedID(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)
	l, err := store.AddLocation(LocationUpdate{Name: "Admin"})
	require.NoError(t, err)
	require.Equal(t, "admin-2", l.ID, "ids never shadow server routes")
	require.True(t, store.HasLocation("admin-2"))
	require.False(t, store.HasLocation("admin"))
}

func TestDefaultLocationOnUpgrade(t *testing.T) {
	dir := t.TempDir()
	// A state file from before locations existed.
	require.NoError(t, os.WriteFile(filepath.Join(dir, stateFile), []byte(`{"rooms":[{"id":"boardroom","name":"Boardroom","code":"123456","displayKey":"abcdefghijklmnopqrstuvwx","layout":"welcome"}]}`), 0o600))
	store, err := Open(dir)
	require.NoError(t, err)
	room, _ := store.Room("boardroom")
	require.Equal(t, "hoofdvestiging", room.Location)
	require.Equal(t, []Location{{ID: "hoofdvestiging", Name: DefaultLocationName, Networks: []string{}}}, store.Locations())
}

func TestLocationNewsAndCalendar(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)
	_, err = store.AddLocation(LocationUpdate{Name: "Gent", News: LocationNews{Enabled: true, SiteURL: "http://intranet"}})
	require.ErrorIs(t, err, ErrInvalidNews)
	gent, err := store.AddLocation(LocationUpdate{Name: "Gent", News: LocationNews{Enabled: true, SiteURL: "https://contoso.sharepoint.com/sites/gent", MaxItems: 50}})
	require.NoError(t, err)
	news, ok := store.NewsFor(gent.ID)
	require.True(t, ok)
	require.Equal(t, 10, news.MaxItems, "max items is capped")

	room, err := store.AddRoom("De Leie", gent.ID)
	require.NoError(t, err)
	updated, err := store.SetCalendar(room.ID, CalendarUpdate{Calendar: "webcal://outlook.office365.com/owa/calendar/x/calendar.ics", HideTitles: true})
	require.NoError(t, err)
	require.Equal(t, "https://outlook.office365.com/owa/calendar/x/calendar.ics", updated.Calendar)
	require.True(t, updated.HideTitles)
	_, err = store.SetCalendar(room.ID, CalendarUpdate{Calendar: "ftp://x"})
	require.ErrorIs(t, err, ErrInvalidRoom)
}

func TestNewInstallationDefaults(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)
	require.Equal(t, "nl", store.Branding().Language, "a new installation has a language")
}
