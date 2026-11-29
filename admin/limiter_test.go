package admin

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCodeLimiter(t *testing.T) {
	l := newLimiter(3, time.Minute)
	now := time.Now()
	require.Zero(t, l.Wait("1.2.3.4", now))
	require.Zero(t, l.Fail("1.2.3.4", now))
	require.Zero(t, l.Fail("1.2.3.4", now.Add(10*time.Second)))
	wait := l.Fail("1.2.3.4", now.Add(20*time.Second))
	require.Equal(t, 40*time.Second, wait, "blocked until the first attempt is a minute old")
	require.Zero(t, l.Wait("5.6.7.8", now), "other addresses are not affected")
	require.Zero(t, l.Wait("1.2.3.4", now.Add(61*time.Second)), "allowed again after the window")
}
