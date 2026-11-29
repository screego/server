package admin

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestDevices(t *testing.T) {
	dir := t.TempDir()
	store, err := Open(dir)
	require.NoError(t, err)
	hq, err := store.AddLocation(LocationUpdate{Name: "HQ"})
	require.NoError(t, err)
	room, err := store.AddRoom("Boardroom", hq.ID)
	require.NoError(t, err)
	now := time.Now()

	_, err = store.DeviceHeartbeat(Heartbeat{Device: "abc", Room: room.ID, Key: room.DisplayKey}, now)
	require.ErrorIs(t, err, ErrInvalidDevice, "id too short")
	_, err = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: "wrong"}, now)
	require.ErrorIs(t, err, ErrDeniedDevice)
	_, err = store.DeviceHeartbeat(Heartbeat{Device: "device-0002", Key: "wrong"}, now)
	require.ErrorIs(t, err, ErrDeniedDevice, "overview screens need the overview key")

	cmd, err := store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Name: "tv-boardroom", Room: room.ID, Key: room.DisplayKey, Kiosk: true, Message: "Verbonden", IP: "10.0.0.5"}, now)
	require.NoError(t, err)
	require.Empty(t, cmd)
	_, err = store.DeviceHeartbeat(Heartbeat{Device: "device-0002", Key: store.OverviewKey()}, now)
	require.NoError(t, err)

	// Screen commands go to the browser, agent commands to the kiosk agent.
	require.NoError(t, store.QueueCommand("device-0001", CommandReboot))
	require.NoError(t, store.QueueCommand("device-0001", CommandReload))
	require.NoError(t, store.QueueCommand("device-0001", CommandReload), "duplicates are ignored")
	require.ErrorIs(t, store.QueueCommand("device-0001", "rm -rf"), ErrInvalidDevice)
	cmd, err = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: room.DisplayKey}, now)
	require.NoError(t, err)
	require.Equal(t, CommandReload, cmd)
	cmd, _ = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: room.DisplayKey}, now)
	require.Empty(t, cmd)
	cmd, _ = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: room.DisplayKey, Agent: true, Version: "2026.01.01"}, now)
	require.Equal(t, CommandReboot, cmd)
	require.NoError(t, store.QueueCommand("device-0001", CommandUpdate))
	cmd, _ = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: room.DisplayKey}, now)
	require.Empty(t, cmd, "the browser doesn't get the update command")
	cmd, _ = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Room: room.ID, Key: room.DisplayKey, Agent: true, Message: "Bijgewerkt naar versie 2026.11.29", Version: "2026.11.29"}, now)
	require.Equal(t, CommandUpdate, cmd)

	renamed, err := store.RenameDevice("device-0001", "TV links")
	require.NoError(t, err)
	require.True(t, renamed.Named)
	_, _ = store.DeviceHeartbeat(Heartbeat{Device: "device-0001", Name: "tv-boardroom", Room: room.ID, Key: room.DisplayKey}, now)

	// Persisted in its own file.
	reopened, err := Open(dir)
	require.NoError(t, err)
	devices := reopened.Devices()
	require.Len(t, devices, 2)
	var tv Device
	for _, d := range devices {
		if d.ID == "device-0001" {
			tv = d
		}
	}
	require.Equal(t, "TV links", tv.Name, "a name from the admin is kept")
	require.Equal(t, "Bijgewerkt naar versie 2026.11.29", tv.Message, "the agent reports the result of an update")
	require.Equal(t, "2026.11.29", tv.KioskVersion)
	require.True(t, tv.Kiosk)
	require.Equal(t, room.ID, tv.Room)

	require.NoError(t, reopened.RemoveDevice("device-0002"))
	require.Len(t, reopened.Devices(), 1)
	require.NoError(t, err)
}
