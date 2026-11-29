# Ontwikkeling

Vereisten: Go 1.26+, Node 22+ met Yarn 1.x (of alleen Docker).

```bash
git clone https://github.com/Innovits/RoomCast.git && cd RoomCast
go mod download
(cd ui && yarn install)
```

## Starten

Backend (gebruikt `roomcast.config.development`, met beheer `admin` / `admin`):

```bash
echo "ROOMCAST_EXTERNAL_IP=127.0.0.1" > roomcast.config.development.local
go run . serve
```

Frontend met hot reload op <http://localhost:3000> (API-verkeer gaat naar de backend op 5050):

```bash
cd ui && yarn start
```

## Controleren

```bash
go vet ./... && go test ./...
(cd ui && yarn testformat && yarn build)
```

## Bouwen

```bash
docker build -t roomcast .
```

Of zonder Docker:

```bash
(cd ui && yarn build)
go build -ldflags "-X main.version=$(git describe --tags --always) -X main.mode=prod" -o roomcast .
```

## Structuur

| Map | Inhoud |
|---|---|
| `admin/` | Beheer-API, opslag van ruimtes en huisstijl |
| `ws/` | Websocket-signalering, ruimtes en rollen |
| `turn/` | Ingebouwde TURN-server |
| `kiosk/` | Installatiescript voor kiosk-apparaten |
| `ui/` | React-frontend (start, presenteren, scherm, beheer) |
