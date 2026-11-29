import React from 'react';
import {alpha, Box, Button, Link, Typography} from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CastIcon from '@mui/icons-material/Cast';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import {
    joinByCode,
    PublicLocation,
    PublicRoom,
    PublicRoomStatus,
    request,
    roomUrl,
    UIConfig,
} from './api';
import {BrandLogo, formatDate, formatTime, useNow} from './Brand';
import {CodeEntry, CodeResult, joinError} from './CodeEntry';
import {LanguageSwitch, useI18n} from './i18n';
import {brandColors, displayFont, pulse, rise} from './theme';
import {urlWithSlash} from './url';

const EASE = 'cubic-bezier(.2,.8,.2,1)';
const LIVE = '#ef4444';
const FREE = '#22c55e';

const useLiveStatus = () => {
    const [status, setStatus] = React.useState<Record<string, PublicRoomStatus>>({});
    React.useEffect(() => {
        const load = () =>
            request<Record<string, PublicRoomStatus>>('api/status').then(
                setStatus,
                () => undefined
            );
        void load();
        const handle = window.setInterval(load, 5000);
        return () => window.clearInterval(handle);
    }, []);
    return status;
};

export const LiveDot = ({color, size = 10}: {color: string; size?: number}) => (
    <Box
        component="span"
        sx={{
            position: 'relative',
            display: 'inline-flex',
            width: size,
            height: size,
            flexShrink: 0,
        }}
    >
        <Box
            component="span"
            sx={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                bgcolor: color,
                animation: `${pulse} 1.6s ease-out infinite`,
            }}
        />
        <Box
            component="span"
            sx={{
                position: 'relative',
                width: size,
                height: size,
                borderRadius: '50%',
                bgcolor: color,
            }}
        />
    </Box>
);

/** Three bars that bounce like an audio meter: "something is on air". */
const Equalizer = ({color}: {color: string}) => (
    <Box
        component="span"
        sx={{
            display: 'inline-flex',
            alignItems: 'flex-end',
            gap: '3px',
            height: 14,
            '& > span': {
                width: 3,
                borderRadius: 2,
                bgcolor: color,
                animation: 'rc-eq 900ms ease-in-out infinite',
            },
            '& > span:nth-of-type(2)': {animationDelay: '-300ms'},
            '& > span:nth-of-type(3)': {animationDelay: '-600ms'},
            '@keyframes rc-eq': {
                '0%, 100%': {height: '30%'},
                '50%': {height: '100%'},
            },
        }}
    >
        <span />
        <span />
        <span />
    </Box>
);

/** Slowly drifting blurred blobs in the brand color behind the page. */
const Aurora = ({color}: {color: string}) => (
    <Box
        aria-hidden
        sx={{
            position: 'fixed',
            inset: 0,
            zIndex: 0,
            overflow: 'hidden',
            pointerEvents: 'none',
            '& > div': {
                position: 'absolute',
                borderRadius: '50%',
                filter: 'blur(90px)',
                willChange: 'transform',
            },
            '@keyframes rc-drift-a': {
                '0%, 100%': {transform: 'translate(0, 0) scale(1)'},
                '50%': {transform: 'translate(-12vw, 8vh) scale(1.15)'},
            },
            '@keyframes rc-drift-b': {
                '0%, 100%': {transform: 'translate(0, 0) scale(1)'},
                '50%': {transform: 'translate(10vw, -10vh) scale(0.9)'},
            },
            '@media (prefers-reduced-motion: reduce)': {'& > div': {animation: 'none !important'}},
        }}
    >
        <Box
            sx={{
                width: '55vw',
                height: '55vw',
                top: '-25vw',
                right: '-15vw',
                bgcolor: alpha(color, 0.22),
                animation: 'rc-drift-a 26s ease-in-out infinite',
            }}
        />
        <Box
            sx={{
                width: '40vw',
                height: '40vw',
                bottom: '-22vw',
                left: '-12vw',
                bgcolor: alpha(color, 0.14),
                animation: 'rc-drift-b 32s ease-in-out infinite',
            }}
        />
    </Box>
);

/** A laptop that casts to a big screen: what RoomCast does, at a glance. */
const CastIllustration = ({color, onColor}: {color: string; onColor: string}) => (
    <Box
        aria-hidden
        sx={{
            position: 'relative',
            width: '100%',
            maxWidth: 480,
            aspectRatio: '1 / 0.92',
            mx: 'auto',
            perspective: '1200px',
            animation: `${rise} 800ms 150ms both ${EASE}`,
            '@media (prefers-reduced-motion: reduce)': {'& *': {animation: 'none !important'}},
        }}
    >
        <Box
            sx={{
                position: 'absolute',
                top: 0,
                left: '6%',
                right: '6%',
                aspectRatio: '16 / 10',
                borderRadius: '22px',
                p: '10px',
                bgcolor: 'background.paper',
                border: 1,
                borderColor: 'divider',
                boxShadow: `0 40px 90px -40px ${alpha(color, 0.75)}`,
                transform: 'rotateX(8deg) rotateY(-14deg)',
                animation: 'rc-float 7s ease-in-out infinite',
                '@keyframes rc-float': {
                    '0%, 100%': {transform: 'rotateX(8deg) rotateY(-14deg) translateY(0)'},
                    '50%': {transform: 'rotateX(6deg) rotateY(-10deg) translateY(-10px)'},
                },
            }}
        >
            <Box
                sx={{
                    position: 'relative',
                    height: '100%',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    background: `linear-gradient(135deg, ${color}, ${alpha(color, 0.55)} 55%, ${alpha(color, 0.25)})`,
                }}
            >
                <Box
                    sx={{
                        position: 'absolute',
                        inset: '14% 12%',
                        borderRadius: '10px',
                        bgcolor: alpha('#ffffff', 0.92),
                        p: '7%',
                        display: 'grid',
                        alignContent: 'start',
                        gap: '10px',
                        animation: 'rc-slide 6s ease-in-out infinite',
                        '@keyframes rc-slide': {
                            '0%, 8%': {opacity: 0, transform: 'translateX(-16px)'},
                            '16%, 84%': {opacity: 1, transform: 'none'},
                            '92%, 100%': {opacity: 0, transform: 'translateX(16px)'},
                        },
                        '& > .rc-line': {display: 'block', height: 10, borderRadius: 5},
                    }}
                >
                    <Box className="rc-line" sx={{width: '55%', bgcolor: alpha(color, 0.9)}} />
                    <Box className="rc-line" sx={{width: '85%', bgcolor: alpha('#0f172a', 0.14)}} />
                    <Box className="rc-line" sx={{width: '70%', bgcolor: alpha('#0f172a', 0.14)}} />
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'flex-end',
                            gap: '6%',
                            height: 46,
                            mt: 0.5,
                        }}
                    >
                        {[45, 70, 55, 95, 75].map((h, i) => (
                            <Box
                                key={i}
                                sx={{
                                    flex: 1,
                                    height: `${h}%`,
                                    borderRadius: '4px 4px 0 0',
                                    bgcolor: i === 3 ? color : alpha(color, 0.35),
                                }}
                            />
                        ))}
                    </Box>
                </Box>
            </Box>
        </Box>
        <Box
            sx={{
                position: 'absolute',
                left: '24%',
                bottom: '30%',
                width: 0,
                height: 0,
                '& > span': {
                    position: 'absolute',
                    left: -60,
                    top: -60,
                    width: 120,
                    height: 120,
                    borderRadius: '50%',
                    border: `3px solid ${color}`,
                    borderLeftColor: 'transparent',
                    borderBottomColor: 'transparent',
                    animation: 'rc-wave 2.4s ease-out infinite',
                    opacity: 0,
                },
                '& > span:nth-of-type(2)': {animationDelay: '0.8s'},
                '& > span:nth-of-type(3)': {animationDelay: '1.6s'},
                '@keyframes rc-wave': {
                    '0%': {transform: 'scale(0.3)', opacity: 0.9},
                    '100%': {transform: 'scale(1.6)', opacity: 0},
                },
            }}
        >
            <span />
            <span />
            <span />
        </Box>
        <Box
            sx={{
                position: 'absolute',
                left: 0,
                bottom: '4%',
                width: '38%',
                animation: 'rc-float-l 7s -2s ease-in-out infinite',
                '@keyframes rc-float-l': {
                    '0%, 100%': {transform: 'translateY(0)'},
                    '50%': {transform: 'translateY(-6px)'},
                },
            }}
        >
            <Box
                sx={{
                    aspectRatio: '16 / 10.5',
                    borderRadius: '10px 10px 3px 3px',
                    border: '6px solid',
                    borderColor: 'text.primary',
                    bgcolor: color,
                    display: 'grid',
                    placeItems: 'center',
                    boxShadow: `0 20px 40px -20px ${alpha(color, 0.9)}`,
                }}
            >
                <CastIcon sx={{color: onColor, fontSize: 34}} />
            </Box>
            <Box
                sx={{
                    height: 9,
                    mx: '-9%',
                    borderRadius: '2px 2px 9px 9px',
                    bgcolor: 'text.primary',
                    opacity: 0.85,
                }}
            />
        </Box>
    </Box>
);

const Steps = ({color}: {color: string}) => {
    const {t} = useI18n();
    const steps = [t('home.step1'), t('home.step2'), t('home.step3')];
    return (
        <Box
            component="ol"
            sx={{
                listStyle: 'none',
                p: 0,
                m: 0,
                mt: 3,
                display: 'flex',
                gap: {xs: 1.5, sm: 3},
                flexWrap: 'wrap',
            }}
        >
            {steps.map((step, i) => (
                <Box
                    component="li"
                    key={step}
                    sx={{display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary'}}
                >
                    <Box
                        sx={{
                            width: 24,
                            height: 24,
                            borderRadius: '50%',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: 12,
                            fontWeight: 800,
                            color,
                            border: `1.5px solid ${alpha(color, 0.5)}`,
                            bgcolor: alpha(color, 0.1),
                        }}
                    >
                        {i + 1}
                    </Box>
                    <Typography variant="body2" sx={{fontWeight: 600}}>
                        {step}
                    </Typography>
                </Box>
            ))}
        </Box>
    );
};

const RoomTile = ({
    room,
    index,
    status,
    accent,
}: {
    room: PublicRoom;
    index: number;
    status?: PublicRoomStatus;
    accent: string;
}) => {
    const {t} = useI18n();
    const live = !!status?.live;
    const ring = live ? LIVE : accent;
    const stateColor = live ? LIVE : status?.displays ? FREE : '#94a3b8';

    // A soft spotlight follows the pointer over the tile.
    const onMove = (e: React.PointerEvent<HTMLElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--x', `${e.clientX - rect.left}px`);
        e.currentTarget.style.setProperty('--y', `${e.clientY - rect.top}px`);
    };

    return (
        <Box
            component="a"
            href={roomUrl(room.id, 'share')}
            onPointerMove={onMove}
            sx={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                p: 3,
                pt: 2.5,
                minHeight: 200,
                borderRadius: '26px',
                border: 1,
                borderColor: live ? alpha(LIVE, 0.6) : 'divider',
                bgcolor: 'background.paper',
                color: 'text.primary',
                textDecoration: 'none',
                overflow: 'hidden',
                isolation: 'isolate',
                boxShadow: live ? `0 0 0 4px ${alpha(LIVE, 0.12)}` : 'none',
                transition: `transform 260ms ${EASE}, border-color 260ms, box-shadow 260ms`,
                animation: `${rise} 500ms ${index * 60}ms both ${EASE}`,
                '&::before': {
                    content: '""',
                    position: 'absolute',
                    inset: 0,
                    zIndex: -1,
                    opacity: 0,
                    transition: 'opacity 260ms',
                    background: `radial-gradient(420px circle at var(--x, 50%) var(--y, 50%), ${alpha(ring, 0.18)}, transparent 45%)`,
                },
                '&:hover, &:focus-visible': {
                    transform: 'translateY(-4px)',
                    borderColor: ring,
                    boxShadow: `0 28px 60px -32px ${ring}`,
                    outline: 'none',
                },
                '&:hover::before, &:focus-visible::before': {opacity: 1},
                '&:hover .rc-go': {transform: 'translateX(0)', opacity: 1},
                '&:hover .rc-num': {color: ring, opacity: 0.9},
            }}
        >
            <Box sx={{display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between'}}>
                <Typography
                    className="rc-num"
                    sx={{
                        fontFamily: displayFont,
                        fontSize: 56,
                        fontWeight: 800,
                        lineHeight: 1,
                        letterSpacing: '-0.05em',
                        color: 'text.secondary',
                        opacity: 0.22,
                        transition: 'color 260ms, opacity 260ms',
                        fontVariantNumeric: 'tabular-nums',
                    }}
                >
                    {String(index + 1).padStart(2, '0')}
                </Typography>
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        mt: 0.75,
                        px: 1.25,
                        py: 0.5,
                        borderRadius: 999,
                        bgcolor: alpha(stateColor, 0.12),
                    }}
                >
                    {live ? (
                        <Equalizer color={LIVE} />
                    ) : (
                        <Box sx={{width: 8, height: 8, borderRadius: '50%', bgcolor: stateColor}} />
                    )}
                    <Typography
                        variant="caption"
                        sx={{
                            fontWeight: 800,
                            letterSpacing: '0.06em',
                            color: live || status?.displays ? stateColor : 'text.secondary',
                        }}
                    >
                        {live
                            ? t('home.status.live')
                            : status?.displays
                              ? t('home.status.free')
                              : t('home.status.noDisplay')}
                    </Typography>
                </Box>
            </Box>
            <Typography
                sx={{
                    fontFamily: displayFont,
                    fontSize: 28,
                    fontWeight: 700,
                    letterSpacing: '-0.03em',
                    lineHeight: 1.1,
                    mt: 'auto',
                    mb: 1.5,
                    wordBreak: 'break-word',
                }}
            >
                {room.name}
            </Typography>
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    color: ring,
                    fontWeight: 700,
                    fontSize: 15,
                }}
            >
                {t('home.present')}
                <ArrowForwardIcon
                    className="rc-go"
                    fontSize="small"
                    sx={{
                        transform: 'translateX(-6px)',
                        opacity: 0.6,
                        transition: `transform 260ms ${EASE}, opacity 260ms`,
                    }}
                />
            </Box>
        </Box>
    );
};

const LocationPills = ({
    options,
    value,
    onChange,
    current,
    accent,
}: {
    options: {id: string; name: string}[];
    value: string;
    onChange: (id: string) => void;
    current: string;
    accent: string;
}) => {
    const {t} = useI18n();
    return (
        <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}>
            {[{id: '', name: t('home.allLocations')}, ...options].map((o) => {
                const selected = o.id === value;
                return (
                    <Box
                        key={o.id || 'all'}
                        component="button"
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange(o.id)}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.75,
                            px: 1.75,
                            py: 0.75,
                            borderRadius: 999,
                            border: 1,
                            borderColor: selected ? accent : 'divider',
                            bgcolor: selected ? alpha(accent, 0.14) : 'transparent',
                            color: selected ? 'text.primary' : 'text.secondary',
                            font: 'inherit',
                            fontWeight: 650,
                            fontSize: 14,
                            cursor: 'pointer',
                            transition: 'all 200ms',
                            '&:hover': {borderColor: accent, color: 'text.primary'},
                        }}
                    >
                        {o.id && o.id === current && (
                            <PlaceOutlinedIcon sx={{fontSize: 16, color: accent}} />
                        )}
                        {o.name}
                    </Box>
                );
            })}
        </Box>
    );
};

/** The start page; on the page of a location (/gent) only the rooms of that location. */
export const Home = ({config, location: fixed}: {config: UIConfig; location?: PublicLocation}) => {
    const {t, locale} = useI18n();
    const {branding, rooms, locations, currentLocation} = config;
    const c = brandColors(branding);
    const status = useLiveStatus();
    const now = useNow(10_000);
    const liveCount = rooms.filter(({id}) => status[id]?.live).length;
    const usedLocations = locations.filter((l) => rooms.some((r) => r.location === l.id));
    // Start with the rooms of the location whose network this device is on.
    const [chosen, setLocation] = React.useState(
        usedLocations.some((l) => l.id === currentLocation) ? currentLocation : ''
    );
    const location = fixed?.id ?? chosen;
    const here = fixed ?? locations.find((l) => l.id === currentLocation);
    const shown = location ? rooms.filter((r) => r.location === location) : rooms;

    React.useEffect(() => {
        const name = [branding.companyName, fixed?.name].filter(Boolean).join(' ');
        document.title = name ? `${name} · RoomCast` : 'RoomCast';
    }, [branding.companyName, fixed?.name]);

    const submitCode = async (code: string): Promise<CodeResult> => {
        try {
            const room = await joinByCode(code);
            window.location.href = roomUrl(room.id, 'share', room.code);
            return 'ok';
        } catch (e) {
            return joinError(e);
        }
    };

    return (
        <Box
            sx={{minHeight: '100%', display: 'flex', flexDirection: 'column', position: 'relative'}}
        >
            <Aurora color={c.primary} />
            <Box
                component="header"
                sx={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    px: {xs: 3, md: 6},
                    py: 3,
                }}
            >
                <BrandLogo branding={branding} height={36} />
                <Box sx={{display: 'flex', alignItems: 'center', gap: {xs: 1.5, sm: 3}}}>
                    {here && (
                        <Box
                            sx={{
                                display: {xs: 'none', sm: 'flex'},
                                alignItems: 'center',
                                gap: 0.75,
                                px: 1.5,
                                py: 0.6,
                                borderRadius: 999,
                                border: 1,
                                borderColor: 'divider',
                                bgcolor: 'background.paper',
                            }}
                        >
                            <PlaceOutlinedIcon sx={{fontSize: 18, color: c.primary}} />
                            <Typography variant="body2" sx={{fontWeight: 650}}>
                                {here.name}
                            </Typography>
                        </Box>
                    )}
                    <Box sx={{textAlign: 'right', display: {xs: 'none', sm: 'block'}}}>
                        <Typography
                            sx={{
                                fontFamily: displayFont,
                                fontWeight: 700,
                                fontSize: 22,
                                lineHeight: 1,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                        >
                            {formatTime(now, locale)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {formatDate(now, locale)}
                        </Typography>
                    </Box>
                    <LanguageSwitch />
                </Box>
            </Box>

            <Box
                component="main"
                sx={{
                    position: 'relative',
                    zIndex: 1,
                    flex: 1,
                    width: '100%',
                    maxWidth: 1240,
                    mx: 'auto',
                    px: {xs: 3, md: 6},
                    pt: {xs: 3, md: 6},
                    pb: 6,
                }}
            >
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: {xs: '1fr', md: '1.15fr 0.85fr'},
                        gap: {xs: 4, md: 6},
                        alignItems: 'center',
                        mb: {xs: 6, md: 9},
                    }}
                >
                    <Box sx={{minWidth: 0, containerType: 'inline-size'}}>
                        <Typography
                            variant="overline"
                            sx={{color: c.primary, display: 'flex', alignItems: 'center', gap: 1}}
                        >
                            {liveCount > 0 && <LiveDot color={c.primary} size={8} />}
                            {liveCount === 1
                                ? t('home.liveOne')
                                : liveCount > 1
                                  ? t('home.liveMany', {count: liveCount})
                                  : [branding.companyName, fixed?.name]
                                        .filter(Boolean)
                                        .join(' · ') || t('home.tagline')}
                        </Typography>
                        <Typography
                            component="h1"
                            sx={{
                                fontFamily: displayFont,
                                fontWeight: 800,
                                // Scales with the column, so both lines fit in every language.
                                fontSize: 'min(100px, 13.5cqi)',
                                lineHeight: 0.95,
                                letterSpacing: '-0.05em',
                                mt: 1,
                                mb: 3,
                                animation: `${rise} 600ms both ${EASE}`,
                            }}
                        >
                            <Box component="span" sx={{display: 'block', whiteSpace: 'nowrap'}}>
                                {t('home.title1')}
                            </Box>
                            <Box component="span" sx={{display: 'block', whiteSpace: 'nowrap'}}>
                                <Box
                                    component="span"
                                    sx={{
                                        backgroundImage: `linear-gradient(100deg, ${c.primary} 20%, ${alpha(c.primary, 0.5)} 50%, ${c.primary} 80%)`,
                                        backgroundSize: '200% 100%',
                                        WebkitBackgroundClip: 'text',
                                        backgroundClip: 'text',
                                        color: 'transparent',
                                        animation: 'rc-shine 6s linear infinite',
                                        '@keyframes rc-shine': {
                                            from: {backgroundPosition: '200% 0'},
                                            to: {backgroundPosition: '0% 0'},
                                        },
                                    }}
                                >
                                    {t('home.title2')}
                                </Box>
                                ?
                            </Box>
                        </Typography>
                        <Typography
                            sx={{color: 'text.secondary', fontSize: 18, maxWidth: 520, mb: 4}}
                        >
                            {t('home.subtitle')}
                        </Typography>

                        <Box
                            sx={{
                                display: 'inline-block',
                                maxWidth: '100%',
                                p: {xs: 2.5, sm: 3.5},
                                borderRadius: '30px',
                                border: 1,
                                borderColor: 'divider',
                                bgcolor: c.glass,
                                backdropFilter: 'blur(18px) saturate(140%)',
                                boxShadow: `0 30px 80px -50px ${c.primary}`,
                            }}
                        >
                            <CodeEntry accent={c.primary} onSubmit={submitCode} />
                            <Steps color={c.primary} />
                        </Box>
                    </Box>
                    <Box sx={{display: {xs: 'none', md: 'block'}}}>
                        <CastIllustration color={c.primary} onColor={c.onPrimary} />
                    </Box>
                </Box>

                {!branding.hideRoomList && (
                    <>
                        {rooms.length > 0 && (
                            <Box
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 2,
                                    flexWrap: 'wrap',
                                    mb: 2.5,
                                }}
                            >
                                <Typography variant="overline" color="text.secondary">
                                    {t('home.orChoose')}
                                </Typography>
                                {!fixed && usedLocations.length > 1 && (
                                    <LocationPills
                                        options={usedLocations}
                                        value={location}
                                        onChange={setLocation}
                                        current={currentLocation}
                                        accent={c.primary}
                                    />
                                )}
                            </Box>
                        )}
                        {rooms.length === 0 ? (
                            <Box
                                sx={{
                                    p: 6,
                                    borderRadius: '26px',
                                    border: 1,
                                    borderStyle: 'dashed',
                                    borderColor: 'divider',
                                    textAlign: 'center',
                                }}
                            >
                                <Typography variant="h5" sx={{mb: 1}}>
                                    {t('home.noRooms.title')}
                                </Typography>
                                <Typography color="text.secondary">
                                    <Link href={`${urlWithSlash}admin`} color="inherit">
                                        {t('home.noRooms.text')}
                                    </Link>
                                </Typography>
                            </Box>
                        ) : (
                            <Box
                                key={location}
                                sx={{
                                    display: 'grid',
                                    gap: 2.5,
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                                }}
                            >
                                {shown.map((room, index) => (
                                    <RoomTile
                                        key={room.id}
                                        room={room}
                                        index={index}
                                        status={status[room.id]}
                                        accent={c.primary}
                                    />
                                ))}
                            </Box>
                        )}
                    </>
                )}
            </Box>

            <Box
                component="footer"
                sx={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: {xs: 3, md: 6},
                    py: 3,
                    color: 'text.secondary',
                }}
            >
                <Link
                    href="https://github.com/Innovits/RoomCast"
                    target="_blank"
                    rel="noreferrer"
                    variant="caption"
                    color="inherit"
                >
                    RoomCast
                    {config.version && config.version !== 'local' ? ` ${config.version}` : ''} ·
                    GitHub
                </Link>
                <Button
                    size="small"
                    href={`${urlWithSlash}admin`}
                    sx={{color: 'inherit', fontSize: 12, minWidth: 0, px: 1}}
                >
                    {t('common.admin')}
                </Button>
            </Box>
        </Box>
    );
};
