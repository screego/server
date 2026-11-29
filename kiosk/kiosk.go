// Package kiosk serves the setup script that turns a Linux device into a meeting room display.
package kiosk

import (
	_ "embed"
	"net/http"
	"regexp"

	"github.com/gorilla/mux"
)

//go:embed setup.sh
var setupScript []byte

var versionLine = regexp.MustCompile(`(?m)^KIOSK_VERSION="([^"]+)"`)

// Version is the version of the kiosk script this server hands out.
func Version() string {
	if m := versionLine.FindSubmatch(setupScript); m != nil {
		return string(m[1])
	}
	return ""
}

// Register serves the kiosk setup script at /kiosk/setup.sh.
func Register(r *mux.Router) {
	r.Methods("GET").Path("/kiosk/setup.sh").HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/x-shellscript; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(setupScript)
	})
}
