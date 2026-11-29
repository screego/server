import React from 'react';
import {
    Alert,
    Box,
    Button,
    Card,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import TvIcon from '@mui/icons-material/Tv';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import {useSnackbar} from 'notistack';
import {Location, MeetingRoom, request} from './api';
import {useConfirm, useError} from './adminShared';
import {TranslationKey, useI18n} from './i18n';

export interface Device {
    id: string;
    name: string;
    room: string;
    location: string;
    ip: string;
    kiosk: boolean;
    screen: string;
    userAgent: string;
    message: string;
    messageAt: string;
    lastSeen: string;
    agentSeen: string;
    kioskVersion: string;
    firstSeen: string;
    pending: string[];
}

/** Screens and kiosk agents report every minute; offline after missing two reports. */
const ONLINE_MS = 150_000;
const AGENT_MS = 150_000;

const useDevices = () => {
    const [data, setData] = React.useState<{
        devices: Device[];
        now: string;
        kioskVersion: string;
    }>();
    const reload = React.useCallback(
        () =>
            request<{devices: Device[]; now: string; kioskVersion: string}>(
                'admin/api/devices'
            ).then(setData, () => undefined),
        []
    );
    React.useEffect(() => {
        void reload();
        const handle = window.setInterval(reload, 5000);
        return () => window.clearInterval(handle);
    }, [reload]);
    return {data, reload};
};

const ago = (iso: string, now: number, locale: string) => {
    const time = Date.parse(iso);
    if (!time || time < 0) return '—';
    const seconds = Math.max(0, Math.round((now - time) / 1000));
    const rtf = new Intl.RelativeTimeFormat(locale, {numeric: 'auto'});
    if (seconds < 60) return rtf.format(-seconds, 'second');
    if (seconds < 3600) return rtf.format(-Math.round(seconds / 60), 'minute');
    if (seconds < 86400) return rtf.format(-Math.round(seconds / 3600), 'hour');
    return rtf.format(-Math.round(seconds / 86400), 'day');
};

export const DevicesPanel = ({rooms, locations}: {rooms: MeetingRoom[]; locations: Location[]}) => {
    const {t, locale} = useI18n();
    const {data, reload} = useDevices();
    const [renaming, setRenaming] = React.useState<Device>();
    const [name, setName] = React.useState('');
    const [rebooting, setRebooting] = React.useState<Device>();
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();
    const {ask, dialog} = useConfirm();

    if (!data) return null;
    const now = Date.parse(data.now) || Date.now();
    const online = (d: Device) => now - Date.parse(d.lastSeen) < ONLINE_MS;
    const agent = (d: Device) => now - Date.parse(d.agentSeen) < AGENT_MS;
    const roomOf = (d: Device) => rooms.find((r) => r.id === d.room);
    const locationOf = (d: Device) =>
        locations.find((l) => l.id === (roomOf(d)?.location ?? d.location));
    const shows = (d: Device) =>
        d.room
            ? (roomOf(d)?.name ?? d.room)
            : `${t('devices.overview')}${d.location ? ` · ${locationOf(d)?.name ?? ''}` : ''}`;

    const command = async (d: Device, cmd: string, done: TranslationKey) => {
        try {
            await request(`admin/api/devices/${encodeURIComponent(d.id)}/command`, {
                method: 'POST',
                json: {command: cmd},
            });
            enqueueSnackbar(t(done, {name: d.name || d.id}), {variant: 'success'});
            await reload();
        } catch (e) {
            showError(e);
        }
    };

    const rename = async () => {
        if (!renaming) return;
        try {
            await request(`admin/api/devices/${encodeURIComponent(renaming.id)}`, {
                method: 'PUT',
                json: {name},
            });
            setRenaming(undefined);
            await reload();
        } catch (e) {
            showError(e);
        }
    };

    const remove = async (d: Device) => {
        const ok = await ask({
            title: t('devices.removeTitle'),
            text: t('devices.removeText', {name: d.name || d.id}),
            confirm: t('devices.remove'),
        });
        if (!ok) return;
        try {
            await request(`admin/api/devices/${encodeURIComponent(d.id)}`, {method: 'DELETE'});
            await reload();
        } catch (e) {
            showError(e);
        }
    };

    const devices = [...data.devices].sort(
        (a, b) =>
            Number(online(b)) - Number(online(a)) ||
            (locationOf(a)?.name ?? '').localeCompare(locationOf(b)?.name ?? '') ||
            (a.name || a.id).localeCompare(b.name || b.id)
    );
    const onlineCount = devices.filter(online).length;
    const latest = data.kioskVersion;
    const outdated = (d: Device) => agent(d) && !!latest && d.kioskVersion !== latest;
    const toUpdate = devices.filter(outdated);

    const update = async (list: Device[]) => {
        const ok = await ask({
            title: t('devices.updateTitle', {count: list.length}),
            text: t('devices.updateText', {version: latest}),
            confirm: t('devices.update'),
            danger: false,
        });
        if (!ok) return;
        try {
            for (const d of list) {
                await request(`admin/api/devices/${encodeURIComponent(d.id)}/command`, {
                    method: 'POST',
                    json: {command: 'update'},
                });
            }
            enqueueSnackbar(t('devices.updateDone', {count: list.length}), {variant: 'success'});
            await reload();
        } catch (e) {
            showError(e);
        }
    };

    return (
        <Card sx={{p: {xs: 2, sm: 3}, mb: 3}}>
            <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5, mb: 2, flexWrap: 'wrap'}}>
                <TvIcon color="primary" />
                <Box sx={{flex: 1, minWidth: 220}}>
                    <Typography variant="h6">{t('devices.title')}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {t('devices.subtitle')}
                    </Typography>
                </Box>
                {toUpdate.length > 0 && (
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<SystemUpdateAltIcon />}
                        onClick={() => void update(toUpdate)}
                    >
                        {t('devices.updateAll', {count: toUpdate.length})}
                    </Button>
                )}
                <Chip
                    color={onlineCount ? 'success' : 'default'}
                    label={t('devices.onlineCount', {count: onlineCount, total: devices.length})}
                />
            </Box>

            {devices.length === 0 && <Alert severity="info">{t('devices.empty')}</Alert>}

            <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1}}>
                {devices.map((d) => {
                    const isOnline = online(d);
                    const hasAgent = agent(d);
                    const location = locationOf(d);
                    return (
                        <Box
                            key={d.id}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 2,
                                p: 1.5,
                                pl: 2,
                                borderRadius: 2.5,
                                border: 1,
                                borderColor: 'divider',
                                flexWrap: {xs: 'wrap', md: 'nowrap'},
                                opacity: isOnline ? 1 : 0.75,
                            }}
                        >
                            <Tooltip title={isOnline ? t('devices.online') : t('devices.offline')}>
                                <Box
                                    sx={{
                                        width: 12,
                                        height: 12,
                                        borderRadius: '50%',
                                        flexShrink: 0,
                                        bgcolor: isOnline ? 'success.main' : 'error.main',
                                        boxShadow: isOnline
                                            ? '0 0 0 4px rgba(34,197,94,.18)'
                                            : 'none',
                                    }}
                                />
                            </Tooltip>
                            <Box sx={{flex: 1, minWidth: 220}}>
                                <Box
                                    sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 1,
                                        flexWrap: 'wrap',
                                    }}
                                >
                                    <Typography sx={{fontWeight: 700}}>{d.name || d.id}</Typography>
                                    <Chip
                                        size="small"
                                        variant="outlined"
                                        label={d.kiosk ? t('devices.kiosk') : t('devices.browser')}
                                    />
                                    {d.kioskVersion && (
                                        <Chip
                                            size="small"
                                            variant="outlined"
                                            color={outdated(d) ? 'warning' : 'default'}
                                            label={
                                                outdated(d)
                                                    ? t('devices.outdated', {
                                                          version: d.kioskVersion,
                                                      })
                                                    : t('devices.version', {
                                                          version: d.kioskVersion,
                                                      })
                                            }
                                        />
                                    )}
                                    {d.pending.map((p) => (
                                        <Chip
                                            key={p}
                                            size="small"
                                            color="warning"
                                            variant="outlined"
                                            label={t('devices.pending', {
                                                command: t(`devices.cmd.${p}` as TranslationKey),
                                            })}
                                        />
                                    ))}
                                </Box>
                                <Typography variant="body2" color="text.secondary">
                                    {location ? `${location.name} · ` : ''}
                                    {shows(d)} · {d.ip}
                                    {d.screen ? ` · ${d.screen}` : ''} ·{' '}
                                    {isOnline
                                        ? t('devices.seenNow')
                                        : t('devices.lastSeen', {
                                              time: ago(d.lastSeen, now, locale),
                                          })}
                                </Typography>
                                {d.message && (
                                    <Typography variant="body2" sx={{mt: 0.25}}>
                                        <Box component="span" sx={{color: 'text.secondary'}}>
                                            {t('devices.message')}:
                                        </Box>{' '}
                                        {d.message}{' '}
                                        <Box component="span" sx={{color: 'text.secondary'}}>
                                            ({ago(d.messageAt, now, locale)})
                                        </Box>
                                    </Typography>
                                )}
                            </Box>
                            <Box sx={{display: 'flex', gap: 0.25, flexShrink: 0}}>
                                <Tooltip title={t('devices.reload')}>
                                    <span>
                                        <IconButton
                                            disabled={!isOnline}
                                            onClick={() =>
                                                void command(d, 'reload', 'devices.reloadDone')
                                            }
                                        >
                                            <RefreshIcon />
                                        </IconButton>
                                    </span>
                                </Tooltip>
                                <Tooltip title={t('devices.identify')}>
                                    <span>
                                        <IconButton
                                            disabled={!isOnline}
                                            onClick={() =>
                                                void command(d, 'identify', 'devices.identifyDone')
                                            }
                                        >
                                            <VisibilityOutlinedIcon />
                                        </IconButton>
                                    </span>
                                </Tooltip>
                                {/* Only kiosks with the RoomCast agent can restart. */}
                                {hasAgent && (
                                    <>
                                        <Tooltip title={t('devices.update')}>
                                            <IconButton
                                                color={outdated(d) ? 'warning' : 'default'}
                                                onClick={() => void update([d])}
                                            >
                                                <SystemUpdateAltIcon />
                                            </IconButton>
                                        </Tooltip>
                                        <Tooltip title={t('devices.restart')}>
                                            <span>
                                                <IconButton
                                                    onClick={() =>
                                                        void command(
                                                            d,
                                                            'restart',
                                                            'devices.restartDone'
                                                        )
                                                    }
                                                >
                                                    <RestartAltIcon />
                                                </IconButton>
                                            </span>
                                        </Tooltip>
                                        <Tooltip title={t('devices.reboot')}>
                                            <span>
                                                <IconButton onClick={() => setRebooting(d)}>
                                                    <PowerSettingsNewIcon />
                                                </IconButton>
                                            </span>
                                        </Tooltip>
                                    </>
                                )}
                                <Tooltip title={t('devices.rename')}>
                                    <IconButton
                                        onClick={() => {
                                            setName(d.name);
                                            setRenaming(d);
                                        }}
                                    >
                                        <EditOutlinedIcon />
                                    </IconButton>
                                </Tooltip>
                                <Tooltip title={t('devices.remove')}>
                                    <IconButton onClick={() => void remove(d)}>
                                        <DeleteOutlinedIcon />
                                    </IconButton>
                                </Tooltip>
                            </Box>
                        </Box>
                    );
                })}
            </Box>

            {dialog}
            <Dialog
                open={!!renaming}
                onClose={() => setRenaming(undefined)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{t('devices.rename')}</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        sx={{mt: 1}}
                        label={t('devices.name')}
                        placeholder={t('devices.namePlaceholder')}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && void rename()}
                        slotProps={{htmlInput: {maxLength: 60}}}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRenaming(undefined)}>{t('common.cancel')}</Button>
                    <Button variant="contained" startIcon={<CheckIcon />} onClick={rename}>
                        {t('common.save')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog
                open={!!rebooting}
                onClose={() => setRebooting(undefined)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{t('devices.rebootTitle')}</DialogTitle>
                <DialogContent>
                    <Typography>
                        {t('devices.rebootText', {name: rebooting?.name || rebooting?.id || ''})}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRebooting(undefined)}>{t('common.cancel')}</Button>
                    <Button
                        color="error"
                        variant="contained"
                        onClick={() => {
                            if (rebooting) void command(rebooting, 'reboot', 'devices.rebootDone');
                            setRebooting(undefined);
                        }}
                    >
                        {t('devices.reboot')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Card>
    );
};
