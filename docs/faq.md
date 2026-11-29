# Veelgestelde vragen

## Het beeld komt niet door

- Kan het apparaat de server bereiken op poort 5050 (of 443) en 3478, en de UDP relay-poorten?
- Staat `ROOMCAST_EXTERNAL_IP` op het adres waarop apparaten de server bereiken?
- Draait de server in Docker zonder `network_mode: host`? Publiceer dan ook de relay-poorten
  (`ROOMCAST_TURN_PORT_RANGE`), zoals in `docker-compose.yml`.

## "Scherm delen wordt niet ondersteund"

Scherm delen kan alleen vanaf een laptop of computer (Chrome, Edge, Firefox, Safari) en alleen
via https of `localhost`. Telefoons en tablets kunnen geen scherm delen in de browser.

## Iemand anders presenteert al

Tot 4 presentaties verschijnen automatisch naast elkaar of in een raster. Zijn alle plekken
bezet, dan kun je het scherm aanvragen: je komt in de wachtrij en een presentator kan zijn plek
aan je afstaan. Stopt iemand, dan krijgt de eerste in de wachtrij de plek automatisch (60
seconden gereserveerd).

## De code werkt niet meer

Als "Nieuwe code na elke sessie" aan staat, krijgt de ruimte na afloop een nieuwe code. Kijk op
het scherm in de ruimte voor de actuele code.

## Ik ben het beheerwachtwoord vergeten

Pas `ROOMCAST_ADMIN_PASSWORD` aan in `.env` en herstart de container.
