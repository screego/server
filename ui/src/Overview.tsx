import React from 'react';
import {Box, Typography} from '@mui/material';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import {
    AgendaEvent,
    ApiError,
    Overview as OverviewData,
    OverviewRoom,
    presentHost,
    request,
    UIConfig,
} from './api';
import {BrandLogo, formatDate, formatTime, useNow} from './Brand';
import {LiveDot} from './Home';
import {Translate, useI18n} from './i18n';
import {FitToViewport, DESIGN_HEIGHT, DESIGN_WIDTH} from './IdleScreen';
import {IdentifyOverlay, reportStatus, useDeviceHeartbeat} from './device';
import {brandColors, displayFont} from './theme';

const params = new URLSearchParams(window.location.search);
const overviewKey = params.get('key') ?? '';
const locationFilter = params.get('location') ?? '';
const host = presentHost(locationFilter || undefined);

const ROWS_PER_PAGE = 9;
const PAGE_SECONDS = 15;
const SOON_MINUTES = 15;
const GREEN = '#22c55e';
const RED = '#ef4444';
const AMBER = '#f59e0b';
const EASE = 'cubic-bezier(.2,.8,.2,1)';

type Colors = ReturnType<typeof brandColors>;

const useOverview = () => {
    const [data, setData] = React.useState<OverviewData>();
    const [denied, setDenied] = React.useState(false);
    React.useEffect(() => {
        let active = true;
        const query = new URLSearchParams({key: overviewKey});
        if (locationFilter) query.set('location', locationFilter);
        const load = () =>
            request<OverviewData>(`api/overview?${query}`).then(
                (d) => active && setData(d),
                (e) => active && e instanceof ApiError && e.status === 401 && setDenied(true)
            );
        void load();
        const handle = window.setInterval(load, 20_000);
        return () => {
            active = false;
            window.clearInterval(handle);
        };
    }, []);
    return {data, denied};
};

type RoomState =
    | {kind: 'live'; names: string[]; current?: AgendaEvent}
    | {kind: 'busy'; current: AgendaEvent}
    | {kind: 'soon'; next: AgendaEvent}
    | {kind: 'free'; next?: AgendaEvent}
    | {kind: 'none'};

const todayEvents = (room: OverviewRoom, now: Date) =>
    room.events
        .filter((e) => !e.allDay && new Date(e.start).toDateString() === now.toDateString())
        .sort((a, b) => a.start.localeCompare(b.start));

const roomState = (room: OverviewRoom, now: Date): RoomState => {
    const t = now.getTime();
    const events = todayEvents(room, now);
    const current = events.find((e) => Date.parse(e.start) <= t && Date.parse(e.end) > t);
    if (room.live) return {kind: 'live', names: room.presenters, current};
    if (current) return {kind: 'busy', current};
    if (!room.configured) return {kind: 'none'};
    const next = events.find((e) => Date.parse(e.start) > t);
    if (next && Date.parse(next.start) - t <= SOON_MINUTES * 60_000) return {kind: 'soon', next};
    return {kind: 'free', next};
};

const stateLabel = (state: RoomState, t: Translate, locale: string) => {
    const time = (iso: string) => formatTime(new Date(iso), locale);
    switch (state.kind) {
        case 'live':
            return {
                color: RED,
                label: t('overview.live'),
                detail: state.names.length ? state.names.join(', ') : t('overview.presenting'),
            };
        case 'busy':
            return {
                color: RED,
                label: t('overview.busy'),
                detail: t('idle.countdown.until', {time: time(state.current.end)}),
            };
        case 'soon':
            return {
                color: AMBER,
                label: t('overview.soon'),
                detail: t('idle.countdown.at', {time: time(state.next.start)}),
            };
        case 'free':
            return {
                color: GREEN,
                label: t('overview.free'),
                detail: state.next
                    ? t('idle.countdown.until', {time: time(state.next.start)})
                    : t('idle.countdown.restOfDay'),
            };
        case 'none':
            return {color: GREEN, label: t('overview.free'), detail: t('overview.noCalendar')};
    }
};

/** Hours shown on the timeline: 6:00-20:00, wider when meetings fall outside. */
const timelineRange = (rooms: OverviewRoom[], now: Date) => {
    let start = 6;
    let end = 20;
    rooms.forEach((room) =>
        todayEvents(room, now).forEach((e) => {
            const s = new Date(e.start);
            const en = new Date(e.end);
            start = Math.min(start, s.getHours());
            end = Math.max(
                end,
                en.toDateString() === now.toDateString()
                    ? Math.ceil(en.getHours() + en.getMinutes() / 60)
                    : 24
            );
        })
    );
    start = Math.min(start, now.getHours());
    end = Math.max(end, now.getHours() + 1);
    return {start: Math.max(0, start), end: Math.min(24, end)};
};

const NAME_WIDTH = 560;

const Row = ({
    room,
    c,
    now,
    range,
    index,
}: {
    room: OverviewRoom;
    c: Colors;
    now: Date;
    range: {start: number; end: number};
    index: number;
}) => {
    const {t, locale} = useI18n();
    const state = roomState(room, now);
    const {color, label, detail} = stateLabel(state, t, locale);
    const dayStart = new Date(now);
    dayStart.setHours(range.start, 0, 0, 0);
    const span = (range.end - range.start) * 3_600_000;
    const pos = (iso: string) =>
        Math.min(100, Math.max(0, ((Date.parse(iso) - dayStart.getTime()) / span) * 100));
    const t0 = now.getTime();
    const live = state.kind === 'live';

    return (
        <Box
            className="rc-row"
            sx={{
                display: 'flex',
                alignItems: 'stretch',
                minHeight: 0,
                borderRadius: '22px',
                bgcolor: c.glass,
                border: `2px solid ${live ? `${RED}88` : c.border}`,
                boxShadow: live ? `0 0 60px -20px ${RED}` : 'none',
                overflow: 'hidden',
                animation: `rc-row-in 600ms ${index * 60}ms ${EASE} both`,
                transition: `border-color 600ms ${EASE}, box-shadow 600ms ${EASE}`,
                '@keyframes rc-row-in': {
                    from: {opacity: 0, transform: 'translateY(14px)'},
                    to: {opacity: 1, transform: 'none'},
                },
            }}
        >
            <Box
                sx={{
                    width: 10,
                    bgcolor: color,
                    flexShrink: 0,
                    transition: `background-color 600ms`,
                }}
            />
            <Box
                sx={{
                    width: NAME_WIDTH - 10,
                    flexShrink: 0,
                    px: '30px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    minWidth: 0,
                }}
            >
                <Typography
                    noWrap
                    sx={{
                        fontSize: 38,
                        fontWeight: 700,
                        color: c.text,
                        letterSpacing: '-0.02em',
                        lineHeight: 1.1,
                    }}
                >
                    {room.name}
                </Typography>
                <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5, mt: 0.75, minWidth: 0}}>
                    {live ? (
                        <LiveDot color={RED} size={14} />
                    ) : (
                        <Box
                            sx={{
                                width: 14,
                                height: 14,
                                borderRadius: '50%',
                                bgcolor: color,
                                flexShrink: 0,
                            }}
                        />
                    )}
                    <Typography
                        sx={{
                            fontSize: 24,
                            fontWeight: 800,
                            color,
                            letterSpacing: '0.1em',
                            textTransform: 'uppercase',
                            flexShrink: 0,
                        }}
                    >
                        {label}
                    </Typography>
                    <Typography noWrap sx={{fontSize: 26, color: c.muted, minWidth: 0}}>
                        · {detail}
                    </Typography>
                </Box>
            </Box>
            <Box sx={{flex: 1, position: 'relative', my: '18px', mr: '24px', minWidth: 0}}>
                {todayEvents(room, now).map((e) => {
                    const left = pos(e.start);
                    const width = Math.max(0.6, pos(e.end) - left);
                    const past = Date.parse(e.end) <= t0;
                    const current = Date.parse(e.start) <= t0 && !past;
                    return (
                        <Box
                            key={e.start + e.title}
                            sx={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: `${left}%`,
                                width: `${width}%`,
                                borderRadius: '14px',
                                px: 1.5,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                overflow: 'hidden',
                                bgcolor: current
                                    ? `${RED}e6`
                                    : past
                                      ? `${c.text}12`
                                      : `${c.primary}38`,
                                border: `2px solid ${current ? RED : past ? 'transparent' : `${c.primary}80`}`,
                                opacity: past ? 0.55 : 1,
                                transition: `background-color 600ms, opacity 600ms`,
                            }}
                        >
                            <Typography
                                noWrap
                                sx={{
                                    fontSize: 21,
                                    fontWeight: 700,
                                    color: current ? '#fff' : c.text,
                                    lineHeight: 1.15,
                                }}
                            >
                                {e.title || t('idle.busy')}
                            </Typography>
                            <Typography
                                noWrap
                                sx={{
                                    fontSize: 17,
                                    color: current ? 'rgba(255,255,255,0.85)' : c.muted,
                                    fontVariantNumeric: 'tabular-nums',
                                }}
                            >
                                {formatTime(new Date(e.start), locale)}–
                                {formatTime(new Date(e.end), locale)}
                            </Typography>
                        </Box>
                    );
                })}
                {!room.configured && (
                    <Box
                        sx={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: '14px',
                            border: `2px dashed ${c.border}`,
                        }}
                    />
                )}
            </Box>
        </Box>
    );
};

const Invalid = ({c}: {c: Colors}) => {
    const {t} = useI18n();
    return (
        <Box sx={{height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center'}}>
            <Box>
                <LinkOffIcon sx={{fontSize: 120, color: c.muted, mb: 3}} />
                <Typography sx={{fontSize: 64, fontWeight: 700, color: c.text}}>
                    {t('display.invalidLink.title')}
                </Typography>
                <Typography sx={{fontSize: 32, color: c.muted}}>{t('overview.invalid')}</Typography>
            </Box>
        </Box>
    );
};

export const Overview = ({config}: {config: UIConfig}) => {
    const {t, locale} = useI18n();
    const {branding} = config;
    const c = brandColors(branding);
    const now = useNow(1000);
    const {data, denied} = useOverview();
    const {identify} = useDeviceHeartbeat({
        key: overviewKey,
        location: locationFilter || undefined,
        kiosk: params.get('kiosk') === '1',
    });
    React.useEffect(() => {
        reportStatus(
            denied
                ? t('device.status.denied')
                : data
                  ? t('device.status.overview', {count: data.rooms.length})
                  : ''
        );
    }, [denied, data, t]);
    const [page, setPage] = React.useState(0);

    const locationName = (id: string) =>
        (data?.locations ?? config.locations).find((l) => l.id === id)?.name ?? '';
    const title = locationFilter
        ? locationName(locationFilter) || t('overview.title')
        : t('overview.title');

    React.useEffect(() => {
        document.title = title;
    }, [title]);

    // Group rooms per location (in the order of the locations), rooms without a location last.
    const rooms = data?.rooms ?? [];
    const order = (data?.locations ?? []).map((l) => l.id);
    const sorted = [...rooms].sort(
        (a, b) => (order.indexOf(a.location) + 1 || 999) - (order.indexOf(b.location) + 1 || 999)
    );
    const pages: OverviewRoom[][] = [];
    for (let i = 0; i < sorted.length; i += ROWS_PER_PAGE)
        pages.push(sorted.slice(i, i + ROWS_PER_PAGE));
    const pageCount = Math.max(1, pages.length);

    React.useEffect(() => {
        if (pageCount < 2) return;
        const handle = window.setInterval(
            () => setPage((p) => (p + 1) % pageCount),
            PAGE_SECONDS * 1000
        );
        return () => window.clearInterval(handle);
    }, [pageCount]);

    const visible = pages[page % pageCount] ?? [];
    const range = timelineRange(rooms, now);
    const hours = Array.from({length: range.end - range.start + 1}, (_, i) => range.start + i);
    const nowPos =
        ((now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600 - range.start) /
            (range.end - range.start)) *
        100;
    const counts = rooms.reduce(
        (acc, room) => {
            const kind = roomState(room, now).kind;
            if (kind === 'live') acc.live++;
            else if (kind === 'busy') acc.busy++;
            else acc.free++;
            return acc;
        },
        {free: 0, busy: 0, live: 0}
    );
    const showGroups = !locationFilter && (data?.locations.length ?? 0) > 1;

    const glow = `radial-gradient(1200px 700px at 85% 0%, ${c.primary}2e, transparent 60%), radial-gradient(${c.grid} 2px, transparent 2px)`;

    // Items per page with location headers in between.
    const items: React.ReactNode[] = [];
    let lastLocation: string | undefined;
    visible.forEach((room, i) => {
        if (showGroups && room.location !== lastLocation) {
            lastLocation = room.location;
            items.push(
                <Typography
                    key={`loc-${room.location}-${i}`}
                    sx={{
                        fontSize: 22,
                        fontWeight: 800,
                        letterSpacing: '0.14em',
                        textTransform: 'uppercase',
                        color: c.primary,
                        pl: '4px',
                        mt: i === 0 ? 0 : 1,
                    }}
                >
                    {locationName(room.location) || t('overview.otherRooms')}
                </Typography>
            );
        }
        items.push(<Row key={room.id} room={room} c={c} now={now} range={range} index={i} />);
    });

    return (
        <FitToViewport background={c.background}>
            <IdentifyOverlay name={identify} detail={title} />
            <Box
                sx={{
                    width: DESIGN_WIDTH,
                    height: DESIGN_HEIGHT,
                    bgcolor: c.background,
                    backgroundImage: glow,
                    backgroundSize: 'auto, 36px 36px',
                    color: c.text,
                    overflow: 'hidden',
                    p: '56px 64px 44px',
                    display: 'flex',
                    flexDirection: 'column',
                    '& .MuiTypography-root': {fontFamily: displayFont},
                }}
            >
                {denied ? (
                    <Invalid c={c} />
                ) : (
                    <>
                        <Box sx={{display: 'flex', alignItems: 'center', gap: 5, mb: '34px'}}>
                            <BrandLogo branding={branding} height={72} />
                            <Box sx={{flex: 1, minWidth: 0}}>
                                <Typography
                                    noWrap
                                    sx={{
                                        fontSize: 60,
                                        fontWeight: 800,
                                        letterSpacing: '-0.04em',
                                        lineHeight: 1,
                                    }}
                                >
                                    {title}
                                </Typography>
                                <Box sx={{display: 'flex', gap: 3, mt: 1.25}}>
                                    {(
                                        [
                                            [GREEN, t('overview.countFree', {count: counts.free})],
                                            [RED, t('overview.countBusy', {count: counts.busy})],
                                            ...(counts.live
                                                ? [
                                                      [
                                                          RED,
                                                          t('overview.countLive', {
                                                              count: counts.live,
                                                          }),
                                                      ],
                                                  ]
                                                : []),
                                        ] as [string, string][]
                                    ).map(([color, text]) => (
                                        <Box
                                            key={text}
                                            sx={{display: 'flex', alignItems: 'center', gap: 1.25}}
                                        >
                                            <Box
                                                sx={{
                                                    width: 14,
                                                    height: 14,
                                                    borderRadius: '50%',
                                                    bgcolor: color,
                                                }}
                                            />
                                            <Typography
                                                sx={{fontSize: 26, color: c.muted, fontWeight: 600}}
                                            >
                                                {text}
                                            </Typography>
                                        </Box>
                                    ))}
                                </Box>
                            </Box>
                            <Box sx={{textAlign: 'right'}}>
                                <Typography
                                    sx={{
                                        fontSize: 96,
                                        fontWeight: 700,
                                        lineHeight: 0.95,
                                        letterSpacing: '-0.04em',
                                        fontVariantNumeric: 'tabular-nums',
                                    }}
                                >
                                    {formatTime(now, locale)}
                                </Typography>
                                <Typography sx={{fontSize: 28, color: c.muted}}>
                                    {formatDate(now, locale)}
                                </Typography>
                            </Box>
                        </Box>

                        {/* Hour scale */}
                        <Box sx={{display: 'flex', height: 34, mb: 1}}>
                            <Box sx={{width: NAME_WIDTH, flexShrink: 0}} />
                            <Box sx={{flex: 1, position: 'relative', mr: '24px'}}>
                                {hours.map((h) => (
                                    <Typography
                                        key={h}
                                        sx={{
                                            position: 'absolute',
                                            left: `${((h - range.start) / (range.end - range.start)) * 100}%`,
                                            transform: 'translateX(-50%)',
                                            fontSize: 20,
                                            fontWeight: 600,
                                            color: c.muted,
                                            fontVariantNumeric: 'tabular-nums',
                                        }}
                                    >
                                        {String(h).padStart(2, '0')}
                                    </Typography>
                                ))}
                            </Box>
                        </Box>

                        <Box sx={{flex: 1, position: 'relative', minHeight: 0}}>
                            {/* Hour grid lines and the "now" line over all rows */}
                            <Box
                                sx={{
                                    position: 'absolute',
                                    top: 0,
                                    bottom: 0,
                                    left: NAME_WIDTH,
                                    right: '24px',
                                    pointerEvents: 'none',
                                    zIndex: 1,
                                }}
                            >
                                {hours.map((h) => (
                                    <Box
                                        key={h}
                                        sx={{
                                            position: 'absolute',
                                            top: 0,
                                            bottom: 0,
                                            left: `${((h - range.start) / (range.end - range.start)) * 100}%`,
                                            width: '1px',
                                            bgcolor: c.border,
                                            opacity: 0.6,
                                        }}
                                    />
                                ))}
                                {nowPos >= 0 && nowPos <= 100 && (
                                    <Box
                                        sx={{
                                            position: 'absolute',
                                            top: -12,
                                            bottom: 0,
                                            left: `${nowPos}%`,
                                            width: 4,
                                            ml: '-2px',
                                            borderRadius: 2,
                                            bgcolor: c.primary,
                                            boxShadow: `0 0 24px ${c.primary}`,
                                            transition: 'left 1s linear',
                                            '&::before': {
                                                content: '""',
                                                position: 'absolute',
                                                top: -6,
                                                left: -7,
                                                width: 18,
                                                height: 18,
                                                borderRadius: '50%',
                                                bgcolor: c.primary,
                                            },
                                        }}
                                    />
                                )}
                            </Box>
                            <Box
                                key={page}
                                sx={{
                                    height: '100%',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '14px',
                                    '& > .rc-row': {flex: '1 1 0', minHeight: 0, maxHeight: 150},
                                }}
                            >
                                {items}
                            </Box>
                            {rooms.length === 0 && data && (
                                <Typography
                                    sx={{fontSize: 36, color: c.muted, textAlign: 'center', mt: 10}}
                                >
                                    {t('overview.empty')}
                                </Typography>
                            )}
                        </Box>

                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                mt: '26px',
                            }}
                        >
                            <Typography sx={{fontSize: 26, color: c.muted}}>
                                {t('overview.howTo')}{' '}
                                <Box component="span" sx={{color: c.text, fontWeight: 700}}>
                                    {host}
                                </Box>
                            </Typography>
                            {pageCount > 1 && (
                                <Box sx={{display: 'flex', gap: 1}}>
                                    {pages.map((_, i) => (
                                        <Box
                                            key={i}
                                            sx={{
                                                width: i === page % pageCount ? 36 : 12,
                                                height: 12,
                                                borderRadius: 6,
                                                bgcolor:
                                                    i === page % pageCount ? c.primary : c.border,
                                                transition: `all 400ms ${EASE}`,
                                            }}
                                        />
                                    ))}
                                </Box>
                            )}
                        </Box>
                    </>
                )}
            </Box>
        </FitToViewport>
    );
};
