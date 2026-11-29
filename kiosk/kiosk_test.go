package kiosk

import (
	"regexp"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestVersion(t *testing.T) {
	require.Regexp(t, regexp.MustCompile(`^[0-9]{4}\.[0-9]{2}\.[0-9]{2}`), Version())
}
