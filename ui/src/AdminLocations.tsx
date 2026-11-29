import React from 'react';
import {
    Alert,
    Box,
    Button,
    Card,
    Chip,
    CircularProgress,
    Collapse,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    IconButton,
    Link,
    MenuItem,
    Switch,
    Tab,
    Tabs,
    TextField,
    Tooltip,
    Theme,
    Typography,
    useMediaQuery,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ApartmentIcon from '@mui/icons-material/Apartment';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DashboardIcon from '@mui/icons-material/SpaceDashboard';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EventIcon from '@mui/icons-material/Event';
import LanIcon from '@mui/icons-material/Lan';
import LinkIcon from '@mui/icons-material/Link';
import NewspaperIcon from '@mui/icons-material/Newspaper';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PublicIcon from '@mui/icons-material/Public';
import WbSunnyIcon from '@mui/icons-material/WbSunny';
import {useSnackbar} from 'notistack';
import {Location, locationUrl, MeetingRoom, overviewUrl, presentHost, request} from './api';
import {
    CalendarHelp,
    PlaceSearch,
    Refresh,
    SectionHeader,
    useCanManageAll,
    useCopy,
    useError,
} from './adminShared';
import {useI18n} from './i18n';

/** The admin panel loads the full locations (with networks) itself. */
export const useAdminLocations = () => {
    const [locations, setLocations] = React.useState<Location[]>([]);
    const reload = React.useCallback(
        () => request<Location[]>('admin/api/locations').then(setLocations),
        []
    );
    React.useEffect(() => {
        void reload();
    }, [reload]);
    return {locations, reload};
};

const emptyLocation: Location = {
    id: '',
    name: '',
    networks: [],
    weather: {place: '', latitude: 0, longitude: 0},
    news: {enabled: false, siteUrl: '', maxItems: 3},
};

type Calendars = Record<string, {calendar: string; hideTitles: boolean}>;

/** Which part of a location to open: general, weather, news or calendars. */
export type LocationSection = 0 | 1 | 2 | 3;

const LocationDialog = ({
    location,
    rooms,
    section = 0,
    onClose,
    onSaved,
}: {
    location: Location;
    rooms: MeetingRoom[];
    section?: LocationSection;
    onClose: () => void;
    onSaved: () => void;
}) => {
    const {t} = useI18n();
    const [tab, setTab] = React.useState<number>(section);
    const phone = useMediaQuery((theme: Theme) => theme.breakpoints.down('sm'));
    const [name, setName] = React.useState(location.name);
    const [networks, setNetworks] = React.useState(location.networks.join('\n'));
    const [weather, setWeather] = React.useState(location.weather);
    const [news, setNews] = React.useState(location.news ?? emptyLocation.news);
    const inLocation = rooms.filter((r) => r.location === location.id);
    const [calendars, setCalendars] = React.useState<Calendars>(() =>
        Object.fromEntries(
            inLocation.map((r) => [r.id, {calendar: r.calendar, hideTitles: r.hideTitles}])
        )
    );
    const [help, setHelp] = React.useState(false);
    const [ip, setIp] = React.useState<string>();
    const [microsoft, setMicrosoft] = React.useState<boolean>();
    const [testing, setTesting] = React.useState(false);
    const [testResult, setTestResult] = React.useState<{ok: boolean; text: string}>();
    const [saving, setSaving] = React.useState(false);
    const showError = useError();

    React.useEffect(() => {
        request<{ip: string}>('admin/api/whoami').then(
            (r) => setIp(r.ip),
            () => undefined
        );
        request<{sharepoint: {hasSecret: boolean; tenantId: string; clientId: string}}>(
            'admin/api/integrations'
        ).then(
            (r) =>
                setMicrosoft(
                    r.sharepoint.hasSecret && !!r.sharepoint.tenantId && !!r.sharepoint.clientId
                ),
            () => setMicrosoft(false)
        );
    }, []);

    const lines = networks
        .split(/[\n,]/)
        .map((l) => l.trim())
        .filter(Boolean);

    const save = async () => {
        setSaving(true);
        try {
            const json = {name, networks: lines, weather, news};
            if (location.id) {
                await request(`admin/api/locations/${encodeURIComponent(location.id)}`, {
                    method: 'PUT',
                    json,
                });
            } else {
                await request('admin/api/locations', {method: 'POST', json});
            }
            // Calendars of the rooms in this location that changed.
            for (const room of inLocation) {
                const next = calendars[room.id];
                if (
                    next &&
                    (next.calendar !== room.calendar || next.hideTitles !== room.hideTitles)
                ) {
                    await request(`admin/api/rooms/${encodeURIComponent(room.id)}/calendar`, {
                        method: 'PUT',
                        json: next,
                    });
                }
            }
            onSaved();
        } catch (e) {
            showError(e);
        } finally {
            setSaving(false);
        }
    };

    const testNews = async () => {
        setTesting(true);
        setTestResult(undefined);
        try {
            const result = await request<{count: number}>(
                'admin/api/integrations/sharepoint/test',
                {method: 'POST', json: {siteUrl: news.siteUrl}}
            );
            setTestResult({ok: true, text: t('sharepoint.testOk', {count: result.count})});
        } catch (e) {
            setTestResult({ok: false, text: e instanceof Error ? e.message : String(e)});
        } finally {
            setTesting(false);
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="md" fullWidth fullScreen={phone}>
            <DialogTitle sx={{pb: 0}}>
                {location.id ? t('locations.editNamed', {name: location.name}) : t('locations.add')}
            </DialogTitle>
            <Box sx={{px: 3, borderBottom: 1, borderColor: 'divider'}}>
                <Tabs
                    value={tab}
                    onChange={(_, v) => setTab(v)}
                    variant={phone ? 'fullWidth' : 'scrollable'}
                    scrollButtons={false}
                    sx={{my: 1.5}}
                >
                    <Tab
                        icon={<LanIcon />}
                        iconPosition="start"
                        label={phone ? undefined : t('locations.tab.general')}
                        aria-label={t('locations.tab.general')}
                    />
                    <Tab
                        icon={<WbSunnyIcon />}
                        iconPosition="start"
                        label={phone ? undefined : t('locations.weather')}
                        aria-label={t('locations.weather')}
                    />
                    <Tab
                        icon={<NewspaperIcon />}
                        iconPosition="start"
                        label={phone ? undefined : t('locations.news')}
                        aria-label={t('locations.news')}
                    />
                    <Tab
                        icon={<EventIcon />}
                        iconPosition="start"
                        label={phone ? undefined : t('locations.calendars')}
                        aria-label={t('locations.calendars')}
                    />
                </Tabs>
            </Box>
            <DialogContent sx={{minHeight: 360}}>
                {tab === 0 && (
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1fr)',
                            gap: 2.5,
                            pt: 1,
                        }}
                    >
                        <TextField
                            label={t('locations.name')}
                            placeholder={t('locations.namePlaceholder')}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            slotProps={{htmlInput: {maxLength: 60}}}
                            autoFocus
                        />
                        <Box>
                            <Typography variant="subtitle2" sx={{mb: 0.5}}>
                                {t('locations.networks')}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{mb: 1.5}}>
                                {t('locations.networksHelp')}
                            </Typography>
                            <TextField
                                fullWidth
                                multiline
                                minRows={3}
                                placeholder={'192.168.10.0/24\n10.20.0.0/16\n203.0.113.7'}
                                value={networks}
                                onChange={(e) => setNetworks(e.target.value)}
                                slotProps={{
                                    htmlInput: {style: {fontFamily: 'ui-monospace, monospace'}},
                                }}
                            />
                            {ip && !lines.includes(ip) && (
                                <Button
                                    size="small"
                                    startIcon={<AddIcon />}
                                    sx={{mt: 1}}
                                    onClick={() =>
                                        setNetworks((n) => (n.trim() ? `${n.trim()}\n${ip}` : ip))
                                    }
                                >
                                    {t('locations.addMyIp', {ip})}
                                </Button>
                            )}
                            {lines.length === 0 && (
                                <Alert severity="warning" sx={{mt: 1.5}}>
                                    {t('locations.noNetworks')}
                                </Alert>
                            )}
                        </Box>
                    </Box>
                )}

                {tab === 1 && (
                    <Box
                        sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, pt: 1}}
                    >
                        <Typography color="text.secondary">{t('locations.weatherHelp')}</Typography>
                        <PlaceSearch
                            label={t('weather.search')}
                            onSelect={(p) =>
                                setWeather({
                                    place: p.name,
                                    latitude: p.latitude,
                                    longitude: p.longitude,
                                })
                            }
                        />
                        {weather.place ? (
                            <Box>
                                <Chip
                                    icon={<WbSunnyIcon />}
                                    label={weather.place}
                                    color="primary"
                                    onDelete={() => setWeather(emptyLocation.weather)}
                                />
                            </Box>
                        ) : (
                            <Typography variant="body2" color="text.secondary">
                                {t('locations.weatherDefault')}
                            </Typography>
                        )}
                    </Box>
                )}

                {tab === 2 && (
                    <Box
                        sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, pt: 1}}
                    >
                        <Typography color="text.secondary">{t('locations.newsHelp')}</Typography>
                        {microsoft === false && (
                            <Alert severity="warning">{t('locations.newsNoConnection')}</Alert>
                        )}
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={news.enabled}
                                    onChange={(_, enabled) => setNews({...news, enabled})}
                                />
                            }
                            label={t('locations.newsEnabled')}
                        />
                        <Box
                            sx={{
                                display: 'grid',
                                gap: 2,
                                gridTemplateColumns: {xs: '1fr', sm: '1fr 140px'},
                            }}
                        >
                            <TextField
                                label={t('sharepoint.site')}
                                placeholder="https://contoso.sharepoint.com/sites/gent"
                                value={news.siteUrl}
                                onChange={(e) => setNews({...news, siteUrl: e.target.value})}
                                disabled={!news.enabled}
                            />
                            <TextField
                                select
                                label={t('sharepoint.max')}
                                value={news.maxItems || 3}
                                onChange={(e) =>
                                    setNews({...news, maxItems: Number(e.target.value)})
                                }
                                disabled={!news.enabled}
                            >
                                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                                    <MenuItem key={n} value={n}>
                                        {n}
                                    </MenuItem>
                                ))}
                            </TextField>
                        </Box>
                        {testResult && (
                            <Alert severity={testResult.ok ? 'success' : 'error'}>
                                {testResult.text}
                            </Alert>
                        )}
                        <Box>
                            <Button
                                onClick={testNews}
                                disabled={!news.enabled || !news.siteUrl || !microsoft || testing}
                                startIcon={testing ? <CircularProgress size={16} /> : undefined}
                            >
                                {t('sharepoint.test')}
                            </Button>
                        </Box>
                    </Box>
                )}

                {tab === 3 && (
                    <Box
                        sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, pt: 1}}
                    >
                        <Typography color="text.secondary">
                            {t('locations.calendarsHelp')}{' '}
                            <Link component="button" type="button" onClick={() => setHelp(!help)}>
                                {t('room.edit.calendarHelp')}
                            </Link>
                        </Typography>
                        <Collapse in={help}>
                            <Card sx={{p: 2}}>
                                <CalendarHelp />
                            </Card>
                        </Collapse>
                        {inLocation.length === 0 && (
                            <Alert severity="info">
                                {location.id
                                    ? t('locations.noRooms')
                                    : t('locations.calendarsAfterSave')}
                            </Alert>
                        )}
                        {inLocation.map((room) => {
                            const value = calendars[room.id] ?? {calendar: '', hideTitles: false};
                            const set = (patch: Partial<typeof value>) =>
                                setCalendars({...calendars, [room.id]: {...value, ...patch}});
                            return (
                                <Card
                                    key={room.id}
                                    sx={{
                                        p: 2,
                                        display: 'grid',
                                        gridTemplateColumns: 'minmax(0, 1fr)',
                                        gap: 1,
                                    }}
                                >
                                    <Box sx={{display: 'flex', alignItems: 'center', gap: 1}}>
                                        <EventIcon
                                            fontSize="small"
                                            color={value.calendar ? 'success' : 'disabled'}
                                        />
                                        <Typography sx={{fontWeight: 700, flex: 1}}>
                                            {room.name}
                                        </Typography>
                                        <FormControlLabel
                                            control={
                                                <Switch
                                                    size="small"
                                                    checked={value.hideTitles}
                                                    disabled={!value.calendar}
                                                    onChange={(_, hideTitles) => set({hideTitles})}
                                                />
                                            }
                                            label={
                                                <Typography variant="body2">
                                                    {t('room.edit.hideTitles')}
                                                </Typography>
                                            }
                                        />
                                    </Box>
                                    <TextField
                                        size="small"
                                        placeholder="https://…/calendar.ics"
                                        value={value.calendar}
                                        onChange={(e) => set({calendar: e.target.value})}
                                        slotProps={{htmlInput: {maxLength: 2000}}}
                                    />
                                </Card>
                            );
                        })}
                    </Box>
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t('common.cancel')}</Button>
                <Button variant="contained" onClick={save} disabled={saving || !name.trim()}>
                    {t('common.save')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

/** A link with a label and buttons to copy and open it. */
const LinkRow = ({
    icon,
    label,
    url,
    text,
    copied,
}: {
    icon: React.ReactElement;
    label: string;
    url: string;
    text?: string;
    copied: string;
}) => {
    const {t} = useI18n();
    const copy = useCopy();
    return (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                p: 0.75,
                pl: 1.5,
                borderRadius: 2,
                bgcolor: 'action.hover',
                minWidth: 0,
            }}
        >
            <Box sx={{color: 'primary.main', display: 'flex'}}>{icon}</Box>
            <Box sx={{flex: 1, minWidth: 0}}>
                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{display: 'block', lineHeight: 1.2}}
                >
                    {label}
                </Typography>
                <Typography variant="body2" noWrap sx={{fontFamily: 'ui-monospace, monospace'}}>
                    {text ?? url.replace(/^https?:\/\//, '')}
                </Typography>
            </Box>
            <Tooltip title={t('common.copy')}>
                <IconButton size="small" onClick={() => copy(url, copied)}>
                    <ContentCopyIcon fontSize="small" />
                </IconButton>
            </Tooltip>
            <Tooltip title={t('common.open')}>
                <IconButton size="small" href={url} target="_blank">
                    <OpenInNewIcon fontSize="small" />
                </IconButton>
            </Tooltip>
        </Box>
    );
};

/** A clickable status chip on a location card that opens that part of the location. */
const Feature = ({
    icon,
    active,
    label,
    onClick,
}: {
    icon: React.ReactElement;
    active: boolean;
    label: string;
    onClick: () => void;
}) => (
    <Chip
        size="small"
        icon={icon}
        label={label}
        onClick={onClick}
        variant={active ? 'filled' : 'outlined'}
        color={active ? 'primary' : 'default'}
    />
);

export const LocationsTab = ({
    locations,
    rooms,
    refresh,
}: {
    locations: Location[];
    rooms: MeetingRoom[];
    refresh: Refresh;
}) => {
    const {t} = useI18n();
    const [editing, setEditing] = React.useState<{
        location: Location;
        section: LocationSection;
    }>();
    const [deleting, setDeleting] = React.useState<Location>();
    const canManageAll = useCanManageAll();
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();

    const remove = async (location: Location) => {
        try {
            await request(`admin/api/locations/${encodeURIComponent(location.id)}`, {
                method: 'DELETE',
            });
            setDeleting(undefined);
            await refresh();
            enqueueSnackbar(t('locations.deleted'), {variant: 'success'});
        } catch (e) {
            showError(e);
        }
    };

    const [overviewKey, setOverviewKey] = React.useState('');
    React.useEffect(() => {
        request<{key: string}>('admin/api/overview').then(
            (r) => setOverviewKey(r.key),
            () => undefined
        );
    }, []);

    const open = (location: Location, section: LocationSection = 0) =>
        setEditing({location, section});

    return (
        <>
            <SectionHeader
                title={t('locations.title')}
                subtitle={t('locations.subtitle')}
                action={
                    canManageAll && (
                        <Button
                            variant="contained"
                            startIcon={<AddIcon />}
                            onClick={() => open(emptyLocation)}
                        >
                            {t('locations.add')}
                        </Button>
                    )
                }
            />

            <Alert severity="info" icon={<LanIcon />} sx={{mb: 3}}>
                {t('locations.explain')}
            </Alert>

            {overviewKey && locations.length > 0 && (
                <Card
                    sx={{
                        p: 2.5,
                        mb: 3,
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr)',
                        gap: 1.5,
                    }}
                >
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap'}}>
                        <DashboardIcon color="primary" />
                        <Box sx={{flex: 1, minWidth: 220}}>
                            <Typography variant="subtitle1" sx={{fontWeight: 700}}>
                                {t('overview.adminTitle')}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('locations.overviewHelp')}
                            </Typography>
                        </Box>
                        <Button size="small" href="#kiosk">
                            {t('locations.overviewKiosk')}
                        </Button>
                    </Box>
                    <LinkRow
                        icon={<DashboardIcon fontSize="small" />}
                        label={t('overview.allLocations')}
                        url={overviewUrl(overviewKey)}
                        copied={t('overview.copied')}
                    />
                </Card>
            )}

            {locations.length === 0 && (
                <Card sx={{p: 5, textAlign: 'center'}}>
                    <ApartmentIcon sx={{fontSize: 48, color: 'text.disabled', mb: 1}} />
                    <Typography color="text.secondary">{t('locations.empty')}</Typography>
                </Card>
            )}

            <Box
                sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: {xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))'},
                }}
            >
                {locations.map((location) => {
                    const inLocation = rooms.filter((r) => r.location === location.id);
                    const calendars = inLocation.filter((r) => r.calendar).length;
                    return (
                        <Card
                            key={location.id}
                            sx={{
                                p: 2.5,
                                display: 'grid',
                                gridTemplateColumns: 'minmax(0, 1fr)',
                                gap: 1.5,
                                minWidth: 0,
                            }}
                        >
                            <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5}}>
                                <Box
                                    sx={{
                                        width: 44,
                                        height: 44,
                                        borderRadius: '14px',
                                        display: 'grid',
                                        gridTemplateColumns: 'minmax(0, 1fr)',
                                        placeItems: 'center',
                                        bgcolor: 'primary.main',
                                        color: 'primary.contrastText',
                                        flexShrink: 0,
                                    }}
                                >
                                    <ApartmentIcon />
                                </Box>
                                <Box sx={{flex: 1, minWidth: 0}}>
                                    <Typography variant="h6" noWrap>
                                        {location.name}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {inLocation.length
                                            ? inLocation.map((r) => r.name).join(' · ')
                                            : t('locations.rooms', {count: 0})}
                                    </Typography>
                                </Box>
                                <Tooltip title={t('locations.edit')}>
                                    <IconButton onClick={() => open(location)}>
                                        <EditOutlinedIcon />
                                    </IconButton>
                                </Tooltip>
                                {canManageAll && (
                                    <Tooltip
                                        title={
                                            inLocation.length
                                                ? t('locations.deleteBlocked')
                                                : t('common.delete')
                                        }
                                    >
                                        <span>
                                            <IconButton
                                                disabled={inLocation.length > 0}
                                                onClick={() => setDeleting(location)}
                                            >
                                                <DeleteOutlinedIcon />
                                            </IconButton>
                                        </span>
                                    </Tooltip>
                                )}
                            </Box>
                            <Box sx={{display: 'flex', gap: 0.75, flexWrap: 'wrap'}}>
                                {location.networks.length ? (
                                    location.networks.map((n) => (
                                        <Chip
                                            key={n}
                                            size="small"
                                            icon={<LanIcon />}
                                            label={n}
                                            onClick={() => open(location, 0)}
                                            sx={{fontFamily: 'ui-monospace, monospace'}}
                                        />
                                    ))
                                ) : (
                                    <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        icon={<PublicIcon />}
                                        label={t('locations.anyNetwork')}
                                        onClick={() => open(location, 0)}
                                    />
                                )}
                            </Box>
                            <Box sx={{display: 'flex', gap: 0.75, flexWrap: 'wrap'}}>
                                <Feature
                                    icon={<WbSunnyIcon />}
                                    active={!!location.weather.place}
                                    label={
                                        location.weather.place || t('locations.weatherDefaultShort')
                                    }
                                    onClick={() => open(location, 1)}
                                />
                                <Feature
                                    icon={<NewspaperIcon />}
                                    active={!!location.news?.enabled}
                                    label={
                                        location.news?.enabled
                                            ? t('locations.newsOn')
                                            : t('locations.newsOff')
                                    }
                                    onClick={() => open(location, 2)}
                                />
                                <Feature
                                    icon={<EventIcon />}
                                    active={calendars > 0}
                                    label={t('locations.calendarCount', {
                                        count: calendars,
                                        total: inLocation.length,
                                    })}
                                    onClick={() => open(location, 3)}
                                />
                            </Box>
                            <Box
                                sx={{
                                    display: 'grid',
                                    gridTemplateColumns: 'minmax(0, 1fr)',
                                    gap: 0.75,
                                }}
                            >
                                <LinkRow
                                    icon={<LinkIcon fontSize="small" />}
                                    label={t('locations.presentPage')}
                                    url={locationUrl(location.id)}
                                    text={presentHost(location.id)}
                                    copied={t('locations.urlCopied')}
                                />
                                {overviewKey && (
                                    <LinkRow
                                        icon={<DashboardIcon fontSize="small" />}
                                        label={t('locations.overviewScreen')}
                                        url={overviewUrl(overviewKey, location.id)}
                                        copied={t('overview.copied')}
                                    />
                                )}
                            </Box>
                        </Card>
                    );
                })}
            </Box>

            {editing && (
                <LocationDialog
                    location={editing.location}
                    section={editing.section}
                    rooms={rooms}
                    onClose={() => setEditing(undefined)}
                    onSaved={async () => {
                        setEditing(undefined);
                        await refresh();
                    }}
                />
            )}

            <Dialog
                open={!!deleting}
                onClose={() => setDeleting(undefined)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{t('locations.delete.title')}</DialogTitle>
                <DialogContent>
                    <Typography>
                        {t('locations.delete.text', {name: deleting?.name ?? ''})}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleting(undefined)}>{t('common.cancel')}</Button>
                    <Button
                        color="error"
                        variant="contained"
                        onClick={() => deleting && void remove(deleting)}
                    >
                        {t('common.delete')}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
