import React from 'react';
import {Box, IconButton, Tooltip, Typography} from '@mui/material';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import {Branding, PublicRoom} from './api';
import {LiveDot} from './Home';
import {useI18n} from './i18n';
import {FitToViewport, IdleScreen} from './IdleScreen';
import {AnnotationCanvas, Stroke, useAnnotationStore} from './annotate';
import {PauseMode} from './message';
import {IdentifyOverlay, reportStatus, useDeviceHeartbeat} from './device';
import {brandColors} from './theme';
import {ClientStream, useRoom} from './useRoom';
import {useAgenda, useWidgets} from './widgets';

const params = new URLSearchParams(window.location.search);
/** Set by the display so the video can report blocked sound in the display language. */
let soundBlockedMessage = 'Sound blocked by the browser';
/** Kiosk devices open the display with &kiosk=1: no controls and no cursor. */
const kiosk = params.get('kiosk') === '1';
const displayKey = params.get('key') ?? '';
const EASE = 'cubic-bezier(.2,.8,.2,1)';

const useWakeLock = () => {
    React.useEffect(() => {
        let lock: WakeLockSentinel | undefined;
        const request = () => {
            if (document.visibilityState === 'visible' && 'wakeLock' in navigator) {
                navigator.wakeLock
                    .request('screen')
                    .then((l) => (lock = l))
                    .catch(() => undefined);
            }
        };
        request();
        document.addEventListener('visibilitychange', request);
        return () => {
            document.removeEventListener('visibilitychange', request);
            void lock?.release();
        };
    }, []);
};

const usePointerActive = (timeout = 2500): boolean => {
    const [active, setActive] = React.useState(false);
    React.useEffect(() => {
        if (kiosk) return;
        let handle: number | undefined;
        const onMove = () => {
            setActive(true);
            window.clearTimeout(handle);
            handle = window.setTimeout(() => setActive(false), timeout);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchstart', onMove);
        return () => {
            window.clearTimeout(handle);
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('touchstart', onMove);
        };
    }, [timeout]);
    return active;
};

const useLandscape = () => {
    const [landscape, setLandscape] = React.useState(window.innerWidth >= window.innerHeight);
    React.useEffect(() => {
        const update = () => setLandscape(window.innerWidth >= window.innerHeight);
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    return landscape;
};

const toggleFullscreen = () => {
    if (document.fullscreenElement) {
        void document.exitFullscreen();
    } else {
        void document.documentElement.requestFullscreen?.();
    }
};

const StreamVideo = ({
    stream,
    muted,
    volume,
    onElement,
}: {
    stream: MediaStream;
    muted: boolean;
    volume: number;
    onElement: (element: HTMLVideoElement | null) => void;
}) => {
    const [element, setElementState] = React.useState<HTMLVideoElement | null>(null);
    const setElement = (el: HTMLVideoElement | null) => {
        setElementState(el);
        onElement(el);
    };
    const [playing, setPlaying] = React.useState(false);
    React.useEffect(() => {
        if (!element) return;
        element.srcObject = stream;
        element.play().catch(() => {
            // Autoplay with sound can be blocked outside kiosk mode; fall back to muted.
            reportStatus(soundBlockedMessage);
            element.muted = true;
            void element.play().catch(() => undefined);
        });
    }, [element, stream]);
    React.useEffect(() => {
        if (element) {
            element.muted = muted;
            element.volume = volume;
        }
    }, [element, muted, volume]);
    return (
        <Box
            component="video"
            ref={setElement}
            playsInline
            onPlaying={() => setPlaying(true)}
            sx={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                opacity: playing ? 1 : 0,
                transition: `opacity 500ms ${EASE}`,
            }}
        />
    );
};

/** 1 → full screen, 2 → side by side (or stacked in portrait), 3-4 → 2x2. */
const gridFor = (n: number, landscape: boolean) => {
    if (n <= 1) return {cols: 1, rows: 1};
    if (n === 2) return landscape ? {cols: 2, rows: 1} : {cols: 1, rows: 2};
    const cols = Math.ceil(Math.sqrt(n));
    return {cols, rows: Math.ceil(n / cols)};
};

const Pill = ({children, live}: React.PropsWithChildren<{live?: boolean}>) => (
    <Box
        sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.75,
            py: 0.75,
            borderRadius: 999,
            bgcolor: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(8px)',
            color: '#fff',
            width: 'fit-content',
            animation: `rc-tile-in 400ms ${EASE} both`,
        }}
    >
        {live && <LiveDot color="#ef4444" size={8} />}
        <Typography variant="body2" sx={{fontWeight: 650}}>
            {children}
        </Typography>
    </Box>
);

const StreamTile = ({
    stream,
    name,
    single,
    muted,
    volume,
    strokes,
    paused,
    onClick,
}: {
    stream: ClientStream;
    name: string;
    single: boolean;
    muted: boolean;
    volume: number;
    strokes: React.RefObject<Stroke[]>;
    paused?: PauseMode;
    onClick?: () => void;
}) => {
    const {t} = useI18n();
    const [video, setVideo] = React.useState<HTMLVideoElement | null>(null);
    const [still, setStill] = React.useState<string>();
    // Freeze: keep the last picture. Taken when the pause starts, before the presenter stops sending.
    React.useEffect(() => {
        if (paused !== 'freeze' || !video || !video.videoWidth) {
            setStill(undefined);
            return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')?.drawImage(video, 0, 0);
        setStill(canvas.toDataURL('image/jpeg', 0.92));
    }, [paused, video]);
    return (
        <Box
            onClick={onClick}
            sx={{
                position: 'relative',
                minWidth: 0,
                minHeight: 0,
                bgcolor: single ? '#000' : '#0d0d0f',
                borderRadius: single ? 0 : '16px',
                boxShadow: single ? 'none' : '0 0 0 1px rgba(255,255,255,0.06)',
                overflow: 'hidden',
                cursor: onClick ? 'pointer' : 'default',
                animation: `rc-tile-in 450ms ${EASE} both`,
                '@keyframes rc-tile-in': {
                    from: {opacity: 0, transform: 'scale(0.96)'},
                    to: {opacity: 1, transform: 'none'},
                },
            }}
        >
            <StreamVideo
                stream={stream.stream}
                muted={muted || !!paused}
                volume={volume}
                onElement={setVideo}
            />

            {still && (
                <Box
                    component="img"
                    src={still}
                    alt=""
                    sx={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                    }}
                />
            )}

            {paused === 'black' && (
                <Box
                    sx={{
                        position: 'absolute',

                        inset: 0,

                        bgcolor: '#000',

                        display: 'grid',

                        placeItems: 'center',
                    }}
                >
                    <Pill>{t('pause.display')}</Pill>
                </Box>
            )}
            <AnnotationCanvas strokes={strokes} video={video} />
            {!single && (
                <Box sx={{position: 'absolute', left: 14, bottom: 14}}>
                    <Pill live>{name}</Pill>
                </Box>
            )}
        </Box>
    );
};

const InvalidLink = ({branding}: {branding: Branding}) => {
    const {t} = useI18n();
    const c = brandColors(branding);
    return (
        <Box
            sx={{
                position: 'fixed',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                bgcolor: c.background,
                p: 4,
                textAlign: 'center',
            }}
        >
            <Box>
                <LinkOffIcon sx={{fontSize: 64, color: c.muted, mb: 2}} />
                <Typography variant="h4" sx={{mb: 1}}>
                    {t('display.invalidLink.title')}
                </Typography>
                <Typography color="text.secondary">{t('display.invalidLink.text')}</Typography>
            </Box>
        </Box>
    );
};

export const Display = ({room, branding}: {room: PublicRoom; branding: Branding}) => {
    const {t} = useI18n();
    const annotations = useAnnotationStore();
    const {state} = useRoom(room.id, 'view', {
        secret: displayKey,
        onAnnotation: annotations.apply,
    });
    const agenda = useAgenda(room.id, room.hasCalendar);
    const widgets = useWidgets(room.id);
    const active = usePointerActive();
    const landscape = useLandscape();
    const [focus, setFocus] = React.useState<string>();
    const [fullscreen, setFullscreen] = React.useState(!!document.fullscreenElement);
    const c = brandColors(branding);
    useWakeLock();
    const {identify} = useDeviceHeartbeat({key: displayKey, room: room.id, kiosk});
    soundBlockedMessage = t('device.status.soundBlocked');

    React.useEffect(() => {
        const onChange = () => setFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', onChange);
        return () => document.removeEventListener('fullscreenchange', onChange);
    }, []);

    React.useEffect(() => {
        document.title = room.name;
    }, [room.name]);

    // What the admin sees as the latest message of this screen.
    const streamCount = state.clientStreams.length;
    React.useEffect(() => {
        if (state.status === 'denied') reportStatus(t('device.status.denied'));
        else if (state.status === 'disconnected') reportStatus(t('device.status.disconnected'));
        else if (state.status === 'connected')
            reportStatus(
                streamCount
                    ? t('device.status.showing', {count: streamCount})
                    : t('device.status.idle')
            );
    }, [state.status, streamCount, t]);

    if (state.status === 'denied') {
        return <InvalidLink branding={branding} />;
    }

    const info = state.info;
    const display = info?.display ?? {volume: 100, muted: false};
    const streams = state.clientStreams;
    const nameOf = (peerId: string) =>
        info?.users.find(({id}) => id === peerId)?.name ?? t('display.presenter');

    // A presenter can put their screen in the spotlight; otherwise a click on a tile focuses it.
    const spotlight = streams.find(({peer_id}) => peer_id === display.spotlight);
    const focused = spotlight ?? streams.find(({id}) => id === focus);
    const visible = focused ? [focused] : streams;
    const {cols, rows} = gridFor(visible.length, landscape);
    const live = streams.length > 0;
    annotations.prune(streams.map(({peer_id}) => peer_id));
    const waiting = (info?.queue ?? []).map((q) => q.name);

    const statusPill =
        state.status === 'connected' ? undefined : (
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 2.5,
                    py: 1.25,
                    borderRadius: 999,
                    bgcolor: 'rgba(0,0,0,0.45)',
                    color: '#fff',
                }}
            >
                <Box sx={{width: 12, height: 12, borderRadius: '50%', bgcolor: '#f59e0b'}} />
                <Typography sx={{fontSize: 22, fontWeight: 600}}>
                    {t('display.connecting')}
                </Typography>
            </Box>
        );

    return (
        <Box
            sx={{
                position: 'fixed',
                inset: 0,
                bgcolor: live ? '#000' : c.background,
                cursor: active ? 'default' : 'none',
                transition: `background-color 600ms ${EASE}`,
            }}
        >
            <Box
                sx={{
                    position: 'absolute',
                    inset: 0,
                    opacity: live ? 0 : 1,
                    transition: `opacity 600ms ${EASE}`,
                    pointerEvents: live ? 'none' : 'auto',
                }}
            >
                <FitToViewport background={c.background}>
                    <IdleScreen
                        room={room}
                        code={info?.code}
                        branding={branding}
                        agenda={agenda}
                        widgets={widgets}
                        footer={statusPill}
                    />
                </FitToViewport>
            </Box>

            {live && (
                <Box
                    sx={{
                        position: 'absolute',
                        inset: 0,
                        display: 'grid',
                        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                        gap: visible.length > 1 ? 1.5 : 0,
                        p: visible.length > 1 ? 1.5 : 0,
                    }}
                >
                    {visible.map((s) => (
                        <StreamTile
                            key={s.id}
                            stream={s}
                            name={nameOf(s.peer_id)}
                            single={visible.length === 1}
                            muted={display.muted}
                            volume={display.volume / 100}
                            strokes={annotations.refFor(s.peer_id)}
                            paused={info?.users.find(({id}) => id === s.peer_id)?.paused}
                            onClick={
                                kiosk || spotlight || streams.length < 2
                                    ? undefined
                                    : () => setFocus(focused ? undefined : s.id)
                            }
                        />
                    ))}
                </Box>
            )}

            {live && visible.length === 1 && (
                <Box
                    sx={{
                        position: 'absolute',
                        top: 20,
                        left: 20,
                        opacity: active || kiosk ? 1 : 0,
                        transition: `opacity 400ms ${EASE}`,
                    }}
                >
                    <Pill live>
                        {nameOf(visible[0].peer_id)}
                        {streams.length > 1 &&
                            !spotlight &&
                            ` · ${t('display.presentations', {count: streams.length})}`}
                    </Pill>
                </Box>
            )}

            {live && waiting.length > 0 && (
                <Box sx={{position: 'absolute', left: 20, bottom: 20}}>
                    <Pill>⏳ {t('display.waiting', {names: waiting.join(', ')})}</Pill>
                </Box>
            )}

            <IdentifyOverlay name={identify} detail={room.name} />

            {!kiosk && (
                <Box
                    sx={{
                        position: 'absolute',
                        right: 20,
                        bottom: 20,
                        borderRadius: 999,
                        bgcolor: 'rgba(0,0,0,0.6)',
                        backdropFilter: 'blur(10px)',
                        opacity: active ? 1 : 0,
                        transform: active ? 'none' : 'translateY(8px)',
                        transition: `opacity 300ms ${EASE}, transform 300ms ${EASE}`,
                        pointerEvents: active ? 'auto' : 'none',
                    }}
                >
                    <Tooltip
                        title={fullscreen ? t('display.exitFullscreen') : t('display.fullscreen')}
                    >
                        <IconButton onClick={toggleFullscreen} sx={{color: '#fff'}}>
                            {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
                        </IconButton>
                    </Tooltip>
                </Box>
            )}
        </Box>
    );
};
