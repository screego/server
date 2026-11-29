package ws

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAnnotateValidate(t *testing.T) {
	ok := Annotate{Op: "draw", ID: "abc123", Tool: "pen", Color: "#ef4444", Points: []float64{0.1, 0.2, 2, -1}}
	require.NoError(t, ok.validate())
	require.Equal(t, []float64{0.1, 0.2, 1.05, -0.05}, ok.Points, "points are clamped")

	clear := Annotate{Op: "clear", ID: "x", Points: []float64{1, 2}}
	require.NoError(t, clear.validate())
	require.Nil(t, clear.Points)

	for name, bad := range map[string]Annotate{
		"op":     {Op: "erase"},
		"tool":   {Op: "draw", ID: "a", Tool: "brush", Color: "#ffffff", Points: []float64{0, 0}},
		"color":  {Op: "draw", ID: "a", Tool: "pen", Color: "red;", Points: []float64{0, 0}},
		"id":     {Op: "draw", ID: "<script>", Tool: "pen", Color: "#ffffff", Points: []float64{0, 0}},
		"odd":    {Op: "draw", ID: "a", Tool: "pen", Color: "#ffffff", Points: []float64{0}},
		"empty":  {Op: "draw", ID: "a", Tool: "pen", Color: "#ffffff"},
		"toobig": {Op: "draw", ID: "a", Tool: "laser", Color: "#ffffff", Points: make([]float64, MaxAnnotationPoints+2)},
	} {
		require.Error(t, bad.validate(), name)
	}
}
