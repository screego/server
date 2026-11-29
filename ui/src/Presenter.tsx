import React from 'react';
import {
    alpha,
    Alert,
    Box,
    Button,
    ButtonBase,
    Card,
    FormControlLabel,
    IconButton,
    InputBase,
    Link,
    Slider,
    Switch,
    Tooltip,
    Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CastIcon from '@mui/icons-material/Cast';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import AcUnitIcon from '@mui/icons-material/AcUnit';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import GestureIcon from '@mui/icons-material/Gesture';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import TuneIcon from '@mui/icons-material/Tune';
import TvIcon from '@mui/icons-material/Tv';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import {useSnackbar} from 'notistack';
import {Branding, joinByCode, PublicRoom, roomUrl} from './api';
import {BrandLogo, useNow} from './Brand';
import {CodeEntry, CodeResult, joinError} from './CodeEntry';
import {LiveDot} from './Home';
import {LanguageSwitch, TranslationKey, useI18n} from './i18n';
import {Notice} from './message';
import {SettingDialog} from './SettingDialog';
import {loadSettings, saveSettings} from './settings';
import {brandColors, displayFont, pulse} from './theme';
import {urlWithSlash} from './url';
import {useRoom} from './useRoom';
import {Video} from './Video';
import {Annotator} from './Annotator';

const canShareScreen = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
const GRANT_SECONDS = 60;

const elapsed = (since: number, now: Date) => {
    const seconds = Math.max(0, Math.floor((now.getTime() - since) / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

const setCodeInUrl = (code?: string) => {
    const params = new URLSearchParams(window.location.search);
    if (code) params.set('code', code);
    else params.delete('code');
    window.history.replaceState(null, '', `?${params}`);
};

const CastButton = ({
    disabled,
    color,
    label,
    onClick,
    urgent,
}: {
    disabled: boolean;
    color: string;
    label: string;
    onClick: () => void;
    urgent?: boolean;
}) => (
    <Box sx={{position: 'relative', width: 220, height: 220, mx: 'auto'}}>
        {!disabled &&
            [0, 0.6, 1.2].map((delay) => (
                <Box
                    key={delay}
                    sx={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: '50%',
                        border: `2px solid ${color}`,
                        animation: `${pulse} ${urgent ? 1.4 : 3.2}s ${delay}s ease-out infinite`,
                        opacity: 0,
                    }}
                />
            ))}
        <ButtonBase
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            sx={{
                position: 'relative',
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                flexDirection: 'column',
                gap: 0.5,
                px: 3,
                color: '#fff',
                textAlign: 'center',
                background: `radial-gradient(circle at 30% 25%, ${alpha(color, 0.75)}, ${color} 70%)`,
                boxShadow: `0 30px 80px -20px ${alpha(color, 0.8)}, inset 0 1px 0 ${alpha('#ffffff', 0.35)}`,
                transition: 'transform 200ms cubic-bezier(.2,.8,.2,1), filter 200ms',
                '&:hover': {transform: 'scale(1.03)'},
                '&:active': {transform: 'scale(0.97)'},
                '&.Mui-disabled': {filter: 'grayscale(0.8) brightness(0.7)', color: '#fff'},
            }}
        >
            <CastIcon sx={{fontSize: 64}} />
            <Typography sx={{fontWeight: 700, fontSize: 17, lineHeight: 1.2}}>{label}</Typography>
        </ButtonBase>
    </Box>
);

const Header = ({branding, status}: {branding: Branding; status?: React.ReactNode}) => {
    const {t} = useI18n();
    return (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
                px: {xs: 2, md: 6},
                py: 3,
            }}
        >
            <Box sx={{display: 'flex', alignItems: 'center', gap: 1}}>
                <Tooltip title={t('common.allRooms')}>
                    <IconButton href={urlWithSlash} size="small">
                        <ArrowBackIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
                <Link href={urlWithSlash}>
                    <BrandLogo branding={branding} height={32} />
                </Link>
            </Box>
            <Box sx={{display: 'flex', alignItems: 'center', gap: 2}}>
                {status}
                <LanguageSwitch />
            </Box>
        </Box>
    );
};

const RoomTitle = ({
    room,
    overline,
    color,
}: {
    room: PublicRoom;
    overline: React.ReactNode;
    color: string;
}) => (
    <>
        <Typography variant="overline" sx={{color, mt: {xs: 2, md: 4}}}>
            {overline}
        </Typography>
        <Typography
            component="h1"
            sx={{
                fontFamily: displayFont,
                fontWeight: 800,
                fontSize: 'clamp(36px, 7vw, 76px)',
                letterSpacing: '-0.045em',
                lineHeight: 1,
                mb: {xs: 5, md: 7},
                maxWidth: 900,
            }}
        >
            {room.name}
        </Typography>
    </>
);

/** Asks for the room code before a presenter can join. */
const CodeGate = ({
    room,
    branding,
    message,
    onCode,
}: {
    room: PublicRoom;
    branding: Branding;
    message?: string;
    onCode: (code: string) => void;
}) => {
    const {t} = useI18n();
    const c = brandColors(branding);
    const submit = async (code: string): Promise<CodeResult> => {
        try {
            const result = await joinByCode(code);
            if (result.id !== room.id) {
                window.location.href = roomUrl(result.id, 'share', result.code);
                return 'ok';
            }
            onCode(result.code);
            return 'ok';
        } catch (e) {
            return joinError(e);
        }
    };
    return (
        <Box sx={{minHeight: '100%', display: 'flex', flexDirection: 'column'}}>
            <Header branding={branding} />
            <Box
                sx={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    px: 2,
                    pb: 6,
                }}
            >
                <RoomTitle room={room} overline={t('present.in')} color={c.primary} />
                {message && (
                    <Alert
                        severity="info"
                        sx={{mb: 4, maxWidth: 520, textAlign: 'left', borderRadius: 4}}
                    >
                        {message}
                    </Alert>
                )}
                <CodeEntry
                    accent={c.primary}
                    onSubmit={submit}
                    hint={t('present.enterCode', {room: room.name})}
                />
            </Box>
        </Box>
    );
};

export const Presenter = ({room, branding}: {room: PublicRoom; branding: Branding}) => {
    const {t} = useI18n();
    const [code, setCode] = React.useState(
        () => new URLSearchParams(window.location.search).get('code') ?? ''
    );
    const [gateMessage, setGateMessage] = React.useState<string>();

    React.useEffect(() => {
        document.title = `${room.name} · ${t('home.present')}`;
    }, [room.name, t]);

    if (!code) {
        return (
            <CodeGate
                room={room}
                branding={branding}
                message={gateMessage}
                onCode={(c) => {
                    setCodeInUrl(c);
                    setGateMessage(undefined);
                    setCode(c);
                }}
            />
        );
    }
    return (
        <PresenterSession
            key={code}
            room={room}
            branding={branding}
            code={code}
            onDenied={(reason) => {
                setCodeInUrl(undefined);
                setGateMessage(
                    reason === 'session ended'
                        ? t('present.sessionEnded')
                        : reason === 'too many attempts'
                          ? t('code.tooMany')
                          : reason?.startsWith('network:')
                            ? t('code.network', {location: reason.slice(8) || '—'})
                            : t('present.invalidCode')
                );
                setCode('');
            }}
        />
    );
};

const PresenterSession = ({
    room,
    branding,
    code,
    onDenied,
}: {
    room: PublicRoom;
    branding: Branding;
    code: string;
    onDenied: (reason?: string) => void;
}) => {
    const {t} = useI18n();
    const {enqueueSnackbar} = useSnackbar();
    const onNotice = React.useCallback(
        (notice: Notice) =>
            enqueueSnackbar(
                t(`notice.${notice.key}` as TranslationKey, {name: notice.name ?? ''}),
                {
                    variant: notice.level === 'warning' ? 'warning' : notice.level,
                }
            ),
        [enqueueSnackbar, t]
    );
    const onShareError = React.useCallback(
        (error: string) =>
            enqueueSnackbar(
                error === 'unsupported'
                    ? t('present.browserUnsupported')
                    : t('present.shareError', {error}),
                {variant: 'error'}
            ),
        [enqueueSnackbar, t]
    );
    const {state, share, stopShare, setName, send, pause} = useRoom(room.id, 'share', {
        secret: code,
        onNotice,
        onShareError,
    });
    const [name, setNameInput] = React.useState(() => loadSettings().name ?? '');
    const [settingsOpen, setSettingsOpen] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [since, setSince] = React.useState<number>();
    const [grantedAt, setGrantedAt] = React.useState<number>();
    const [annotating, setAnnotating] = React.useState(false);
    const now = useNow();
    const c = brandColors(branding);

    React.useEffect(() => {
        if (state.status === 'denied') onDenied(state.error);
    }, [state.status, state.error, onDenied]);

    const info = state.info;
    const me = info?.users.find((u) => u.you);
    const live = !!state.hostStream;
    const connected = state.status === 'connected';
    const displays = info?.users.filter((u) => u.role === 'view').length ?? 0;
    const maxStreams = info?.maxStreams ?? 4;
    const streaming = info?.users.filter((u) => u.streaming).length ?? 0;
    const queue = info?.queue ?? [];
    const myEntry = queue.find((q) => q.id === me?.id);
    const granted = !!myEntry?.granted;
    const reserved = queue.filter((q) => q.granted).length;
    const full =
        !live && !granted && (streaming + reserved >= maxStreams || queue.some((q) => !q.granted));
    const waiting = queue.filter((q) => !q.granted);
    const display = info?.display ?? {volume: 100, muted: false};
    const spotlightMine = !!me && display.spotlight === me.id;
    const paused = me?.paused;

    // PowerPoint-like shortcuts while sharing: B = black screen, F = freeze; again to continue.
    React.useEffect(() => {
        if (!live) return;
        const onKey = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea')) return;
            const key = e.key.toLowerCase();
            if (key !== 'b' && key !== 'f') return;
            const mode = key === 'b' ? 'black' : 'freeze';
            pause(paused === mode ? '' : mode);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [live, paused, pause]);

    React.useEffect(() => {
        setSince(live ? Date.now() : undefined);
        if (!live) setAnnotating(false);
    }, [live]);
    React.useEffect(() => {
        setGrantedAt(granted ? Date.now() : undefined);
        if (granted) {
            const original = document.title;
            document.title = `🔔 ${t('queue.yourTurn')}`;
            return () => {
                document.title = original;
            };
        }
    }, [granted, t]);

    const saveName = () => {
        const trimmed = name.trim();
        saveSettings({...loadSettings(), name: trimmed || undefined});
        if (trimmed) setName(trimmed);
    };

    const start = async () => {
        setBusy(true);
        saveName();
        await share();
        setBusy(false);
    };

    const remaining = grantedAt
        ? Math.min(
              GRANT_SECONDS,
              Math.max(0, GRANT_SECONDS - Math.floor((now.getTime() - grantedAt) / 1000))
          )
        : 0;

    const status = (
        <Box sx={{display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary'}}>
            {connected ? (
                <LiveDot color="#22c55e" size={8} />
            ) : (
                <Box sx={{width: 8, height: 8, borderRadius: '50%', bgcolor: 'text.disabled'}} />
            )}
            <Typography
                variant="caption"
                sx={{fontWeight: 600, display: {xs: 'none', sm: 'block'}}}
            >
                {connected
                    ? t('present.connected')
                    : state.error
                      ? t('present.reconnecting')
                      : t('present.connecting')}
            </Typography>
        </Box>
    );

    let main: React.ReactNode;
    if (!canShareScreen) {
        main = (
            <Alert severity="info" sx={{maxWidth: 480, textAlign: 'left', borderRadius: 4}}>
                {t('present.unsupported')}
                {'share' in navigator && (
                    <Button
                        size="small"
                        sx={{mt: 1.5, display: 'flex'}}
                        variant="outlined"
                        onClick={() =>
                            void navigator
                                .share({title: room.name, url: roomUrl(room.id, 'share', code)})
                                .catch(() => undefined)
                        }
                    >
                        {t('present.sendLink')}
                    </Button>
                )}
            </Alert>
        );
    } else if (live && state.hostStream) {
        main = (
            <Box sx={{width: '100%', maxWidth: 620, display: 'grid', gap: 3}}>
                <Box
                    sx={{
                        borderRadius: '22px',
                        overflow: 'hidden',
                        border: '2px solid',
                        borderColor: 'error.main',
                        bgcolor: '#000',
                        boxShadow: '0 30px 80px -30px rgba(239,68,68,0.6)',
                        position: 'relative',
                    }}
                >
                    {paused && (
                        <Box
                            sx={{
                                position: 'absolute',
                                inset: 0,
                                zIndex: 1,
                                display: 'grid',
                                placeItems: 'center',
                                textAlign: 'center',
                                p: 2,
                                bgcolor: 'rgba(0,0,0,0.72)',
                                color: '#fff',
                            }}
                        >
                            <Box>
                                {paused === 'black' ? (
                                    <DarkModeOutlinedIcon sx={{fontSize: 40, mb: 1}} />
                                ) : (
                                    <AcUnitIcon sx={{fontSize: 40, mb: 1}} />
                                )}
                                <Typography sx={{fontWeight: 700}}>
                                    {paused === 'black'
                                        ? t('pause.blackActive')
                                        : t('pause.freezeActive')}
                                </Typography>
                                <Typography variant="body2" sx={{opacity: 0.8}}>
                                    {t('pause.private')}
                                </Typography>
                            </Box>
                        </Box>
                    )}
                    <Video
                        src={state.hostStream}
                        style={{
                            width: '100%',
                            display: 'block',
                            maxHeight: 320,
                            objectFit: 'contain',
                        }}
                    />
                </Box>
                <Box sx={{display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap'}}>
                    <Button
                        size="large"
                        color="error"
                        variant="contained"
                        startIcon={<StopRoundedIcon />}
                        onClick={stopShare}
                    >
                        {t('present.stop')}
                    </Button>
                    <Button
                        size="large"
                        variant="outlined"
                        startIcon={<GestureIcon />}
                        onClick={() => setAnnotating(true)}
                        disabled={!!paused}
                    >
                        {t('annotate.open')}
                    </Button>
                </Box>
                <Box sx={{display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap'}}>
                    {paused ? (
                        <Button
                            variant="contained"
                            color="success"
                            startIcon={<PlayArrowRoundedIcon />}
                            onClick={() => pause('')}
                        >
                            {t('pause.resume')}
                        </Button>
                    ) : (
                        <>
                            <Tooltip title={t('pause.freezeHelp')}>
                                <Button
                                    variant="outlined"
                                    startIcon={<AcUnitIcon />}
                                    onClick={() => pause('freeze')}
                                >
                                    {t('pause.freeze')}
                                </Button>
                            </Tooltip>
                            <Tooltip title={t('pause.blackHelp')}>
                                <Button
                                    variant="outlined"
                                    startIcon={<DarkModeOutlinedIcon />}
                                    onClick={() => pause('black')}
                                >
                                    {t('pause.black')}
                                </Button>
                            </Tooltip>
                        </>
                    )}
                </Box>
                <Annotator
                    stream={state.hostStream}
                    open={annotating}
                    onClose={() => setAnnotating(false)}
                    send={(op) => send({type: 'annotate', payload: op})}
                />

                {waiting.map((entry) => (
                    <Card
                        key={entry.id}
                        sx={{
                            p: 2,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2,
                            textAlign: 'left',
                            borderColor: 'warning.main',
                        }}
                    >
                        <HourglassTopIcon color="warning" />
                        <Typography sx={{flex: 1, fontWeight: 600}}>
                            {t('queue.waiting', {name: entry.name})}
                        </Typography>
                        <Button
                            size="small"
                            onClick={() => send({type: 'declinerequest', payload: {id: entry.id}})}
                        >
                            {t('queue.decline')}
                        </Button>
                        <Button
                            size="small"
                            variant="contained"
                            onClick={() => send({type: 'handover', payload: {id: entry.id}})}
                        >
                            {t('queue.handover')}
                        </Button>
                    </Card>
                ))}

                <Card sx={{p: 2.5, textAlign: 'left'}}>
                    <Typography variant="overline" color="text.secondary">
                        {t('control.title')}
                    </Typography>
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5, mt: 0.5}}>
                        <Tooltip title={display.muted ? t('control.unmute') : t('control.mute')}>
                            <IconButton
                                onClick={() =>
                                    send({type: 'displaycontrol', payload: {muted: !display.muted}})
                                }
                            >
                                {display.muted ? <VolumeOffIcon /> : <VolumeUpIcon />}
                            </IconButton>
                        </Tooltip>
                        <Slider
                            aria-label={t('control.volume')}
                            value={display.muted ? 0 : display.volume}
                            min={0}
                            max={100}
                            onChange={(_, v) =>
                                send({
                                    type: 'displaycontrol',
                                    payload: {volume: v as number, muted: false},
                                })
                            }
                            sx={{flex: 1}}
                        />
                        <Typography
                            variant="body2"
                            sx={{width: 40, textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}
                        >
                            {display.muted ? 0 : display.volume}%
                        </Typography>
                    </Box>
                    {streaming > 1 && (
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={spotlightMine}
                                    onChange={(_, checked) =>
                                        send({
                                            type: 'displaycontrol',
                                            payload: {spotlight: checked && me ? me.id : ''},
                                        })
                                    }
                                />
                            }
                            label={t('control.spotlight')}
                        />
                    )}
                </Card>
            </Box>
        );
    } else if (granted) {
        main = (
            <>
                <CastButton
                    urgent
                    disabled={!connected || busy}
                    color="#22c55e"
                    label={t('present.share')}
                    onClick={start}
                />
                <Typography sx={{mt: 4, fontWeight: 700, fontSize: 20}}>
                    {t('queue.yourTurn')}
                </Typography>
                <Typography color="text.secondary">
                    {t('queue.reserved', {s: remaining})}
                </Typography>
            </>
        );
    } else if (myEntry) {
        main = (
            <Card sx={{p: 4, maxWidth: 460, display: 'grid', gap: 2, justifyItems: 'center'}}>
                <HourglassTopIcon sx={{fontSize: 48, color: 'warning.main'}} />
                <Typography sx={{fontWeight: 600}}>
                    {t('queue.position', {n: myEntry.position ?? 1})}
                </Typography>
                <Button onClick={() => send({type: 'cancelrequest', payload: {}})}>
                    {t('queue.cancel')}
                </Button>
            </Card>
        );
    } else if (full) {
        main = (
            <Card sx={{p: 4, maxWidth: 460, display: 'grid', gap: 2, justifyItems: 'center'}}>
                <TvIcon sx={{fontSize: 48, color: 'text.secondary'}} />
                <Typography sx={{fontWeight: 600}}>{t('queue.full', {max: maxStreams})}</Typography>
                <Button
                    variant="contained"
                    size="large"
                    onClick={() => send({type: 'requestshare', payload: {}})}
                >
                    {t('queue.request')}
                </Button>
            </Card>
        );
    } else {
        main = (
            <CastButton
                disabled={!connected || busy}
                color={c.primary}
                label={t('present.share')}
                onClick={start}
            />
        );
    }

    return (
        <Box sx={{minHeight: '100%', display: 'flex', flexDirection: 'column'}}>
            <Header branding={branding} status={status} />
            <Box
                sx={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    px: 2,
                    pb: 6,
                }}
            >
                <RoomTitle
                    room={room}
                    color={live ? '#ef4444' : c.primary}
                    overline={
                        live
                            ? `● ${t('present.live')} · ${since ? elapsed(since, now) : '00:00'}`
                            : t('present.in')
                    }
                />
                {main}

                {canShareScreen && (
                    <>
                        <Box
                            sx={{
                                mt: 5,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                pl: 2.5,
                                pr: 1,
                                py: 0.75,
                                borderRadius: 999,
                                border: 1,
                                borderColor: 'divider',
                                bgcolor: 'background.paper',
                                width: '100%',
                                maxWidth: 420,
                            }}
                        >
                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{whiteSpace: 'nowrap'}}
                            >
                                {t('present.name')}
                            </Typography>
                            <InputBase
                                value={name}
                                onChange={(e) => setNameInput(e.target.value)}
                                onBlur={saveName}
                                onKeyDown={(e) =>
                                    e.key === 'Enter' && (e.target as HTMLInputElement).blur()
                                }
                                placeholder={t('present.namePlaceholder')}
                                sx={{flex: 1, fontWeight: 600}}
                                inputProps={{maxLength: 40, 'aria-label': t('present.name')}}
                            />
                            <Tooltip title={t('present.quality')}>
                                <IconButton size="small" onClick={() => setSettingsOpen(true)}>
                                    <TuneIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        </Box>
                        <Box
                            sx={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent: 'center',
                                gap: 3,
                                mt: 2.5,
                            }}
                        >
                            <Box
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1,
                                    color: displays ? 'success.main' : 'text.secondary',
                                }}
                            >
                                <TvIcon fontSize="small" />
                                <Typography variant="body2" sx={{fontWeight: 600}}>
                                    {displays === 0
                                        ? t('present.displays.none')
                                        : displays === 1
                                          ? t('present.displays.one')
                                          : t('present.displays.many', {count: displays})}
                                </Typography>
                            </Box>
                            {info && (
                                <Typography
                                    variant="body2"
                                    color="text.secondary"
                                    sx={{fontWeight: 600}}
                                >
                                    {t('queue.slots', {used: streaming, max: maxStreams})}
                                </Typography>
                            )}
                        </Box>
                    </>
                )}
            </Box>

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{textAlign: 'center', pb: 3, px: 2}}
            >
                {t('present.footer')}
            </Typography>
            <SettingDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </Box>
    );
};
