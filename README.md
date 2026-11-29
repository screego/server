<p align="center">
    <img src="docs/logo.png" width="320" alt="RoomCast" />
</p>

<p align="center"><i>Draadloos presenteren in je vergaderruimtes, via je eigen netwerk.</i></p>

## Wat is RoomCast?

RoomCast maakt van elk scherm in een vergaderruimte een draadloos presentatiescherm. Iemand
opent de presentatielink (of scant de QR-code op het scherm), klikt op **Scherm delen** en het
beeld staat direct groot in de ruimte. Zonder kabels, accounts of apps.

- **Vergaderruimtes beheren** in `/admin`, met één serviceaccount uit `.env`.
- **6-cijferige code per ruimte**: presentatoren voeren de code in die op het scherm staat (of
  scannen de QR-code). De code kan na elke sessie automatisch vernieuwen.
- **Geheime schermlink** per ruimte: alleen het echte scherm in de ruimte kan meekijken.
- **Tot 4 presentaties tegelijk**, automatisch naast elkaar of in een raster. Daarna een
  **wachtrij**: presentatoren kunnen hun plek afstaan of een aanvraag weigeren.
- **Bediening vanaf de laptop**: volume, dempen en "alleen mijn scherm tonen".
- **Stand-by-schermen** per ruimte (Welkom, Klok, QR-code, Dashboard, Logo) met eigen boodschap.
- **Integraties**: agenda per ruimte (Google/Microsoft via iCal), weer (Open-Meteo) en
  SharePoint-nieuws (Microsoft Graph).
- **Eigen huisstijl**: logo, bedrijfsnaam en kleuren voor de hele app.
- **Nederlands en Engels**, met een standaardtaal in de admin.
- **Alleen via je eigen netwerk**: al het beeld loopt via de ingebouwde TURN-server.
- **Kiosk-installatie** voor Raspberry Pi en mini-pc's met één commando, en **beheer op afstand**
  (online-status, herladen, herstarten).
- **Vestigingen** met eigen netwerken, weer, nieuws, agenda's en een eigen adres (`/gent`).
- **Overzichtsscherm** voor de receptie: alle ruimtes met hun agenda als tijdlijn.
- **Meerdere beheerders**, ook met rechten per vestiging.
- **Back-up en herstellen**: verhuis naar een nieuwe server zonder kiosks opnieuw te installeren.

## Snel starten

```bash
docker compose up --build
```

Open <http://localhost:5050/admin>, log in met `admin` / `admin` en maak een ruimte aan.

Voor productie: zie [Installatie](docs/install.md).

## Hardware

### Alleen kiosk (scherm in de vergaderruimte)

Het apparaat achter de tv toont het stand-by-scherm en de presentaties. De server draait ergens
anders.

|                     | Minimaal                                                     | Aanbevolen                                                         |
| ------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| Apparaat            | Raspberry Pi 4 Model B, 2 GB                                 | Raspberry Pi 5, 4 GB (met actieve koeler)                          |
| Opslag              | microSD 16 GB (A1)                                           | microSD 32 GB (A2) of NVMe-SSD                                     |
| Voeding             | Officiële voeding (Pi 4: 5V/3A, Pi 5: 5V/5A)                 | Idem                                                               |
| Beeld               | Full HD (1080p), 1 presentatie tegelijk                      | Full HD met tot 4 presentaties tegelijk (raster)                   |
| Netwerk             | Wifi 5 GHz                                                   | Bekabeld (Gigabit Ethernet)                                        |
| Systeem             | Raspberry Pi OS Lite 64-bit, Debian 12 of Ubuntu Server 24.04 | Idem                                                               |

Voor **4K-schermen**, of meerdere presentaties tegelijk op een groot scherm, kies je een
**mini-pc met Intel N100/N150 en 8 GB RAM**.

### Kiosk met de server op hetzelfde apparaat

Handig voor één vestiging: het apparaat is tegelijk het scherm in de ruimte en de
RoomCast-server voor alle ruimtes. Al het beeld loopt via de server (TURN). Reken per
presentatie op 2 tot 8 Mbit/s per scherm dat meekijkt.

|            | Minimaal                                               | Aanbevolen                                          |
| ---------- | ------------------------------------------------------ | --------------------------------------------------- |
| Apparaat   | Raspberry Pi 5, 4 GB                                   | Mini-pc met Intel N100/N150, 8–16 GB RAM            |
| Opslag     | 32 GB microSD (A2) of USB-SSD                          | SSD vanaf 128 GB                                    |
| Netwerk    | Bekabeld Gigabit Ethernet met een vast IP-adres        | Idem                                                |
| Capaciteit | Tot ongeveer 5 ruimtes en 2 presentaties tegelijk      | Tot ongeveer 20 ruimtes en 8 presentaties tegelijk  |
| Software   | Docker en Docker Compose, plus het kiosk-script        | Idem                                                |

Installeer eerst de server ([Installatie](docs/install.md)) en daarna het kiosk-script
([Kiosk-schermen](docs/kiosk.md)) met de schermlink van `http://localhost:5050`. Zet de
poorten 5050/tcp, 3478/tcp+udp en het TURN-bereik (udp) open in de firewall.

### Alleen server

RoomCast zelf is licht: 1 vCPU en 1 GB RAM zijn genoeg. Netwerkbandbreedte bepaalt de grens, omdat
al het beeld via de server loopt. Een server met 1 Gbit/s haalt makkelijk tientallen presentaties
tegelijk.

## Documentatie

- [Installatie](docs/install.md): lokaal en productie met Docker Compose
- [Kiosk-schermen](docs/kiosk.md): Raspberry Pi of mini-pc als vast scherm
- [Configuratie](docs/config.md)
- [Reverse proxy](docs/proxy.md): https voor presentatoren
- [Netwerk en privacy](docs/network.md)
- [Veelgestelde vragen](docs/faq.md)
- [Ontwikkeling](docs/development.md)

## Licentie

RoomCast is een fork van [Screego](https://github.com/screego/server) van Jannis Mattheis en
bijdragers, en valt net als het origineel onder de [GNU General Public License v3.0](LICENSE).
