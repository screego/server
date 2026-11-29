package cmd

import (
	"github.com/Innovits/RoomCast/admin"
	"os"

	"github.com/Innovits/RoomCast/config"
	"github.com/Innovits/RoomCast/logger"
	"github.com/Innovits/RoomCast/router"
	"github.com/Innovits/RoomCast/server"
	"github.com/Innovits/RoomCast/turn"
	"github.com/Innovits/RoomCast/ws"
	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
	"github.com/urfave/cli"
)

func serveCmd(version string) cli.Command {
	return cli.Command{
		Name: "serve",
		Action: func(ctx *cli.Context) {
			conf, errs := config.Get()
			logger.Init(conf.LogLevel.AsZeroLogLevel())

			exit := false
			for _, err := range errs {
				log.WithLevel(err.Level).Msg(err.Msg)
				exit = exit || err.Level == zerolog.FatalLevel || err.Level == zerolog.PanicLevel
			}
			if exit {
				os.Exit(1)
			}

			if _, _, err := conf.TurnIPProvider.Get(); err != nil {
				// error is already logged by .Get()
				os.Exit(1)
			}

			store, err := admin.Open(conf.DataDir)
			if err != nil {
				log.Fatal().Str("dir", conf.DataDir).Err(err).Msg("could not open data directory")
			}
			adm := admin.New(store, conf.AdminUser, conf.AdminPassword, conf.TrustProxyHeaders)
			if adm.Enabled() && len(conf.AdminPassword) < 10 {
				log.Warn().Msg("ROOMCAST_ADMIN_PASSWORD is short; use at least 10 characters in production")
			}
			if !adm.Enabled() {
				log.Warn().Msg("ROOMCAST_ADMIN_USER / ROOMCAST_ADMIN_PASSWORD not set: the admin panel is disabled and no meeting rooms can be managed")
			}

			tServer, err := turn.Start(conf)
			if err != nil {
				log.Fatal().Err(err).Msg("could not start turn server")
			}

			rooms := ws.NewRooms(tServer, store, conf)

			go rooms.Start()

			r := router.Router(conf, rooms, store, adm, version)
			if err := server.Start(r, conf.ServerAddress, conf.TLSCertFile, conf.TLSKeyFile); err != nil {
				log.Fatal().Err(err).Msg("http server")
			}
		},
	}
}
