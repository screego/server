import React from 'react';
import {
    alpha,
    Alert,
    Box,
    Button,
    Card,
    Chip,
    CircularProgress,
    Collapse,
    Dialog,
    Drawer,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    FormControlLabel,
    IconButton,
    Link,
    MenuItem,
    Switch,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import BackupOutlinedIcon from '@mui/icons-material/BackupOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import HubOutlinedIcon from '@mui/icons-material/HubOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import TvIcon from '@mui/icons-material/Tv';
import AddIcon from '@mui/icons-material/Add';
import ApartmentIcon from '@mui/icons-material/Apartment';
import DashboardIcon from '@mui/icons-material/SpaceDashboard';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SearchIcon from '@mui/icons-material/Search';
import EventIcon from '@mui/icons-material/Event';
import LogoutIcon from '@mui/icons-material/Logout';
import NewspaperIcon from '@mui/icons-material/Newspaper';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import TerminalIcon from '@mui/icons-material/Terminal';
import UploadIcon from '@mui/icons-material/Upload';
import {useSnackbar} from 'notistack';
import {
    Agenda,
    Branding,
    Location,
    overviewUrl,
    formatCode,
    Language,
    Layout,
    Layouts,
    logoUrl,
    MeetingRoom,
    request,
    roomUrl,
    RoomStatus,
    UIConfig,
} from './api';
import {BrandLogo, ScaledFrame} from './Brand';
import {LanguageSwitch, TranslationKey, useI18n} from './i18n';
import {IdleScreen} from './IdleScreen';
import {extractLogoPalette} from './logoColors';
import {prepareLogo} from './logoImage';
import {DefaultBackground, DefaultPrimary} from './theme';
import {urlWithSlash} from './url';
import {
    Me,
    MeContext,
    useCanManageAll,
    useMe,
    Refresh,
    SectionHeader,
    useConfirm,
    useCopy,
    useError,
} from './adminShared';
import {DevicesPanel} from './AdminDevices';
import {AdminHome, AdminPage} from './AdminHome';
import {UsersTab} from './AdminUsers';
import {BackupTab} from './AdminBackup';
import {LocationsTab, useAdminLocations} from './AdminLocations';

const REPO_RAW = 'https://raw.githubusercontent.com/Innovits/RoomCast/master';
const serverUrl = urlWithSlash.replace(/\/$/, '');

export const Admin = ({config, refetch}: {config: UIConfig; refetch: Refresh}) => {
    const {t} = useI18n();
    const [session, setSession] = React.useState<{
        enabled: boolean;
        loggedIn: boolean;
        user?: Me;
    }>();

    const load = React.useCallback(
        () =>
            request<{enabled: boolean; loggedIn: boolean; user?: Me}>('admin/api/session').then(
                setSession
            ),
        []
    );
    React.useEffect(() => {
        document.title = `${t('admin.title')} · RoomCast`;
        void load();
    }, [load, t]);

    if (!session) {
        return (
            <Box
                sx={{
                    minHeight: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    placeItems: 'center',
                }}
            >
                <CircularProgress />
            </Box>
        );
    }
    if (!session.enabled || !session.loggedIn) {
        return <Login branding={config.branding} enabled={session.enabled} onLogin={load} />;
    }
    return (
        <MeContext.Provider value={session.user}>
            <Dashboard
                config={config}
                refetch={refetch}
                onLogout={() => request('admin/api/logout', {method: 'POST'}).then(load)}
            />
        </MeContext.Provider>
    );
};

const Login = ({
    branding,
    enabled,
    onLogin,
}: {
    branding: Branding;
    enabled: boolean;
    onLogin: () => void;
}) => {
    const {t} = useI18n();
    const [user, setUser] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [loading, setLoading] = React.useState(false);
    const [error, setError] = React.useState<string>();

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        setLoading(true);
        setError(undefined);
        try {
            await request('admin/api/login', {method: 'POST', json: {user, password}});
            onLogin();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Box
            sx={{
                minHeight: '100%',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                placeItems: 'center',
                p: 2,
            }}
        >
            <Box sx={{width: '100%', maxWidth: 400}}>
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        mb: 4,
                    }}
                >
                    <BrandLogo branding={branding} height={40} />
                    <LanguageSwitch />
                </Box>
                <Card sx={{p: 4}}>
                    <Typography variant="h5" sx={{mb: 0.5}}>
                        {t('admin.title')}
                    </Typography>
                    <Typography color="text.secondary" sx={{mb: 3}}>
                        {t('admin.login.text')}
                    </Typography>
                    {!enabled ? (
                        <Alert severity="warning">{t('admin.login.disabled')}</Alert>
                    ) : (
                        <Box
                            component="form"
                            onSubmit={submit}
                            sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2}}
                        >
                            {error && <Alert severity="error">{error}</Alert>}
                            <TextField
                                label={t('admin.login.user')}
                                autoComplete="username"
                                value={user}
                                onChange={(e) => setUser(e.target.value)}
                                autoFocus
                            />
                            <TextField
                                label={t('admin.login.password')}
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                            <Button
                                type="submit"
                                variant="contained"
                                size="large"
                                disabled={loading}
                            >
                                {t('admin.login.submit')}
                            </Button>
                        </Box>
                    )}
                </Card>
                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{display: 'block', textAlign: 'center', mt: 3}}
                >
                    <Link href={urlWithSlash} color="inherit">
                        {t('admin.login.back')}
                    </Link>
                </Typography>
            </Box>
        </Box>
    );
};

/** The admin panel loads the full rooms (with code, display key and calendar) itself. */
const useAdminRooms = () => {
    const [rooms, setRooms] = React.useState<MeetingRoom[]>([]);
    const reload = React.useCallback(
        () => request<MeetingRoom[]>('admin/api/rooms').then(setRooms),
        []
    );
    React.useEffect(() => {
        void reload();
    }, [reload]);
    return {rooms, reload};
};

const Pages: AdminPage[] = [
    'start',
    'vestigingen',
    'ruimtes',
    'schermen',
    'huisstijl',
    'koppelingen',
    'beheerders',
    'backup',
];
/** Pages only for administrators that manage everything. */
const AllOnly: AdminPage[] = ['huisstijl', 'koppelingen', 'beheerders', 'backup'];

const pageFromHash = (): AdminPage => {
    const hash = window.location.hash.slice(1);
    if (hash === 'kiosk') return 'schermen';
    return Pages.includes(hash as AdminPage) ? (hash as AdminPage) : 'start';
};

const NavItem = ({
    icon,
    label,
    selected,
    onClick,
    badge,
}: {
    icon: React.ReactNode;
    label: string;
    selected: boolean;
    onClick: () => void;
    badge?: React.ReactNode;
}) => (
    <Box
        component="button"
        type="button"
        onClick={onClick}
        aria-current={selected ? 'page' : undefined}
        sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            width: '100%',
            flexShrink: 0,
            px: 1.5,
            py: 1,
            borderRadius: 2.5,
            border: 0,
            font: 'inherit',
            fontWeight: 650,
            fontSize: 14.5,
            textAlign: 'left',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            color: selected ? 'primary.main' : 'text.secondary',
            bgcolor: (theme) =>
                selected ? alpha(theme.palette.primary.main, 0.14) : 'transparent',
            transition: 'background-color 150ms, color 150ms',
            '&:hover': {color: 'text.primary', bgcolor: 'action.hover'},
            '& svg': {fontSize: 20},
        }}
    >
        {icon}
        <Box component="span" sx={{flex: 1}}>
            {label}
        </Box>
        {badge}
    </Box>
);

const NavGroup = ({label}: {label: string}) => (
    <Typography
        variant="overline"
        color="text.secondary"
        sx={{display: 'block', px: 1.5, pt: 2, pb: 0.5, fontSize: 11}}
    >
        {label}
    </Typography>
);

const Dashboard = ({
    config,
    refetch,
    onLogout,
}: {
    config: UIConfig;
    refetch: Refresh;
    onLogout: () => void;
}) => {
    const {t} = useI18n();
    const me = useMe();
    const canManageAll = useCanManageAll();
    const [page, setPageState] = React.useState<AdminPage>(() => pageFromHash());
    // The open page is in the URL (#ruimtes), so a refresh or a shared link opens it again.
    const setPage = React.useCallback((next: AdminPage) => {
        setPageState(next);
        window.history.replaceState(null, '', `#${next}`);
        window.scrollTo({top: 0});
    }, []);
    React.useEffect(() => {
        const onHash = () => setPageState(pageFromHash());
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);
    const {rooms, reload} = useAdminRooms();
    const {locations, reload: reloadLocations} = useAdminLocations();
    const refresh = React.useCallback(async () => {
        await Promise.all([reload(), reloadLocations(), refetch()]);
    }, [reload, reloadLocations, refetch]);
    const current = !canManageAll && AllOnly.includes(page) ? 'start' : page;

    const [menuOpen, setMenuOpen] = React.useState(false);
    const go = (p: AdminPage) => {
        setPage(p);
        setMenuOpen(false);
    };
    const allPages: {page: AdminPage; icon: React.ReactNode; label: string; group?: string}[] = [
        {page: 'start', icon: <HomeOutlinedIcon />, label: t('admin.nav.start')},
        {
            page: 'vestigingen',
            icon: <ApartmentIcon />,
            label: t('admin.tab.locations'),
            group: t('admin.nav.manage'),
        },
        {page: 'ruimtes', icon: <MeetingRoomOutlinedIcon />, label: t('admin.tab.rooms')},
        {page: 'schermen', icon: <TvIcon />, label: t('admin.tab.kiosk')},
        {
            page: 'huisstijl',
            icon: <PaletteOutlinedIcon />,
            label: t('admin.tab.branding'),
            group: t('admin.nav.settings'),
        },
        {page: 'koppelingen', icon: <HubOutlinedIcon />, label: t('admin.tab.integrations')},
        {page: 'beheerders', icon: <ManageAccountsOutlinedIcon />, label: t('admin.tab.users')},
        {page: 'backup', icon: <BackupOutlinedIcon />, label: t('admin.tab.backup')},
    ];
    const pages = allPages.filter(({page}) => canManageAll || !AllOnly.includes(page));
    const title = pages.find((p) => p.page === current)?.label ?? '';

    const navLinks = pages.map(({page: p, icon, label, group}) => (
        <React.Fragment key={p}>
            {group && <NavGroup label={group} />}
            <NavItem icon={icon} label={label} selected={current === p} onClick={() => go(p)} />
        </React.Fragment>
    ));

    const account = (
        <Box
            sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 1,
                pt: 2,
                mt: 1,
                borderTop: 1,
                borderColor: 'divider',
            }}
        >
            <Box sx={{display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5}}>
                <Box
                    sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr)',
                        placeItems: 'center',
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        fontWeight: 800,
                        fontSize: 14,
                        flexShrink: 0,
                    }}
                >
                    {(me?.name || me?.username || '?').charAt(0).toUpperCase()}
                </Box>
                <Box sx={{minWidth: 0}}>
                    <Typography variant="body2" noWrap sx={{fontWeight: 700}}>
                        {me?.name || me?.username}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap component="p">
                        {canManageAll
                            ? t('users.role.all')
                            : locations.map((l) => l.name).join(', ')}
                    </Typography>
                </Box>
            </Box>
            <Box sx={{display: 'flex', alignItems: 'center', gap: 0.5, px: 1}}>
                <LanguageSwitch />
                <Box sx={{flex: 1}} />
                <Tooltip title={t('common.site')}>
                    <IconButton size="small" href={urlWithSlash} target="_blank">
                        <OpenInNewIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
                <Tooltip title={t('common.logout')}>
                    <IconButton size="small" onClick={onLogout}>
                        <LogoutIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
            </Box>
        </Box>
    );

    return (
        <Box sx={{minHeight: '100%', display: 'flex', flexDirection: {xs: 'column', md: 'row'}}}>
            {/* Sidebar on large screens */}
            <Box
                component="nav"
                sx={{
                    display: {xs: 'none', md: 'flex'},
                    flexDirection: 'column',
                    gap: 0.25,
                    position: 'sticky',
                    top: 0,
                    alignSelf: 'flex-start',
                    width: 248,
                    height: '100vh',
                    flexShrink: 0,
                    p: 2,
                    overflowY: 'auto',
                    borderRight: 1,
                    borderColor: 'divider',
                    bgcolor: (theme) => alpha(theme.palette.background.default, 0.8),
                    backdropFilter: 'blur(14px)',
                }}
            >
                <Box sx={{px: 1.5, py: 1, mb: 1}}>
                    <BrandLogo branding={config.branding} height={30} />
                </Box>
                {navLinks}
                <Box sx={{flex: 1}} />
                {account}
            </Box>

            {/* Top bar with a menu on phones and tablets */}
            <Box
                sx={{
                    display: {xs: 'flex', md: 'none'},
                    alignItems: 'center',
                    gap: 1,
                    position: 'sticky',
                    top: 0,
                    zIndex: 10,
                    px: 1,
                    py: 0.75,
                    borderBottom: 1,
                    borderColor: 'divider',
                    bgcolor: (theme) => alpha(theme.palette.background.default, 0.85),
                    backdropFilter: 'blur(14px)',
                }}
            >
                <IconButton onClick={() => setMenuOpen(true)} aria-label={t('admin.menu')}>
                    <MenuIcon />
                </IconButton>
                <Typography noWrap sx={{flex: 1, fontWeight: 700}}>
                    {title}
                </Typography>
                <BrandLogo branding={config.branding} height={26} sx={{mr: 1}} />
            </Box>
            <Drawer
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                slotProps={{
                    paper: {
                        sx: {
                            width: 280,
                            p: 2,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 0.25,
                            bgcolor: 'background.default',
                            backgroundImage: 'none',
                        },
                    },
                }}
            >
                <Box sx={{px: 1.5, py: 1, mb: 1}}>
                    <BrandLogo branding={config.branding} height={30} />
                </Box>
                {navLinks}
                <Box sx={{flex: 1}} />
                {account}
            </Drawer>

            <Box
                component="main"
                sx={{flex: 1, minWidth: 0, maxWidth: 1180, px: {xs: 2, sm: 4}, py: {xs: 3, md: 5}}}
            >
                {current === 'start' && (
                    <AdminHome
                        rooms={rooms}
                        locations={locations}
                        branding={config.branding}
                        go={go}
                    />
                )}
                {current === 'ruimtes' && (
                    <RoomsTab
                        onGoLocations={() => setPage('vestigingen')}
                        rooms={rooms}
                        locations={locations}
                        branding={config.branding}
                        refresh={refresh}
                    />
                )}
                {current === 'vestigingen' && (
                    <LocationsTab locations={locations} rooms={rooms} refresh={refresh} />
                )}
                {current === 'huisstijl' && (
                    <BrandingTab config={config} rooms={rooms} refetch={refetch} />
                )}
                {current === 'koppelingen' && (
                    <IntegrationsTab onGoLocations={() => setPage('vestigingen')} />
                )}
                {current === 'schermen' && <KioskTab rooms={rooms} locations={locations} />}
                {current === 'beheerders' && <UsersTab locations={locations} />}
                {current === 'backup' && (
                    // Everything changed: start fresh with the restored data.
                    <BackupTab
                        onRestored={() => window.setTimeout(() => window.location.reload(), 900)}
                    />
                )}
            </Box>
        </Box>
    );
};

const ALL = '*';
const NO_LOCATION = '-';

const displayLink = (room: MeetingRoom) => roomUrl(room.id, 'view', room.displayKey);
const presentLink = (room: MeetingRoom) => roomUrl(room.id, 'share', room.code);

const RoomsTab = ({
    rooms,
    locations,
    branding,
    refresh,
    onGoLocations,
}: {
    onGoLocations: () => void;
    rooms: MeetingRoom[];
    locations: Location[];
    branding: Branding;
    refresh: Refresh;
}) => {
    const {t} = useI18n();
    const [name, setName] = React.useState('');
    const [newLocation, setNewLocation] = React.useState('');
    // Show the rooms of one location at a time; details only when a room is opened.
    const [filter, setFilter] = React.useState<string>(() => locations[0]?.id ?? ALL);
    const [open, setOpen] = React.useState<string>();
    const [query, setQuery] = React.useState('');
    React.useEffect(() => {
        if (filter === ALL && locations.length) setFilter(locations[0].id);
        // Only when the locations first load.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [locations.length > 0]);
    const search = query.trim().toLowerCase().replace(/\s/g, '');
    const roomsIn = (id: string) =>
        search
            ? rooms.filter(
                  (r) =>
                      r.name.toLowerCase().replace(/\s/g, '').includes(search) ||
                      r.code.includes(search)
              )
            : id === ALL
              ? rooms
              : id === NO_LOCATION
                ? rooms.filter((r) => !locations.some((l) => l.id === r.location))
                : rooms.filter((r) => r.location === id);
    const [editing, setEditing] = React.useState<MeetingRoom>();
    const [deleting, setDeleting] = React.useState<MeetingRoom>();
    const [kiosk, setKiosk] = React.useState<MeetingRoom>();
    const [status, setStatus] = React.useState<Record<string, RoomStatus>>({});
    const {ask, dialog} = useConfirm();
    const showError = useError();
    const copy = useCopy();
    const {enqueueSnackbar} = useSnackbar();

    React.useEffect(() => {
        const load = () =>
            request<Record<string, RoomStatus>>('admin/api/status').then(
                setStatus,
                () => undefined
            );
        void load();
        const handle = window.setInterval(load, 5000);
        return () => window.clearInterval(handle);
    }, []);

    const run = async (action: () => Promise<unknown>, done?: string) => {
        try {
            await action();
            await refresh();
            if (done) enqueueSnackbar(done, {variant: 'success'});
        } catch (e) {
            showError(e);
        }
    };

    const add = (event: React.FormEvent) => {
        event.preventDefault();
        void run(async () => {
            await request('admin/api/rooms', {
                method: 'POST',
                json: {
                    name,
                    location:
                        newLocation ||
                        (locations.some((l) => l.id === filter) ? filter : locations[0]?.id) ||
                        '',
                },
            });
            setName('');
        });
    };

    const path = (room: MeetingRoom, suffix = '') =>
        `admin/api/rooms/${encodeURIComponent(room.id)}${suffix}`;

    // A new presenter code: the old one stops working right away, so ask first.
    const newCode = async (room: MeetingRoom) => {
        const ok = await ask({
            title: t('rooms.newCodeTitle', {name: room.name}),
            text: t('rooms.newCodeText'),
            confirm: t('rooms.newCodeConfirm'),
            danger: false,
        });
        if (!ok) return;
        try {
            const updated = await request<MeetingRoom>(path(room, '/code'), {method: 'POST'});
            await refresh();
            enqueueSnackbar(
                t('rooms.newCodeDone', {name: room.name, code: formatCode(updated.code)}),
                {variant: 'success'}
            );
        } catch (e) {
            showError(e);
        }
    };

    return (
        <>
            {dialog}
            <SectionHeader
                title={t('rooms.title')}
                subtitle={t('rooms.subtitle')}
                action={
                    locations.length > 0 && (
                        <Box
                            component="form"
                            onSubmit={add}
                            sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}
                        >
                            {locations.length > 0 && (
                                <TextField
                                    select
                                    size="small"
                                    value={
                                        newLocation ||
                                        (locations.some((l) => l.id === filter)
                                            ? filter
                                            : locations[0].id)
                                    }
                                    onChange={(e) => setNewLocation(e.target.value)}
                                    sx={{minWidth: 170}}
                                    aria-label={t('locations.location')}
                                >
                                    {locations.map((l) => (
                                        <MenuItem key={l.id} value={l.id}>
                                            {l.name}
                                        </MenuItem>
                                    ))}
                                </TextField>
                            )}
                            <TextField
                                size="small"
                                placeholder={t('rooms.namePlaceholder')}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                slotProps={{htmlInput: {maxLength: 60}}}
                            />
                            <Button
                                type="submit"
                                variant="contained"
                                startIcon={<AddIcon />}
                                disabled={!name.trim()}
                            >
                                {t('rooms.add')}
                            </Button>
                        </Box>
                    )
                }
            />

            {locations.length === 0 ? (
                <Card
                    sx={{
                        p: 5,
                        textAlign: 'center',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr)',
                        gap: 2,
                        justifyItems: 'center',
                    }}
                >
                    <ApartmentIcon sx={{fontSize: 48, color: 'text.disabled'}} />
                    <Typography color="text.secondary">{t('rooms.needLocation')}</Typography>
                    <Button variant="contained" startIcon={<AddIcon />} onClick={onGoLocations}>
                        {t('locations.add')}
                    </Button>
                </Card>
            ) : (
                rooms.length === 0 && (
                    <Card sx={{p: 5, textAlign: 'center'}}>
                        <Typography color="text.secondary">{t('rooms.empty')}</Typography>
                    </Card>
                )
            )}

            {locations.length > 0 && rooms.length > 0 && (
                <Box
                    sx={{
                        display: 'flex',
                        gap: 1,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        mb: 2.5,
                    }}
                >
                    <TextField
                        size="small"
                        type="search"
                        placeholder={t('rooms.search')}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        sx={{width: {xs: '100%', sm: 240}, mr: 1}}
                        slotProps={{
                            input: {
                                startAdornment: (
                                    <SearchIcon
                                        fontSize="small"
                                        sx={{mr: 1, color: 'text.secondary'}}
                                    />
                                ),
                            },
                        }}
                    />
                    {[
                        ...locations.map((l) => ({id: l.id, name: l.name})),
                        ...(rooms.some((r) => !locations.some((l) => l.id === r.location))
                            ? [{id: NO_LOCATION, name: t('locations.none')}]
                            : []),
                        {id: ALL, name: t('rooms.all')},
                    ].map((option) => {
                        const inOption = roomsIn(option.id);
                        const liveCount = inOption.filter(
                            (r) => status[r.id]?.streaming.length
                        ).length;
                        const selected = !search && option.id === filter;
                        return (
                            <Chip
                                key={option.id}
                                icon={option.id === ALL ? undefined : <ApartmentIcon />}
                                label={`${option.name} · ${inOption.length}${liveCount ? ` · ${t('rooms.liveCount', {count: liveCount})}` : ''}`}
                                color={selected ? 'primary' : 'default'}
                                variant={selected ? 'filled' : 'outlined'}
                                onClick={() => {
                                    setFilter(option.id);
                                    setQuery('');
                                    setOpen(undefined);
                                }}
                            />
                        );
                    })}
                </Box>
            )}

            <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.25}}>
                {roomsIn(filter).map((room) => {
                    const live = status[room.id];
                    const expanded = open === room.id;
                    const streaming = !!live?.streaming.length;
                    return (
                        <Card
                            key={room.id}
                            sx={{
                                transition: 'border-color 200ms',
                                borderColor: expanded ? 'primary.main' : undefined,
                            }}
                        >
                            <Box
                                role="button"
                                tabIndex={0}
                                aria-expanded={expanded}
                                onClick={() => setOpen(expanded ? undefined : room.id)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setOpen(expanded ? undefined : room.id);
                                    }
                                }}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    px: 2.5,
                                    py: 1.5,
                                    cursor: 'pointer',
                                    flexWrap: {xs: 'wrap', md: 'nowrap'},
                                    '&:hover .rc-chevron': {color: 'text.primary'},
                                }}
                            >
                                <Box
                                    sx={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: '50%',
                                        flexShrink: 0,
                                        bgcolor: streaming
                                            ? 'error.main'
                                            : live
                                              ? 'success.main'
                                              : 'text.disabled',
                                        boxShadow: streaming
                                            ? '0 0 0 4px rgba(239,68,68,.2)'
                                            : 'none',
                                    }}
                                />
                                <Box sx={{flex: 1, minWidth: 200}}>
                                    <Box
                                        sx={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 1,
                                            flexWrap: 'wrap',
                                        }}
                                    >
                                        <Typography variant="h6" sx={{fontSize: 18}}>
                                            {room.name}
                                        </Typography>
                                        {streaming && (
                                            <Chip
                                                size="small"
                                                color="error"
                                                label={t('rooms.presenting', {
                                                    names: live.streaming.join(', '),
                                                })}
                                            />
                                        )}
                                        {live?.waiting ? (
                                            <Chip
                                                size="small"
                                                color="warning"
                                                variant="outlined"
                                                label={t('rooms.waiting', {count: live.waiting})}
                                            />
                                        ) : null}
                                        {room.calendar && (
                                            <Tooltip title={t('rooms.calendar')}>
                                                <EventIcon fontSize="small" color="action" />
                                            </Tooltip>
                                        )}
                                    </Box>
                                    <Typography variant="body2" color="text.secondary">
                                        {t('rooms.code')}{' '}
                                        <Box
                                            component="span"
                                            sx={{
                                                fontWeight: 800,
                                                letterSpacing: '0.08em',
                                                color: 'primary.main',
                                                fontVariantNumeric: 'tabular-nums',
                                            }}
                                        >
                                            {formatCode(room.code)}
                                        </Box>{' '}
                                        · {t(`layout.${room.layout}` as TranslationKey)} ·{' '}
                                        {live
                                            ? t('rooms.displays', {count: live.viewers})
                                            : t('rooms.noDisplay')}
                                    </Typography>
                                </Box>
                                <Box onClick={(e) => e.stopPropagation()} sx={{display: 'flex'}}>
                                    <Box sx={{display: 'flex', gap: 0.25}}>
                                        <Tooltip title={t('rooms.newCode')}>
                                            <IconButton onClick={() => void newCode(room)}>
                                                <RefreshIcon />
                                            </IconButton>
                                        </Tooltip>
                                        <Tooltip title={t('rooms.kiosk')}>
                                            <IconButton onClick={() => setKiosk(room)}>
                                                <TerminalIcon />
                                            </IconButton>
                                        </Tooltip>
                                        <Tooltip title={t('rooms.edit')}>
                                            <IconButton onClick={() => setEditing(room)}>
                                                <EditOutlinedIcon />
                                            </IconButton>
                                        </Tooltip>
                                        <Tooltip title={t('common.delete')}>
                                            <IconButton onClick={() => setDeleting(room)}>
                                                <DeleteOutlinedIcon />
                                            </IconButton>
                                        </Tooltip>
                                    </Box>
                                </Box>
                                <ExpandMoreIcon
                                    className="rc-chevron"
                                    sx={{
                                        color: 'text.secondary',
                                        transition: 'transform 250ms, color 200ms',
                                        transform: expanded ? 'rotate(180deg)' : 'none',
                                    }}
                                />
                            </Box>
                            <Collapse in={expanded} unmountOnExit>
                                <Box
                                    sx={{
                                        display: 'flex',
                                        gap: 3,
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        px: 2.5,
                                        pb: 2.5,
                                        pt: 1,
                                        borderTop: 1,
                                        borderColor: 'divider',
                                    }}
                                >
                                    <Box
                                        sx={{
                                            width: 300,
                                            flexShrink: 0,
                                            border: 1,
                                            borderColor: 'divider',
                                            borderRadius: 1.5,
                                            mt: 1.5,
                                        }}
                                    >
                                        <ScaledFrame>
                                            <IdleScreen
                                                room={room}
                                                code={room.code}
                                                branding={branding}
                                            />
                                        </ScaledFrame>
                                    </Box>
                                    <Box
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: 'minmax(0, 1fr)',
                                            gap: 1.25,
                                            mt: 1.5,
                                        }}
                                    >
                                        <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<ContentCopyIcon />}
                                                onClick={() =>
                                                    copy(
                                                        displayLink(room),
                                                        t('rooms.displayLinkCopied')
                                                    )
                                                }
                                            >
                                                {t('rooms.displayLink')}
                                            </Button>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<ContentCopyIcon />}
                                                onClick={() =>
                                                    copy(
                                                        presentLink(room),
                                                        t('rooms.presentLinkCopied')
                                                    )
                                                }
                                            >
                                                {t('rooms.presentLink')}
                                            </Button>
                                            <Button
                                                size="small"
                                                startIcon={<OpenInNewIcon />}
                                                href={displayLink(room)}
                                                target="_blank"
                                            >
                                                {t('rooms.openDisplay')}
                                            </Button>
                                        </Box>
                                        <Typography variant="body2" color="text.secondary">
                                            {t('rooms.expandHelp')}
                                        </Typography>
                                    </Box>
                                </Box>
                            </Collapse>
                        </Card>
                    );
                })}
                {rooms.length > 0 && roomsIn(filter).length === 0 && (
                    <Card sx={{p: 4, textAlign: 'center'}}>
                        <Typography color="text.secondary">{t('rooms.emptyLocation')}</Typography>
                    </Card>
                )}
            </Box>

            {editing && (
                <EditRoomDialog
                    room={editing}
                    locations={locations}
                    branding={branding}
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
                <DialogTitle>{t('rooms.delete.title')}</DialogTitle>
                <DialogContent>
                    <Typography>{t('rooms.delete.text', {name: deleting?.name ?? ''})}</Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleting(undefined)}>{t('common.cancel')}</Button>
                    <Button
                        color="error"
                        variant="contained"
                        onClick={() =>
                            deleting &&
                            void run(async () => {
                                await request(path(deleting), {method: 'DELETE'});
                                setDeleting(undefined);
                            })
                        }
                    >
                        {t('common.delete')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={!!kiosk} onClose={() => setKiosk(undefined)} maxWidth="md" fullWidth>
                <DialogTitle>{t('kiosk.dialogTitle', {name: kiosk?.name ?? ''})}</DialogTitle>
                <DialogContent>
                    {kiosk && <KioskInstructions rooms={rooms} room={kiosk} />}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setKiosk(undefined)}>{t('common.close')}</Button>
                </DialogActions>
            </Dialog>
        </>
    );
};

const EditRoomDialog = ({
    room,
    locations,
    branding,
    onClose,
    onSaved,
}: {
    room: MeetingRoom;
    locations: Location[];
    branding: Branding;
    onClose: () => void;
    onSaved: () => void;
}) => {
    const {t} = useI18n();
    const [draft, setDraft] = React.useState(room);
    const demoAgenda = useDemoAgenda(t('layout.countdown.demo'));
    const [saving, setSaving] = React.useState(false);
    const showError = useError();

    const save = async () => {
        setSaving(true);
        try {
            await request(`admin/api/rooms/${encodeURIComponent(room.id)}`, {
                method: 'PUT',
                json: {
                    name: draft.name,
                    layout: draft.layout,
                    message: draft.message,
                    calendar: draft.calendar,
                    hideTitles: draft.hideTitles,
                    location: draft.location,
                },
            });
            onSaved();
        } catch (e) {
            showError(e);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="lg" fullWidth>
            <DialogTitle>{t('room.edit.title')}</DialogTitle>
            <DialogContent>
                <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, pt: 1}}>
                    <TextField
                        label={t('room.edit.name')}
                        value={draft.name}
                        onChange={(e) => setDraft({...draft, name: e.target.value})}
                        slotProps={{htmlInput: {maxLength: 60}}}
                    />
                    {locations.length > 0 && (
                        <TextField
                            select
                            label={t('locations.location')}
                            value={draft.location}
                            onChange={(e) => setDraft({...draft, location: e.target.value})}
                            helperText={t('locations.roomHelp')}
                        >
                            {locations.map((l) => (
                                <MenuItem key={l.id} value={l.id}>
                                    {l.name}
                                </MenuItem>
                            ))}
                        </TextField>
                    )}
                    <TextField
                        label={t('room.edit.message')}
                        placeholder={t('room.edit.messagePlaceholder')}
                        value={draft.message}
                        onChange={(e) => setDraft({...draft, message: e.target.value})}
                        multiline
                        minRows={2}
                        slotProps={{htmlInput: {maxLength: 200}}}
                    />
                    <Alert severity="info" icon={<EventIcon />}>
                        {draft.calendar
                            ? t('room.edit.calendarLinked')
                            : t('room.edit.calendarNone')}
                    </Alert>
                    <Typography variant="subtitle2" sx={{mt: 1}}>
                        {t('room.edit.idle')}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{mt: -1.5}}>
                        {t('room.edit.idleText')}
                    </Typography>
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: {xs: '1fr 1fr', md: 'repeat(3, 1fr)'},
                            gap: 1.5,
                        }}
                    >
                        {Layouts.map((layout) => (
                            <LayoutOption
                                key={layout}
                                layout={layout}
                                selected={draft.layout === layout}
                                onSelect={() => setDraft({...draft, layout})}
                                preview={
                                    <IdleScreen
                                        room={draft}
                                        code={room.code}
                                        branding={branding}
                                        layout={layout}
                                        agenda={layout === 'countdown' ? demoAgenda : undefined}
                                    />
                                }
                            />
                        ))}
                    </Box>
                </Box>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t('common.cancel')}</Button>
                <Button variant="contained" onClick={save} disabled={saving || !draft.name.trim()}>
                    {t('common.save')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

/** Sample meeting for the countdown preview: starts in 4 minutes. */
const useDemoAgenda = (title: string): Agenda =>
    React.useMemo(() => {
        const start = Date.now() + 4 * 60_000 + 30_000;
        return {
            configured: true,
            events: [
                {
                    title,
                    start: new Date(start).toISOString(),
                    end: new Date(start + 60 * 60_000).toISOString(),
                    allDay: false,
                },
            ],
        };
    }, [title]);

const LayoutOption = ({
    layout,
    selected,
    onSelect,
    preview,
}: {
    layout: Layout;
    selected: boolean;
    onSelect: () => void;
    preview: React.ReactNode;
}) => {
    const {t} = useI18n();
    return (
        <Box
            role="radio"
            aria-checked={selected}
            tabIndex={0}
            onClick={onSelect}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect()}
            sx={{
                cursor: 'pointer',
                p: 1,
                borderRadius: 2,
                border: 2,
                borderColor: selected ? 'primary.main' : 'divider',
                transition: 'border-color 150ms',
                '&:hover': {borderColor: selected ? 'primary.main' : 'text.secondary'},
            }}
        >
            <ScaledFrame>{preview}</ScaledFrame>
            <Typography variant="subtitle2" sx={{mt: 1}}>
                {t(`layout.${layout}` as TranslationKey)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
                {t(`layout.${layout}.text` as TranslationKey)}
            </Typography>
        </Box>
    );
};

const ColorField = ({
    label,
    value,
    fallback,
    onChange,
}: {
    label: string;
    value: string;
    fallback: string;
    onChange: (v: string) => void;
}) => (
    <Box sx={{display: 'flex', gap: 1, alignItems: 'center'}}>
        <Box
            component="input"
            type="color"
            value={value || fallback}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
            sx={{
                width: 48,
                height: 40,
                p: 0,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                bgcolor: 'transparent',
                cursor: 'pointer',
            }}
        />
        <TextField
            size="small"
            label={label}
            value={value}
            placeholder={fallback}
            onChange={(e) => onChange(e.target.value)}
            sx={{flex: 1}}
            slotProps={{htmlInput: {maxLength: 7}, inputLabel: {shrink: true}}}
        />
    </Box>
);

const SettingSwitch = ({
    checked,
    onChange,
    title,
    help,
}: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    title: string;
    help: string;
}) => (
    <FormControlLabel
        control={<Switch checked={checked} onChange={(_, c) => onChange(c)} />}
        label={
            <Box>
                <Typography variant="body2" sx={{fontWeight: 600}}>
                    {title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                    {help}
                </Typography>
            </Box>
        }
        sx={{alignItems: 'flex-start', m: 0, gap: 1, '& .MuiSwitch-root': {mt: -0.5}}}
    />
);

const BrandingTab = ({
    config,
    rooms,
    refetch,
}: {
    config: UIConfig;
    rooms: MeetingRoom[];
    refetch: Refresh;
}) => {
    const {t} = useI18n();
    const [draft, setDraft] = React.useState(config.branding);
    const [saving, setSaving] = React.useState(false);
    const fileInput = React.useRef<HTMLInputElement>(null);
    const {ask, dialog} = useConfirm();
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();
    const [swatches, setSwatches] = React.useState<string[]>([]);

    const colorsFromLogo = async (version = config.branding.logoVersion) => {
        try {
            const palette = await extractLogoPalette(logoUrl({...draft, logoVersion: version}));
            setSwatches(palette.swatches);
            setDraft((d) => ({
                ...d,
                logoVersion: version,
                primaryColor: palette.primary,
                backgroundColor: palette.background,
            }));
            enqueueSnackbar(t('branding.fromLogoDone'), {variant: 'info'});
        } catch {
            enqueueSnackbar(t('branding.fromLogoFailed'), {variant: 'warning'});
        }
    };

    React.useEffect(() => {
        setDraft((d) => ({...d, logoVersion: config.branding.logoVersion}));
    }, [config.branding.logoVersion]);

    const save = async (branding = draft) => {
        setSaving(true);
        try {
            await request('admin/api/branding', {
                method: 'PUT',
                json: {
                    companyName: branding.companyName,
                    primaryColor: branding.primaryColor,
                    backgroundColor: branding.backgroundColor,
                    hideRoomList: branding.hideRoomList,
                    rotateCodes: branding.rotateCodes,
                    language: branding.language,
                },
            });
            await refetch();
            enqueueSnackbar(t('branding.saved'), {variant: 'success'});
        } catch (e) {
            showError(e);
        } finally {
            setSaving(false);
        }
    };

    const upload = async (file: File) => {
        const body = new FormData();
        // Trim empty margins and scale it to a good size before uploading.
        body.set('logo', await prepareLogo(file).catch(() => file));
        try {
            const result = await request<{logoVersion?: number}>('admin/api/branding/logo', {
                method: 'POST',
                body,
            });
            await refetch();
            if (result?.logoVersion) void colorsFromLogo(result.logoVersion);
        } catch (e) {
            showError(e);
        }
    };

    const removeLogo = async () => {
        const ok = await ask({
            title: t('branding.removeLogoTitle'),
            text: t('branding.removeLogoText'),
            confirm: t('common.delete'),
        });
        if (!ok) return;
        try {
            await request('admin/api/branding/logo', {method: 'DELETE'});
            await refetch();
        } catch (e) {
            showError(e);
        }
    };

    const previewRoom = rooms[0] ?? {id: 'demo', name: 'Boardroom', message: '', code: '123456'};

    return (
        <>
            {dialog}
            <SectionHeader title={t('branding.title')} subtitle={t('branding.subtitle')} />
            <Box
                sx={{
                    display: 'grid',
                    gap: 3,
                    gridTemplateColumns: {xs: 'minmax(0, 1fr)', md: '380px minmax(0, 1fr)'},
                    alignItems: 'start',
                }}
            >
                <Card sx={{p: 3, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2.5}}>
                    <Box>
                        <Typography variant="subtitle2" sx={{mb: 1}}>
                            {t('branding.logo')}
                        </Typography>
                        <Box
                            sx={{
                                p: 2,
                                border: 1,
                                borderColor: 'divider',
                                borderRadius: 1.5,
                                display: 'grid',
                                gridTemplateColumns: 'minmax(0, 1fr)',
                                placeItems: 'center',
                                bgcolor: draft.backgroundColor || DefaultBackground,
                                mb: 1,
                            }}
                        >
                            <BrandLogo branding={draft} height={56} />
                        </Box>
                        <Box sx={{display: 'flex', gap: 1}}>
                            <Button
                                size="small"
                                variant="outlined"
                                startIcon={<UploadIcon />}
                                onClick={() => fileInput.current?.click()}
                            >
                                {t('branding.upload')}
                            </Button>
                            {config.branding.logoVersion > 0 && (
                                <>
                                    <Button
                                        size="small"
                                        startIcon={<AutoFixHighIcon />}
                                        onClick={() => void colorsFromLogo()}
                                    >
                                        {t('branding.fromLogo')}
                                    </Button>
                                    <Button size="small" color="error" onClick={removeLogo}>
                                        {t('common.delete')}
                                    </Button>
                                </>
                            )}
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                            {t('branding.logoHelp')}
                        </Typography>
                        <input
                            ref={fileInput}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg"
                            hidden
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void upload(file);
                                e.target.value = '';
                            }}
                        />
                    </Box>
                    <Divider />
                    <TextField
                        label={t('branding.company')}
                        value={draft.companyName}
                        onChange={(e) => setDraft({...draft, companyName: e.target.value})}
                        slotProps={{htmlInput: {maxLength: 60}}}
                    />
                    <ColorField
                        label={t('branding.accent')}
                        value={draft.primaryColor}
                        fallback={DefaultPrimary}
                        onChange={(primaryColor) => setDraft({...draft, primaryColor})}
                    />
                    {swatches.length > 1 && (
                        <Box>
                            <Typography variant="caption" color="text.secondary">
                                {t('branding.swatches')}
                            </Typography>
                            <Box sx={{display: 'flex', gap: 1, mt: 0.75, flexWrap: 'wrap'}}>
                                {swatches.map((color) => (
                                    <Tooltip key={color} title={color}>
                                        <Box
                                            component="button"
                                            aria-label={color}
                                            onClick={() =>
                                                setDraft({...draft, primaryColor: color})
                                            }
                                            sx={{
                                                width: 30,
                                                height: 30,
                                                borderRadius: '50%',
                                                bgcolor: color,
                                                cursor: 'pointer',
                                                border: 1,
                                                borderColor: 'divider',
                                                outline:
                                                    draft.primaryColor === color
                                                        ? '2px solid'
                                                        : 'none',
                                                outlineColor: 'text.primary',
                                                outlineOffset: 2,
                                            }}
                                        />
                                    </Tooltip>
                                ))}
                            </Box>
                        </Box>
                    )}
                    <ColorField
                        label={t('branding.background')}
                        value={draft.backgroundColor}
                        fallback={DefaultBackground}
                        onChange={(backgroundColor) => setDraft({...draft, backgroundColor})}
                    />
                    <Divider />
                    <TextField
                        select
                        label={t('branding.language')}
                        value={draft.language}
                        onChange={(e) => setDraft({...draft, language: e.target.value as Language})}
                        helperText={t('branding.languageHelp')}
                    >
                        <MenuItem value="nl">Nederlands</MenuItem>
                        <MenuItem value="en">English</MenuItem>
                    </TextField>
                    <SettingSwitch
                        checked={!draft.hideRoomList}
                        onChange={(checked) => setDraft({...draft, hideRoomList: !checked})}
                        title={t('branding.roomList')}
                        help={t('branding.roomListHelp')}
                    />
                    <SettingSwitch
                        checked={draft.rotateCodes}
                        onChange={(rotateCodes) => setDraft({...draft, rotateCodes})}
                        title={t('branding.rotate')}
                        help={t('branding.rotateHelp')}
                    />
                    <Box sx={{display: 'flex', gap: 1, justifyContent: 'space-between'}}>
                        <Button
                            onClick={() => {
                                const reset = {...draft, primaryColor: '', backgroundColor: ''};
                                setDraft(reset);
                                void save(reset);
                            }}
                        >
                            {t('branding.defaults')}
                        </Button>
                        <Button variant="contained" onClick={() => save()} disabled={saving}>
                            {t('common.save')}
                        </Button>
                    </Box>
                </Card>
                <Box sx={{position: {md: 'sticky'}, top: 90}}>
                    <Typography variant="subtitle2" sx={{mb: 1}}>
                        {t('branding.preview')}
                    </Typography>
                    <Box sx={{border: 1, borderColor: 'divider', borderRadius: 1.5}}>
                        <ScaledFrame>
                            <IdleScreen
                                room={previewRoom}
                                code={previewRoom.code}
                                branding={draft}
                                layout="welcome"
                            />
                        </ScaledFrame>
                    </Box>
                </Box>
            </Box>
        </>
    );
};

interface IntegrationSettings {
    weather: {enabled: boolean; place: string; latitude: number; longitude: number};
    sharepoint: {
        enabled: boolean;
        tenantId: string;
        clientId: string;
        clientSecret?: string;
        siteUrl: string;
        maxItems: number;
        hasSecret: boolean;
    };
}

const IntegrationCard = ({
    icon,
    title,
    text,
    enabled,
    onToggle,
    children,
}: React.PropsWithChildren<{
    icon: React.ReactNode;
    title: string;
    text: string;
    enabled?: boolean;
    onToggle?: (enabled: boolean) => void;
}>) => {
    const {t} = useI18n();
    return (
        <Card sx={{p: 3}}>
            <Box sx={{display: 'flex', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap'}}>
                <Box
                    sx={{
                        width: 44,
                        height: 44,
                        borderRadius: 2,
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr)',
                        placeItems: 'center',
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        flexShrink: 0,
                    }}
                >
                    {icon}
                </Box>
                <Box sx={{flex: 1, minWidth: 200}}>
                    <Typography variant="h6">{title}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {text}
                    </Typography>
                </Box>
                {onToggle && (
                    <FormControlLabel
                        control={<Switch checked={!!enabled} onChange={(_, c) => onToggle(c)} />}
                        label={t('integrations.enabled')}
                    />
                )}
            </Box>
            {children && (
                <Box sx={{mt: 2.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2}}>
                    {children}
                </Box>
            )}
        </Card>
    );
};

const IntegrationsTab = ({onGoLocations}: {onGoLocations: () => void}) => {
    const {t} = useI18n();
    const [settings, setSettings] = React.useState<IntegrationSettings>();
    const [secret, setSecret] = React.useState('');
    const [testing, setTesting] = React.useState(false);
    const [testResult, setTestResult] = React.useState<{ok: boolean; text: string}>();
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();

    React.useEffect(() => {
        request<IntegrationSettings>('admin/api/integrations').then(setSettings, showError);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!settings) {
        return <CircularProgress />;
    }

    const sp = settings.sharepoint;
    const setSp = (patch: Partial<IntegrationSettings['sharepoint']>) =>
        setSettings({...settings, sharepoint: {...sp, ...patch}});

    const save = async () => {
        try {
            // Only the connection is stored here; weather and news are set per location.
            const saved = await request<IntegrationSettings>('admin/api/integrations', {
                method: 'PUT',
                json: {
                    weather: {enabled: false, place: '', latitude: 0, longitude: 0},
                    sharepoint: {
                        ...sp,
                        enabled: false,
                        siteUrl: '',
                        clientSecret: secret,
                    },
                },
            });
            setSettings(saved);
            setSecret('');
            enqueueSnackbar(t('integrations.saved'), {variant: 'success'});
        } catch (e) {
            showError(e);
        }
    };

    const test = async () => {
        setTesting(true);
        setTestResult(undefined);
        try {
            await request('admin/api/integrations/sharepoint/test', {method: 'POST', json: {}});
            setTestResult({ok: true, text: t('sharepoint.connOk')});
        } catch (e) {
            setTestResult({ok: false, text: e instanceof Error ? e.message : String(e)});
        } finally {
            setTesting(false);
        }
    };

    return (
        <>
            <SectionHeader title={t('integrations.title')} subtitle={t('integrations.subtitle')} />
            <Box sx={{display: 'grid', gap: 2.5}}>
                <Alert
                    severity="info"
                    icon={<ApartmentIcon />}
                    action={
                        <Button color="inherit" size="small" onClick={onGoLocations}>
                            {t('admin.tab.locations')}
                        </Button>
                    }
                >
                    {t('integrations.perLocation')}
                </Alert>

                <IntegrationCard
                    icon={<NewspaperIcon />}
                    title={t('sharepoint.connTitle')}
                    text={t('sharepoint.connText')}
                >
                    <Alert severity="info" sx={{whiteSpace: 'pre-line'}}>
                        {t('sharepoint.steps')}
                    </Alert>
                    <Box
                        sx={{
                            display: 'grid',
                            gap: 2,
                            gridTemplateColumns: {
                                xs: 'minmax(0, 1fr)',
                                md: 'repeat(3, minmax(0, 1fr))',
                            },
                        }}
                    >
                        <TextField
                            label={t('sharepoint.tenant')}
                            value={sp.tenantId}
                            onChange={(e) => setSp({tenantId: e.target.value})}
                        />
                        <TextField
                            label={t('sharepoint.client')}
                            value={sp.clientId}
                            onChange={(e) => setSp({clientId: e.target.value})}
                        />
                        <TextField
                            label={t('sharepoint.secret')}
                            type="password"
                            value={secret}
                            onChange={(e) => setSecret(e.target.value)}
                            placeholder={sp.hasSecret ? '••••••••' : ''}
                            helperText={sp.hasSecret ? t('sharepoint.secretSet') : undefined}
                            slotProps={{inputLabel: {shrink: sp.hasSecret || !!secret}}}
                            autoComplete="new-password"
                        />
                    </Box>
                    {testResult && (
                        <Alert severity={testResult.ok ? 'success' : 'error'}>
                            {testResult.text}
                        </Alert>
                    )}
                    <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center'}}>
                        <Button variant="contained" onClick={() => void save()}>
                            {t('common.save')}
                        </Button>
                        <Button
                            onClick={test}
                            disabled={testing || !sp.hasSecret}
                            startIcon={testing ? <CircularProgress size={16} /> : undefined}
                        >
                            {t('sharepoint.test')}
                        </Button>
                        {!sp.hasSecret && (
                            <Typography variant="caption" color="text.secondary">
                                {t('sharepoint.saveFirst')}
                            </Typography>
                        )}
                    </Box>
                </IntegrationCard>
            </Box>
        </>
    );
};

const CodeBlock = ({code}: {code: string}) => {
    const {t} = useI18n();
    const copy = useCopy();
    return (
        <Box
            sx={{
                position: 'relative',
                bgcolor: '#0f172a',
                color: '#e2e8f0',
                borderRadius: 1.5,
                p: 2,
                pr: 6,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 13,
                wordBreak: 'break-all',
                whiteSpace: 'pre-wrap',
            }}
        >
            {code}
            <Tooltip title={t('kiosk.copy')}>
                <IconButton
                    size="small"
                    onClick={() => copy(code, t('kiosk.copy'))}
                    sx={{position: 'absolute', top: 8, right: 8, color: '#e2e8f0'}}
                >
                    <ContentCopyIcon fontSize="small" />
                </IconButton>
            </Tooltip>
        </Box>
    );
};

const kioskCommand = (source: string, room?: MeetingRoom) =>
    room
        ? `curl -fsSL ${source} | sudo bash -s -- --url '${displayLink(room)}'`
        : `curl -fsSL ${source} | sudo bash -s -- --server ${serverUrl}`;

const Step = ({n, title, children}: React.PropsWithChildren<{n: number; title: string}>) => (
    <Box sx={{display: 'grid', gridTemplateColumns: '40px 1fr', gap: 2}}>
        <Box
            sx={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                placeItems: 'center',
                fontWeight: 700,
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
            }}
        >
            {n}
        </Box>
        <Box sx={{pt: 0.75, minWidth: 0}}>
            <Typography variant="subtitle1" sx={{fontWeight: 700, mb: 0.5}}>
                {title}
            </Typography>
            <Box
                sx={{
                    color: 'text.secondary',
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gap: 1.5,
                }}
            >
                {children}
            </Box>
        </Box>
    </Box>
);

const KioskInstructions = ({
    rooms,
    room: fixedRoom,
}: {
    rooms: MeetingRoom[];
    room?: MeetingRoom;
}) => {
    const {t} = useI18n();
    const [roomId, setRoomId] = React.useState(fixedRoom?.id ?? rooms[0]?.id ?? '');
    const room = fixedRoom ?? rooms.find(({id}) => id === roomId);
    return (
        <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3}}>
            <Step n={1} title={t('kiosk.step1')}>
                <Typography>{t('kiosk.step1.text', {server: serverUrl})}</Typography>
            </Step>
            <Step n={2} title={t('kiosk.step2')}>
                <Typography>
                    {t('kiosk.step2.text')}{' '}
                    <Link
                        href="https://www.raspberrypi.com/software/"
                        target="_blank"
                        rel="noreferrer"
                    >
                        raspberrypi.com/software
                    </Link>
                </Typography>
            </Step>
            <Step n={3} title={t('kiosk.step3')}>
                <Typography>{t('kiosk.step3.text')}</Typography>
            </Step>
            <Step n={4} title={t('kiosk.step4')}>
                {!fixedRoom && rooms.length > 0 && (
                    <TextField
                        select
                        size="small"
                        label={t('kiosk.step4.room')}
                        value={roomId}
                        onChange={(e) => setRoomId(e.target.value)}
                        sx={{maxWidth: 360, mt: 1}}
                    >
                        {rooms.map((r) => (
                            <MenuItem key={r.id} value={r.id}>
                                {r.name}
                            </MenuItem>
                        ))}
                    </TextField>
                )}
                <Typography>{t('kiosk.step4.text')}</Typography>
                <CodeBlock code={kioskCommand(`${serverUrl}/kiosk/setup.sh`, room)} />
                <Typography variant="body2">{t('kiosk.step4.git')}</Typography>
                <CodeBlock code={kioskCommand(`${REPO_RAW}/kiosk/setup.sh`, room)} />
            </Step>
            <Step n={5} title={t('kiosk.step5')}>
                <Typography>{t('kiosk.step5.text')}</Typography>
            </Step>
            <Step n={6} title={t('kiosk.step6')}>
                <Typography>{t('kiosk.step6.text', {room: room?.name ?? '—'})}</Typography>
                <Alert severity="info">{t('kiosk.change')}</Alert>
            </Step>
        </Box>
    );
};

const OverviewCard = ({locations}: {locations: Location[]}) => {
    const {t} = useI18n();
    const [key, setKey] = React.useState('');
    const [location, setLocation] = React.useState('');
    const copy = useCopy();
    const showError = useError();
    React.useEffect(() => {
        request<{key: string}>('admin/api/overview').then((r) => setKey(r.key), showError);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    if (!key) return null;
    const link = overviewUrl(key, location || undefined);
    return (
        <Card sx={{p: {xs: 2.5, sm: 4}, mb: 3, display: 'grid', gap: 2}}>
            <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5}}>
                <DashboardIcon color="primary" />
                <Typography variant="h6">{t('overview.adminTitle')}</Typography>
            </Box>
            <Typography color="text.secondary">{t('overview.adminText')}</Typography>
            {locations.length > 0 && (
                <TextField
                    select
                    size="small"
                    label={t('locations.location')}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    sx={{maxWidth: 360}}
                    slotProps={{inputLabel: {shrink: true}, select: {displayEmpty: true}}}
                >
                    <MenuItem value="">{t('overview.allLocations')}</MenuItem>
                    {locations.map((l) => (
                        <MenuItem key={l.id} value={l.id}>
                            {l.name}
                        </MenuItem>
                    ))}
                </TextField>
            )}
            <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}>
                <Button
                    variant="contained"
                    startIcon={<ContentCopyIcon />}
                    onClick={() => copy(link, t('overview.copied'))}
                >
                    {t('overview.copy')}
                </Button>
                <Button startIcon={<OpenInNewIcon />} href={link} target="_blank">
                    {t('rooms.openDisplay')}
                </Button>
            </Box>
            <Typography variant="body2" color="text.secondary">
                {t('overview.kiosk')}
            </Typography>
            <CodeBlock
                code={`curl -fsSL ${serverUrl}/kiosk/setup.sh | sudo bash -s -- --url '${link}'`}
            />
        </Card>
    );
};

const KioskTab = ({rooms, locations}: {rooms: MeetingRoom[]; locations: Location[]}) => {
    const {t} = useI18n();
    return (
        <>
            <SectionHeader title={t('kiosk.title')} subtitle={t('kiosk.subtitle')} />
            <DevicesPanel rooms={rooms} locations={locations} />
            <Alert severity="info" sx={{mb: 3}}>
                {t('kiosk.multiple')}
            </Alert>
            <Card sx={{p: {xs: 2.5, sm: 4}, mb: 3}}>
                <KioskInstructions rooms={rooms} />
            </Card>
            <OverviewCard locations={locations} />
        </>
    );
};
