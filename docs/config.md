# Configuratie

RoomCast leest instellingen in deze volgorde (de eerste waarde wint):

1. Omgevingsvariabelen (bijv. uit `.env` bij Docker Compose)
2. `roomcast.config.local` naast het programma
3. `roomcast.config` naast het programma
4. `$HOME/.config/roomcast/server.config`
5. `/etc/roomcast/server.config`

Alle opties met uitleg staan in [`roomcast.config.example`](../roomcast.config.example). De
belangrijkste:

| Variabele | Betekenis |
|---|---|
| `ROOMCAST_ADMIN_USER` / `ROOMCAST_ADMIN_PASSWORD` | Serviceaccount voor `/admin`. Leeg = beheer uitgeschakeld. |
| `ROOMCAST_EXTERNAL_IP` | IP-adres van de server zoals apparaten in het netwerk het bereiken (of `dns:naam`). |
| `ROOMCAST_DATA_DIR` | Map voor ruimtes, huisstijl en logo (in Docker: `/data`). |
| `ROOMCAST_TURN_PORT_RANGE` | UDP-poorten voor het doorgeven van beeld, bijv. `50000:50200`. |
| `ROOMCAST_TRUST_PROXY_HEADERS` | `true` achter een reverse proxy. |
| `ROOMCAST_SERVER_TLS` + cert/key | TLS in RoomCast zelf, als je geen reverse proxy gebruikt. |
| `ROOMCAST_PROMETHEUS` | Metrics op `/metrics`, beveiligd met het serviceaccount. |

Alles wat met ruimtes, stand-by-schermen, logo, kleuren, taal, codes en integraties (agenda, weer,
SharePoint) te maken heeft stel je in via het beheerportaal (`/admin`), niet via configuratie.

Voor de integraties moet de server internettoegang hebben naar de agenda-links,
`api.open-meteo.com` / `geocoding-api.open-meteo.com` en `login.microsoftonline.com` /
`graph.microsoft.com`. Zonder internet werkt RoomCast gewoon, maar zonder die extra informatie.
