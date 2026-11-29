# Installatie

RoomCast draait als één Docker-container. De server bevat de webapp, het beheerportaal en een
eigen TURN-server waar al het beeld doorheen loopt.

## Lokaal testen

```bash
git clone https://github.com/Innovits/RoomCast.git && cd RoomCast
docker compose up --build
```

- Start: <http://localhost:5050>
- Beheer: <http://localhost:5050/admin> (gebruiker `admin`, wachtwoord `admin`)

Maak in het beheerportaal een vergaderruimte aan, open het **scherm** in één tabblad en
**presenteer** vanuit een ander tabblad.

Wil je met andere apparaten in je netwerk testen (bijv. een tv als scherm)? Start dan met het
LAN-adres van je computer:

```bash
ROOMCAST_EXTERNAL_IP=192.168.1.10 docker compose up --build
```

> Browsers staan scherm delen alleen toe via **https** of op **localhost**. Kijken (het scherm in
> de ruimte) werkt ook via gewone http.

## Productie

`docker-compose.prod.yml` bouwt RoomCast rechtstreeks uit de git-repository. Je hebt op de server
alleen deze twee bestanden nodig:

```bash
curl -fsSLO https://raw.githubusercontent.com/Innovits/RoomCast/master/docker-compose.prod.yml
curl -fsSL https://raw.githubusercontent.com/Innovits/RoomCast/master/.env.example -o .env
nano .env                       # beheeraccount en IP-adres invullen
docker compose -f docker-compose.prod.yml up -d --build
```

Bijwerken naar de nieuwste versie:

```bash
docker compose -f docker-compose.prod.yml build --pull --no-cache
docker compose -f docker-compose.prod.yml up -d
```

Ruimtes, huisstijl en het logo staan in het Docker-volume `roomcast-data` en blijven bewaard bij
updates.

Zet een reverse proxy met TLS voor RoomCast, zodat presentatoren via https kunnen delen. Zie
[Reverse proxy](proxy.md).

### Firewall

| Poort | Protocol | Waarvoor |
|---|---|---|
| 5050 (of 443 via de proxy) | TCP | Webapp en websocket |
| 3478 | TCP + UDP | TURN-server |
| relay-poorten | UDP | Beeld via TURN. Beperk met `ROOMCAST_TURN_PORT_RANGE`, bijv. `50000:50200` |

## Kiosk-schermen

Zie [Kiosk](kiosk.md) om een Raspberry Pi of mini-pc als vast scherm in een ruimte te zetten.
