package main

import (
	"github.com/Innovits/RoomCast/cmd"
	pmode "github.com/Innovits/RoomCast/config/mode"
	_ "time/tzdata" // the Docker image has no time zone database
)

var (
	version    = "unknown"
	commitHash = "unknown"
	mode       = pmode.Dev
)

func main() {
	pmode.Set(mode)
	cmd.Run(version, commitHash)
}
