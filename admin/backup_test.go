package admin

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestBackupRestore(t *testing.T) {
	// The old server.
	old, err := Open(t.TempDir())
	require.NoError(t, err)
	gent, _ := old.AddLocation(LocationUpdate{Name: "Gent", Networks: []string{"10.20.0.0/16"}})
	room, _ := old.AddRoom("De Leie", gent.ID)
	_, err = old.SetLogo([]byte("<svg/>"), ".svg", 7)
	require.NoError(t, err)
	_, err = old.AddUser(UserUpdate{Username: "jan", Password: "lang-genoeg-wachtwoord", Role: RoleLocation, Locations: []string{gent.ID}})
	require.NoError(t, err)
	_, err = old.DeviceHeartbeat(Heartbeat{Device: "kiosk-0000001", Room: room.ID, Key: room.DisplayKey, Kiosk: true}, time.Now())
	require.NoError(t, err)
	data, err := old.Backup()
	require.NoError(t, err)

	// A new, empty server gets the backup.
	fresh, err := Open(t.TempDir())
	require.NoError(t, err)
	require.ErrorIs(t, fresh.Restore([]byte(`{"hello":"world"}`)), ErrInvalidBackup)
	require.NoError(t, fresh.Restore(data))

	restored, ok := fresh.Room(room.ID)
	require.True(t, ok)
	require.Equal(t, room.DisplayKey, restored.DisplayKey, "screen links keep working")
	require.Equal(t, room.Code, restored.Code)
	require.Equal(t, old.OverviewKey(), fresh.OverviewKey())
	require.Len(t, fresh.Devices(), 1)
	_, ok = fresh.Authenticate("jan", "lang-genoeg-wachtwoord")
	require.True(t, ok, "administrators keep their password")
	require.NotEmpty(t, fresh.LogoPath())
	require.Equal(t, int64(7), fresh.Branding().LogoVersion)
	// The kiosk keeps working with its old link.
	_, err = fresh.DeviceHeartbeat(Heartbeat{Device: "kiosk-0000001", Room: room.ID, Key: room.DisplayKey}, time.Now())
	require.NoError(t, err)
}
