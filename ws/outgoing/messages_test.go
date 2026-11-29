package outgoing

import (
	"encoding/json"
	"testing"

	"github.com/rs/xid"
	"github.com/stretchr/testify/require"
)

func TestEndShareIsEncodedAsSessionID(t *testing.T) {
	id := xid.New()
	b, err := json.Marshal(EndShare(id))
	require.NoError(t, err)
	require.Equal(t, `"`+id.String()+`"`, string(b))
}
