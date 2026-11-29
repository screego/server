#!/usr/bin/env bash
# RoomCast kiosk setup
#
# Turns a Raspberry Pi / mini PC running Raspberry Pi OS (Lite), Debian or Ubuntu
# into a dedicated meeting room display that boots straight into RoomCast.
#
#   curl -fsSL http://<roomcast-server>/kiosk/setup.sh | sudo bash -s -- --url '<screen link>'
#
# Options (everything not given is asked interactively):
#   --url LINK           Screen link of the room (admin panel → Meeting rooms → Screen link)
#   --server URL         RoomCast server (only used as a hint when the link is asked)
#   --hostname NAME      Hostname for this device
#   --wifi-ssid SSID     Connect to this wifi network
#   --wifi-password PW   Wifi password
#   --rotate DEGREES     Screen rotation: 0, 90, 180 or 270
#   --timezone TZ        e.g. Europe/Amsterdam
#   --yes                Use defaults for everything that is not given, don't ask
#   --update             Update an installed kiosk with its current settings (used by the
#                        admin panel: Screens → Update), without asking anything
set -euo pipefail

# Version of this script; the admin panel shows when a kiosk has an older one.
KIOSK_VERSION="2026.11.29"

SERVER="" URL="" ROOM="" HOSTNAME_NEW="" WIFI_SSID="" WIFI_PASSWORD="" ROTATE="" TIMEZONE="" ASSUME_YES=0 UPDATE=0
KIOSK_USER="kiosk"
CONF="/etc/roomcast-kiosk.conf"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --server) SERVER="${2%/}"; shift 2 ;;
        --url) URL="$2"; shift 2 ;;
        --hostname) HOSTNAME_NEW="$2"; shift 2 ;;
        --wifi-ssid) WIFI_SSID="$2"; shift 2 ;;
        --wifi-password) WIFI_PASSWORD="$2"; shift 2 ;;
        --rotate) ROTATE="$2"; shift 2 ;;
        --timezone) TIMEZONE="$2"; shift 2 ;;
        --yes|-y) ASSUME_YES=1; shift ;;
        --update) UPDATE=1; ASSUME_YES=1; shift ;;
        -h|--help) sed -n '2,19p' "$0" 2>/dev/null || true; exit 0 ;;
        *) echo "Onbekende optie: $1" >&2; exit 1 ;;
    esac
done

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '\033[36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33m!!\033[0m %s\n' "$*" >&2; }
die() { printf '\033[31mFout:\033[0m %s\n' "$*" >&2; exit 1; }

# Prompts read from the terminal, so this also works with `curl ... | sudo bash`.
ask() { # ask VAR "Vraag" "standaard"
    local __var="$1" __prompt="$2" __default="${3:-}" __answer=""
    if [[ $ASSUME_YES -eq 1 || ! -r /dev/tty ]]; then
        printf -v "$__var" '%s' "$__default"; return
    fi
    if [[ -n "$__default" ]]; then
        read -r -p "$__prompt [$__default]: " __answer </dev/tty || true
    else
        read -r -p "$__prompt: " __answer </dev/tty || true
    fi
    printf -v "$__var" '%s' "${__answer:-$__default}"
}
ask_secret() {
    local __var="$1" __prompt="$2" __answer=""
    if [[ $ASSUME_YES -eq 1 || ! -r /dev/tty ]]; then return; fi
    read -r -s -p "$__prompt: " __answer </dev/tty || true
    echo >/dev/tty
    printf -v "$__var" '%s' "$__answer"
}
confirm() { # confirm "Vraag" j|n
    local answer
    ask answer "$1 (j/n)" "${2:-n}"
    [[ "$answer" =~ ^[jJyY] ]]
}

[[ $EUID -eq 0 ]] || die "voer dit script uit met sudo."
command -v apt-get >/dev/null || die "alleen Debian, Ubuntu en Raspberry Pi OS worden ondersteund."

# The agent reports this message to the admin panel with its next heartbeat.
STATUS_FILE="/var/lib/roomcast/agent-message"
report() { mkdir -p "$(dirname "$STATUS_FILE")"; printf '%s' "$1" >"$STATUS_FILE"; }

if [[ $UPDATE -eq 1 ]]; then
    [[ -f "$CONF" ]] || die "geen RoomCast-kiosk gevonden om bij te werken ($CONF ontbreekt)"
    # shellcheck disable=SC1090
    source "$CONF"
    URL="${ROOMCAST_URL:-}"
    SERVER="${ROOMCAST_SERVER:-}"
    ROTATE="${ROTATE:-0}"
    HOSTNAME_NEW="$(hostname)"
    TIMEZONE="$(timedatectl show -p Timezone --value 2>/dev/null || echo Europe/Amsterdam)"
    trap 'report "Update mislukt (regel $LINENO); zie /var/log/roomcast-update.log"' ERR
fi

bold ""
bold "  RoomCast kiosk installatie"
bold ""

# --- Network ---------------------------------------------------------------
if [[ -z "$WIFI_SSID" ]] && confirm "Wifi instellen?" n; then
    if command -v nmcli >/dev/null; then
        nmcli radio wifi on || true
        info "Beschikbare netwerken:"
        nmcli -f SSID,SIGNAL,SECURITY device wifi list --rescan yes 2>/dev/null | head -n 15 || true
    fi
    ask WIFI_SSID "Netwerknaam (SSID)"
fi
if [[ -n "$WIFI_SSID" && -z "$WIFI_PASSWORD" ]]; then
    ask_secret WIFI_PASSWORD "Wachtwoord voor '$WIFI_SSID' (leeg voor open netwerk)"
fi
if [[ -n "$WIFI_SSID" ]]; then
    info "Verbinden met wifi '$WIFI_SSID'…"
    if command -v raspi-config >/dev/null; then
        raspi-config nonint do_wifi_country NL >/dev/null 2>&1 || true
    fi
    if command -v nmcli >/dev/null; then
        if [[ -n "$WIFI_PASSWORD" ]]; then
            nmcli device wifi connect "$WIFI_SSID" password "$WIFI_PASSWORD" || warn "wifi verbinden mislukt"
        else
            nmcli device wifi connect "$WIFI_SSID" || warn "wifi verbinden mislukt"
        fi
    elif command -v raspi-config >/dev/null; then
        raspi-config nonint do_wifi_ssid_passphrase "$WIFI_SSID" "$WIFI_PASSWORD" || warn "wifi verbinden mislukt"
    else
        warn "geen NetworkManager gevonden; stel wifi handmatig in."
    fi
    sleep 5
fi

# --- RoomCast screen link --------------------------------------------------
# The screen link (admin panel → Meeting rooms → Screen link) contains the room
# and the secret display key, e.g. http://192.168.1.10:5050/?room=boardroom&mode=view&key=...
# The overview screen link (?mode=overview&key=...) works too, e.g. for the reception.
# Several kiosks can use the same link; they all show the same.
if [[ -z "$URL" ]]; then
    info "Kopieer in het beheerportaal${SERVER:+ ($SERVER/admin)} bij de ruimte de \"Schermlink\"."
fi
valid_link() {
    [[ "$1" =~ ^https?://[^?]+\?.*room=[a-z0-9-]+.*key=[A-Za-z0-9_-]+ ]] ||
        [[ "$1" =~ ^https?://[^?]+\?.*mode=overview.*key=[A-Za-z0-9_-]+ ]]
}
while ! valid_link "$URL"; do
    [[ -z "$URL" ]] || warn "dit is geen geldige schermlink (room= of mode=overview, en key= ontbreken)"
    [[ $ASSUME_YES -eq 0 && -r /dev/tty ]] || die "geef de schermlink mee met --url"
    ask URL "Plak de schermlink"
done
SERVER="${URL%%\?*}"
SERVER="${SERVER%/}"
ROOM="$(sed -n 's/.*[?&]room=\([a-z0-9-]*\).*/\1/p' <<<"$URL")"
[[ -n "$ROOM" ]] || ROOM="overzicht"
URL="${URL//&kiosk=1/}&kiosk=1"

info "Server controleren: $SERVER"
reachable=0
for _ in $(seq 1 10); do
    if curl -fsS --max-time 5 "$SERVER/health" >/dev/null; then reachable=1; break; fi
    sleep 3
done
[[ $reachable -eq 1 ]] || warn "server niet bereikbaar; de kiosk blijft het later opnieuw proberen."

# --- Device settings -------------------------------------------------------
[[ -n "$HOSTNAME_NEW" ]] || ask HOSTNAME_NEW "Apparaatnaam" "roomcast-${ROOM:0:40}"
[[ -n "$ROTATE" ]] || ask ROTATE "Schermrotatie (0, 90, 180, 270)" "0"
[[ "$ROTATE" =~ ^(0|90|180|270)$ ]] || die "ongeldige rotatie: $ROTATE"
[[ -n "$TIMEZONE" ]] || ask TIMEZONE "Tijdzone" "Europe/Amsterdam"
if [[ $UPDATE -eq 1 ]]; then
    # Keep the choices made during the installation.
    NIGHTLY_REBOOT=n; [[ -f /etc/cron.d/roomcast-kiosk-reboot ]] && NIGHTLY_REBOOT=j
    AUTO_UPDATES=n; dpkg -s unattended-upgrades >/dev/null 2>&1 && AUTO_UPDATES=j
else
    NIGHTLY_REBOOT=n; confirm "Elke nacht om 04:00 herstarten (aanbevolen)?" j && NIGHTLY_REBOOT=j
    AUTO_UPDATES=n; confirm "Automatische beveiligingsupdates (aanbevolen)?" j && AUTO_UPDATES=j
fi

# An update keeps the device name and time zone as they are.
if [[ $UPDATE -eq 0 ]]; then
    info "Apparaatnaam: $HOSTNAME_NEW"
    hostnamectl set-hostname "$HOSTNAME_NEW"
    # Rewrite /etc/hosts in place (also works when it is a mount, unlike sed -i).
    hosts="$(grep -v '^127.0.1.1' /etc/hosts || true)"
    printf '%s\n127.0.1.1\t%s\n' "$hosts" "$HOSTNAME_NEW" >/etc/hosts
    timedatectl set-timezone "$TIMEZONE" 2>/dev/null || warn "tijdzone '$TIMEZONE' niet ingesteld"
fi

# --- Packages --------------------------------------------------------------
info "Pakketten installeren (dit kan even duren)…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
BROWSER_PKG=chromium
apt-cache show chromium >/dev/null 2>&1 || BROWSER_PKG=chromium-browser
apt-get install -y -qq --no-install-recommends cage "$BROWSER_PKG" fonts-dejavu-core curl ca-certificates alsa-utils >/dev/null
BROWSER="$(command -v chromium || command -v chromium-browser)" || die "chromium niet gevonden na installatie"
if [[ "$AUTO_UPDATES" == j ]]; then
    apt-get install -y -qq unattended-upgrades >/dev/null
    dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null 2>&1 || true
fi

# --- Kiosk user and session ------------------------------------------------
if ! id "$KIOSK_USER" >/dev/null 2>&1; then
    info "Gebruiker '$KIOSK_USER' aanmaken"
    useradd --create-home --shell /bin/bash "$KIOSK_USER"
fi
for group in video audio render input; do
    getent group "$group" >/dev/null && usermod -aG "$group" "$KIOSK_USER"
done

# A fixed id for remote management in the admin panel (kept when the script runs again).
DEVICE_ID=""
[[ -f "$CONF" ]] && DEVICE_ID="$(sed -n 's/^ROOMCAST_DEVICE="\([A-Za-z0-9_-]*\)"$/\1/p' "$CONF")"
# Read exactly 8 random bytes (no pipe that is cut off early, which would fail with pipefail).
[[ ${#DEVICE_ID} -ge 8 ]] || DEVICE_ID="kiosk-$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
URL="$(sed -E 's/[&](device|name)=[^&]*//g' <<<"$URL")&device=$DEVICE_ID&name=$HOSTNAME_NEW"
KEY="$(sed -n 's/.*[?&]key=\([A-Za-z0-9_-]*\).*/\1/p' <<<"$URL")"
LOCATION="$(sed -n 's/.*[?&]location=\([a-z0-9-]*\).*/\1/p' <<<"$URL")"
ROOM_PARAM="$ROOM"
[[ "$ROOM" == overzicht ]] && ROOM_PARAM=""

cat >"$CONF" <<EOF
# RoomCast kiosk configuration. Restart the device after changing it.
ROOMCAST_URL="$URL"
ROOMCAST_SERVER="$SERVER"
ROOMCAST_DEVICE="$DEVICE_ID"
ROOMCAST_KEY="$KEY"
ROOMCAST_ROOM="$ROOM_PARAM"
ROOMCAST_LOCATION="$LOCATION"
ROOMCAST_KIOSK_VERSION="$KIOSK_VERSION"
ROTATE="$ROTATE"
EOF
chmod 640 "$CONF"
chgrp "$KIOSK_USER" "$CONF"

# --- Remote management agent -------------------------------------------------
# Reports to the server every minute and runs the commands from the admin panel:
# restart the browser or restart the device.
mkdir -p "$(dirname "$STATUS_FILE")"
cat >/usr/local/bin/roomcast-agent <<EOF
#!/usr/bin/env bash
while true; do
    source $CONF
    message=""
    [[ -f $STATUS_FILE ]] && message="\$(tr -d '"\\\\' <$STATUS_FILE | head -c 280)"
    body="{\\"device\\":\\"\$ROOMCAST_DEVICE\\",\\"key\\":\\"\$ROOMCAST_KEY\\",\\"room\\":\\"\$ROOMCAST_ROOM\\",\\"location\\":\\"\$ROOMCAST_LOCATION\\",\\"version\\":\\"\$ROOMCAST_KIOSK_VERSION\\",\\"message\\":\\"\$message\\",\\"agent\\":true}"
    if reply="\$(curl -fsS --max-time 10 -H 'Content-Type: application/json' -d "\$body" "\$ROOMCAST_SERVER/api/devices/heartbeat" 2>/dev/null)"; then
        rm -f $STATUS_FILE
    fi
    case "\$reply" in
        *'"command":"reboot"'*) logger -t roomcast-agent "reboot requested"; systemctl reboot ;;
        *'"command":"restart"'*) logger -t roomcast-agent "browser restart requested"; pkill -f -- '--kiosk' || true ;;
        *'"command":"update"'*)
            # Run the newest script from the server in its own unit, so it survives restarting this agent.
            logger -t roomcast-agent "update requested"
            printf '%s' "Bijwerken gestart…" >$STATUS_FILE
            cmd="curl -fsSL \$ROOMCAST_SERVER/kiosk/setup.sh -o /tmp/roomcast-setup.sh && bash /tmp/roomcast-setup.sh --update >/var/log/roomcast-update.log 2>&1"
            if command -v systemd-run >/dev/null; then
                systemd-run --unit="roomcast-update-\$(date +%s)" --collect bash -c "\$cmd" >/dev/null 2>&1 || true
            else
                setsid bash -c "\$cmd" >/dev/null 2>&1 &
            fi ;;
    esac
    sleep 60
done
EOF
chmod 755 /usr/local/bin/roomcast-agent
cat >/etc/systemd/system/roomcast-agent.service <<'EOF'
[Unit]
Description=RoomCast kiosk agent (remote management)
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/roomcast-agent
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

cat >/usr/local/bin/roomcast-kiosk <<EOF
#!/usr/bin/env bash
# Started on tty1 by the auto-login of the '$KIOSK_USER' user.
source $CONF
ROTATE_FLAGS=()
for _ in \$(seq 1 \$((ROTATE / 90))); do ROTATE_FLAGS+=(-r); done

# Sound always on: unmute and set every mixer control to 100%.
for card in \$(aplay -l 2>/dev/null | sed -n 's/^card \\([0-9]*\\):.*/\\1/p' | sort -u); do
    for control in Master PCM HDMI Speaker Headphone; do
        amixer -q -c "\$card" sset "\$control" 100% unmute 2>/dev/null || true
    done
done

# Wait until the RoomCast server is reachable.
until curl -fsS --max-time 3 "\$ROOMCAST_SERVER/health" >/dev/null 2>&1; do
    clear; echo "Wachten op RoomCast-server \$ROOMCAST_SERVER …"; sleep 5
done

while true; do
    cage -d "\${ROTATE_FLAGS[@]}" -- $BROWSER \\
        --kiosk --start-fullscreen --start-maximized --incognito \\
        --noerrdialogs --disable-infobars --no-first-run --no-default-browser-check \\
        --disable-translate --disable-features=Translate,TranslateUI \\
        --disable-session-crashed-bubble --disable-pinch --overscroll-history-navigation=0 \\
        --autoplay-policy=no-user-gesture-required --check-for-update-interval=31536000 \\
        --password-store=basic --ozone-platform=wayland \\
        "\$ROOMCAST_URL"
    sleep 2
done
EOF
chmod 755 /usr/local/bin/roomcast-kiosk

cat >"/home/$KIOSK_USER/.bash_profile" <<'EOF'
if [[ -z "${WAYLAND_DISPLAY:-}" && "$(tty)" == "/dev/tty1" ]]; then
    exec /usr/local/bin/roomcast-kiosk
fi
EOF
chown "$KIOSK_USER:$KIOSK_USER" "/home/$KIOSK_USER/.bash_profile"

info "Automatisch inloggen op het scherm instellen"
mkdir -p /etc/systemd/system/getty@tty1.service.d
cat >/etc/systemd/system/getty@tty1.service.d/autologin.conf <<EOF
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin $KIOSK_USER --noclear %I \$TERM
EOF
systemctl set-default multi-user.target >/dev/null
systemctl daemon-reload
systemctl enable --now roomcast-agent.service >/dev/null 2>&1 || warn "agent niet gestart"

# Keep the console from blanking (Raspberry Pi / generic kernel command line).
for cmdline in /boot/firmware/cmdline.txt /boot/cmdline.txt; do
    if [[ -f "$cmdline" ]] && ! grep -q consoleblank "$cmdline"; then
        sed -i '1 s/$/ consoleblank=0/' "$cmdline"
        break
    fi
done

if [[ "$NIGHTLY_REBOOT" == j ]]; then
    cat >/etc/cron.d/roomcast-kiosk-reboot <<'EOF'
0 4 * * * root /sbin/shutdown -r now
EOF
else
    rm -f /etc/cron.d/roomcast-kiosk-reboot
fi

if [[ $UPDATE -eq 1 ]]; then
    # Start the kiosk session again with the new launcher and agent; no reboot needed.
    report "Bijgewerkt naar versie $KIOSK_VERSION"
    systemctl restart roomcast-agent.service >/dev/null 2>&1 || true
    pkill -f -- '--kiosk' || true
    info "Kiosk bijgewerkt naar versie $KIOSK_VERSION"
    exit 0
fi

bold ""
bold "  Klaar!"
echo "  Ruimte:     $ROOM"
echo "  Scherm-URL: $URL"
echo "  Apparaat:   $DEVICE_ID (zichtbaar in het beheerportaal onder Kiosk & schermen)"
echo "  Configuratie: $CONF"
echo ""
if confirm "Nu herstarten?" j; then
    reboot
else
    echo "Herstart later met: sudo reboot"
fi
