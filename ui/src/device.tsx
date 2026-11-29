import React from 'react';
import {Box, Typography} from '@mui/material';
import {request} from './api';

const params = new URLSearchParams(window.location.search);
const StorageKey = 'roomcastDevice';
/** Screens report once a minute. */
const HEARTBEAT_MS = 60_000;

const randomId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0'))
        .join('')
        .slice(0, 20);

/**
 * The id of this screen. Kiosk devices get it in the link (&device=…) from the install script;
 * other browsers make one up and remember it per screen link, so two tabs with different
 * rooms are two screens.
 */
const deviceId = (() => {
    const fromUrl = params.get('device');
    if (fromUrl && /^[A-Za-z0-9_-]{8,64}$/.test(fromUrl)) return fromUrl;
    const screen = params.get('room') ?? `overview-${params.get('location') ?? ''}`;
    const key = `${StorageKey}:${screen}`;
    const stored = localStorage.getItem(key);
    if (stored) return stored;
    const id = randomId();
    localStorage.setItem(key, id);
    return id;
})();

const browserName = () => {
    const ua = navigator.userAgent;
    const browser = /Edg\//.test(ua)
        ? 'Edge'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Firefox\//.test(ua)
            ? 'Firefox'
            : /Safari\//.test(ua)
              ? 'Safari'
              : 'Browser';
    return `${browser} · ${deviceId.slice(0, 4)}`;
};

/** Default name: the host name of the kiosk (&name=…) or the browser. */
const defaultName = params.get('name') || browserName();

// The latest status of this screen, shown to the admin ("Connected", errors, …).
let status = '';
const listeners = new Set<() => void>();

/** Reports what is going on on this screen; the admin sees the latest message. */
export const reportStatus = (message: string) => {
    if (message === status) return;
    status = message;
    listeners.forEach((l) => l());
};

window.addEventListener('error', (e) => reportStatus(`Error: ${e.message}`.slice(0, 300)));
window.addEventListener('unhandledrejection', (e) =>
    reportStatus(`Error: ${String(e.reason)}`.slice(0, 300))
);

/**
 * Reports this screen to the server every minute and runs the commands from the admin:
 * reload the page or show its name ("identify").
 */
export const useDeviceHeartbeat = ({
    key,
    room,
    location,
    kiosk,
}: {
    key: string;
    room?: string;
    location?: string;
    kiosk: boolean;
}) => {
    const [identify, setIdentify] = React.useState<string>();
    React.useEffect(() => {
        if (!key) return;
        let active = true;
        let handle: number | undefined;
        const beat = async () => {
            window.clearTimeout(handle);
            let next = HEARTBEAT_MS;
            try {
                const result = await request<{command: string}>('api/devices/heartbeat', {
                    method: 'POST',
                    json: {
                        device: deviceId,
                        name: defaultName,
                        key,
                        room: room ?? '',
                        location: location ?? '',
                        kiosk,
                        screen: `${window.screen.width}×${window.screen.height}`,
                        message: status,
                    },
                });
                if (!active) return;
                if (result.command === 'reload') {
                    window.location.reload();
                    return;
                }
                // More commands may be waiting: ask again soon.
                if (result.command) next = 2000;
                if (result.command === 'identify') {
                    setIdentify(defaultName);
                    window.setTimeout(() => active && setIdentify(undefined), 15_000);
                }
            } catch {
                // The server is unreachable or the link was revoked; the page shows that itself.
            }
            if (active) handle = window.setTimeout(beat, next);
        };
        const onStatus = () => void beat();
        listeners.add(onStatus);
        void beat();
        return () => {
            active = false;
            listeners.delete(onStatus);
            window.clearTimeout(handle);
        };
    }, [key, room, location, kiosk]);
    return {identify, deviceId};
};

/** Big label on the screen so the admin can see which device is which. */
export const IdentifyOverlay = ({name, detail}: {name?: string; detail: string}) =>
    name ? (
        <Box
            sx={{
                position: 'fixed',
                inset: 0,
                zIndex: 2000,
                display: 'grid',
                placeItems: 'center',
                bgcolor: 'rgba(0,0,0,0.72)',
                backdropFilter: 'blur(6px)',
                animation: 'rc-identify 400ms ease both',
                '@keyframes rc-identify': {from: {opacity: 0}, to: {opacity: 1}},
            }}
        >
            <Box
                sx={{
                    textAlign: 'center',
                    color: '#fff',
                    p: '4vmin 6vmin',
                    borderRadius: '4vmin',
                    border: '0.5vmin solid #fff',
                    animation: 'rc-identify-pulse 1.2s ease-in-out infinite',
                    '@keyframes rc-identify-pulse': {
                        '0%, 100%': {boxShadow: '0 0 0 0 rgba(255,255,255,.5)'},
                        '50%': {boxShadow: '0 0 0 3vmin rgba(255,255,255,0)'},
                    },
                }}
            >
                <Typography sx={{fontSize: '10vmin', fontWeight: 800, lineHeight: 1}}>
                    {name}
                </Typography>
                <Typography sx={{fontSize: '4vmin', opacity: 0.8, mt: '2vmin'}}>
                    {detail}
                </Typography>
            </Box>
        </Box>
    ) : null;
