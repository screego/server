# Kiosk-schermen

Een kiosk is een Raspberry Pi of mini-pc achter het scherm in een vergaderruimte. Hij start
direct op in het RoomCast-scherm van die ruimte: fullscreen, met geluid aan, zonder bediening.

Het beheerportaal (`/admin` → **Kiosk-apparaten**) toont dezelfde stappen met kant-en-klare
commando's per ruimte.

1. Installeer **Raspberry Pi OS Lite (64-bit)** (of Debian/Ubuntu Server) en zet SSH aan.
2. Log in op het apparaat en voer uit:

   ```bash
   curl -fsSL http://<roomcast-server>:5050/kiosk/setup.sh | sudo bash -s -- --url '<schermlink>'

   De **schermlink** kopieer je in het beheerportaal bij de ruimte. Die bevat een geheime
   sleutel: alleen apparaten met deze link kunnen meekijken.
   ```

3. Beantwoord de vragen: wifi, apparaatnaam, schermrotatie, tijdzone, nachtelijke herstart en
   automatische updates.
4. Het apparaat herstart en toont het scherm van de ruimte.

Wat het script instelt:

- Gebruiker `kiosk` die automatisch inlogt op het scherm.
- `cage` (minimale Wayland-kiosk) met Chromium in `--kiosk`-modus, autoplay met geluid.
- Volume op 100% en niet gedempt bij elke start.
- Wacht bij het opstarten tot de server bereikbaar is en herstart de browser als die stopt.
- Optioneel: dagelijkse herstart om 04:00 en automatische beveiligingsupdates.

Configuratie staat in `/etc/roomcast-kiosk.conf`. Pas die aan of voer het script opnieuw uit om
een andere ruimte te koppelen. Heb je in het beheerportaal een nieuwe schermlink gemaakt, dan
moet je die hier ook bijwerken.

Alle opties (`--url`, `--wifi-ssid`, `--rotate`, `--yes`, …) staan bovenin
[`kiosk/setup.sh`](../kiosk/setup.sh).
