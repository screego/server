import React from 'react';
import {alpha, Box, Button, Card, Typography} from '@mui/material';
import ApartmentIcon from '@mui/icons-material/Apartment';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CastConnectedIcon from '@mui/icons-material/CastConnected';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import TvIcon from '@mui/icons-material/Tv';
import {Branding, Location, MeetingRoom, request, RoomStatus} from './api';
import {useCanManageAll, useMe} from './adminShared';
import {TranslationKey, useI18n} from './i18n';

export type AdminPage =
    | 'start'
    | 'vestigingen'
    | 'ruimtes'
    | 'schermen'
    | 'huisstijl'
    | 'koppelingen'
    | 'beheerders'
    | 'backup';

const useSummary = () => {
    const [status, setStatus] = React.useState<Record<string, RoomStatus>>({});
    const [devices, setDevices] = React.useState<{online: number; total: number}>();
    React.useEffect(() => {
        const load = () => {
            request<Record<string, RoomStatus>>('admin/api/status').then(
                setStatus,
                () => undefined
            );
            request<{devices: {lastSeen: string}[]; now: string}>('admin/api/devices').then(
                ({devices, now}) =>
                    setDevices({
                        total: devices.length,
                        online: devices.filter(
                            (d) => Date.parse(now) - Date.parse(d.lastSeen) < 150_000
                        ).length,
                    }),
                () => undefined
            );
        };
        load();
        const handle = window.setInterval(load, 10_000);
        return () => window.clearInterval(handle);
    }, []);
    return {status, devices};
};

const Stat = ({
    icon,
    value,
    label,
    color,
    onClick,
}: {
    icon: React.ReactNode;
    value: React.ReactNode;
    label: string;
    color: string;
    onClick: () => void;
}) => (
    <Card
        component="button"
        onClick={onClick}
        sx={{
            p: 2.5,
            textAlign: 'left',
            font: 'inherit',
            color: 'text.primary',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            transition: 'transform 200ms, border-color 200ms',
            '&:hover': {transform: 'translateY(-2px)', borderColor: color},
        }}
    >
        <Box
            sx={{
                width: 48,
                height: 48,
                borderRadius: '14px',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                placeItems: 'center',
                bgcolor: alpha(color, 0.15),
                color,
                flexShrink: 0,
            }}
        >
            {icon}
        </Box>
        <Box>
            <Typography sx={{fontSize: 28, fontWeight: 800, lineHeight: 1.1}}>{value}</Typography>
            <Typography variant="body2" color="text.secondary">
                {label}
            </Typography>
        </Box>
    </Card>
);

/** The start page of the admin panel: what's going on and what still needs to be set up. */
export const AdminHome = ({
    rooms,
    locations,
    branding,
    go,
}: {
    rooms: MeetingRoom[];
    locations: Location[];
    branding: Branding;
    go: (page: AdminPage) => void;
}) => {
    const {t} = useI18n();
    const me = useMe();
    const canManageAll = useCanManageAll();
    const {status, devices} = useSummary();
    const live = Object.values(status).filter((s) => s.streaming.length).length;

    const steps: {key: TranslationKey; text: TranslationKey; done: boolean; page: AdminPage}[] = [
        {
            key: 'home.admin.step.location',
            text: 'home.admin.step.locationText',
            done: locations.length > 0,
            page: 'vestigingen',
        },
        {
            key: 'home.admin.step.room',
            text: 'home.admin.step.roomText',
            done: rooms.length > 0,
            page: 'ruimtes',
        },
        {
            key: 'home.admin.step.screen',
            text: 'home.admin.step.screenText',
            done: (devices?.total ?? 0) > 0,
            page: 'schermen',
        },
        {
            key: 'home.admin.step.calendar',
            text: 'home.admin.step.calendarText',
            done: rooms.some((r) => r.calendar),
            page: 'vestigingen',
        },
        ...(canManageAll
            ? [
                  {
                      key: 'home.admin.step.branding' as TranslationKey,
                      text: 'home.admin.step.brandingText' as TranslationKey,
                      done: branding.logoVersion > 0 || !!branding.primaryColor,
                      page: 'huisstijl' as AdminPage,
                  },
              ]
            : []),
    ];
    const next = steps.find((s) => !s.done);
    const doneCount = steps.filter((s) => s.done).length;

    return (
        <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3}}>
            <Box>
                <Typography variant="h4">
                    {t('home.admin.welcome', {name: me?.name || me?.username || ''})}
                </Typography>
                <Typography color="text.secondary">
                    {canManageAll
                        ? t('home.admin.subtitleAll')
                        : t('home.admin.subtitleLocations', {
                              locations: locations.map((l) => l.name).join(', '),
                          })}
                </Typography>
            </Box>

            <Box
                sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: {xs: '1fr 1fr', md: 'repeat(4, 1fr)'},
                }}
            >
                <Stat
                    icon={<CastConnectedIcon />}
                    value={live}
                    label={t('home.admin.live')}
                    color="#ef4444"
                    onClick={() => go('ruimtes')}
                />
                <Stat
                    icon={<TvIcon />}
                    value={devices ? `${devices.online}/${devices.total}` : '—'}
                    label={t('home.admin.screens')}
                    color="#22c55e"
                    onClick={() => go('schermen')}
                />
                <Stat
                    icon={<MeetingRoomIcon />}
                    value={rooms.length}
                    label={t('home.admin.rooms')}
                    color="#3b82f6"
                    onClick={() => go('ruimtes')}
                />
                <Stat
                    icon={<ApartmentIcon />}
                    value={locations.length}
                    label={t('home.admin.locations')}
                    color="#a855f7"
                    onClick={() => go('vestigingen')}
                />
            </Box>

            <Card sx={{p: {xs: 2.5, sm: 3}}}>
                <Box sx={{display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 2}}>
                    <Typography variant="h6">{t('home.admin.setup')}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {t('home.admin.progress', {done: doneCount, total: steps.length})}
                    </Typography>
                </Box>
                <Box
                    sx={{
                        height: 6,
                        borderRadius: 3,
                        bgcolor: 'action.hover',
                        mb: 2.5,
                        overflow: 'hidden',
                    }}
                >
                    <Box
                        sx={{
                            height: '100%',
                            width: `${(doneCount / steps.length) * 100}%`,
                            bgcolor: 'success.main',
                            transition: 'width 600ms',
                        }}
                    />
                </Box>
                <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1}}>
                    {steps.map((step) => {
                        const isNext = step === next;
                        return (
                            <Box
                                key={step.key}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    p: 1.5,
                                    borderRadius: 2.5,
                                    border: 1,
                                    borderColor: isNext ? 'primary.main' : 'transparent',
                                    bgcolor: isNext ? 'action.hover' : 'transparent',
                                }}
                            >
                                {step.done ? (
                                    <CheckCircleIcon color="success" />
                                ) : (
                                    <RadioButtonUncheckedIcon color="disabled" />
                                )}
                                <Box sx={{flex: 1}}>
                                    <Typography
                                        sx={{
                                            fontWeight: 700,
                                            textDecoration: step.done ? 'line-through' : 'none',
                                            opacity: step.done ? 0.6 : 1,
                                        }}
                                    >
                                        {t(step.key)}
                                    </Typography>
                                    {!step.done && (
                                        <Typography variant="body2" color="text.secondary">
                                            {t(step.text)}
                                        </Typography>
                                    )}
                                </Box>
                                <Button
                                    size="small"
                                    variant={isNext ? 'contained' : 'text'}
                                    endIcon={<ArrowForwardIcon />}
                                    onClick={() => go(step.page)}
                                >
                                    {step.done ? t('home.admin.open') : t('home.admin.do')}
                                </Button>
                            </Box>
                        );
                    })}
                </Box>
            </Card>
        </Box>
    );
};
