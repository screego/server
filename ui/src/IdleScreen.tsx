import React from 'react';
import {Box, keyframes, Typography} from '@mui/material';
import {
    Agenda,
    AgendaEvent,
    Branding,
    formatCode,
    Layout,
    presentHost,
    roomUrl,
    Widgets,
} from './api';
import {BrandLogo, formatDate, formatTime, QrCode, useNow} from './Brand';
import {Translate, useI18n} from './i18n';
import {brandColors, displayFont} from './theme';
import {isTomorrow, summarizeAgenda, weatherInfo} from './widgets';

export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

export interface IdleRoom {
    id: string;
    name: string;
    message: string;
    layout?: Layout;
    /** Location id; presenters are pointed to the page of the location (host/gent). */
    location?: string;
}

type Colors = ReturnType<typeof brandColors>;

const Panel = ({c, children, sx}: React.PropsWithChildren<{c: Colors; sx?: object}>) => (
    <Box
        sx={{
            borderRadius: '28px',
            border: `2px solid ${c.border}`,
            bgcolor: c.glass,
            p: '36px 40px',
            ...sx,
        }}
    >
        {children}
    </Box>
);

const Label = ({c, children}: React.PropsWithChildren<{c: Colors}>) => (
    <Typography
        sx={{
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: c.muted,
            textTransform: 'uppercase',
            mb: 1.5,
        }}
    >
        {children}
    </Typography>
);

const WeatherBlock = ({widgets, c, large}: {widgets: Widgets; c: Colors; large?: boolean}) => {
    const {t, locale} = useI18n();
    const weather = widgets.weather;
    if (!weather) return null;
    const {key, Icon} = weatherInfo(weather.code, weather.isDay);
    return (
        <Box>
            <Box sx={{display: 'flex', alignItems: 'center', gap: 3}}>
                <Icon sx={{fontSize: large ? 120 : 76, color: c.primary}} />
                <Box>
                    <Typography
                        sx={{
                            fontSize: large ? 96 : 60,
                            fontWeight: 800,
                            lineHeight: 1,
                            color: c.text,
                        }}
                    >
                        {Math.round(weather.temperature)}°
                    </Typography>
                    <Typography sx={{fontSize: large ? 30 : 22, color: c.muted}}>
                        {t(key)} · {weather.place}
                    </Typography>
                </Box>
            </Box>
            {large && weather.days.length > 1 && (
                <Box sx={{display: 'flex', gap: 5, mt: 4}}>
                    {weather.days.slice(1, 3).map((day) => {
                        const info = weatherInfo(day.code);
                        const weekday = new Date(day.date).toLocaleDateString(locale, {
                            weekday: 'long',
                        });
                        return (
                            <Box
                                key={day.date}
                                sx={{display: 'flex', alignItems: 'center', gap: 1.5}}
                            >
                                <info.Icon sx={{fontSize: 44, color: c.muted}} />
                                <Box>
                                    <Typography sx={{fontSize: 22, color: c.muted}}>
                                        {weekday.charAt(0).toUpperCase() + weekday.slice(1)}
                                    </Typography>
                                    <Typography sx={{fontSize: 26, fontWeight: 700, color: c.text}}>
                                        {Math.round(day.max)}° / {Math.round(day.min)}°
                                    </Typography>
                                </Box>
                            </Box>
                        );
                    })}
                </Box>
            )}
        </Box>
    );
};

const eventTime = (e: AgendaEvent, locale: string, t: Translate, now: Date) => {
    if (e.allDay) return t('idle.allDay');
    const range = `${formatTime(new Date(e.start), locale)}–${formatTime(new Date(e.end), locale)}`;
    return isTomorrow(e.start, now) ? `${t('idle.tomorrow')} ${range}` : range;
};

const AgendaBlock = ({agenda, c, max}: {agenda: Agenda; c: Colors; max: number}) => {
    const {t, locale} = useI18n();
    const now = useNow(30_000);
    if (!agenda.configured) return null;
    const {current, upcoming, freeUntil} = summarizeAgenda(agenda.events, now);
    const title = (e: AgendaEvent) => e.title || t('idle.busy');
    return (
        <Box>
            {current ? (
                <Box sx={{mb: 3}}>
                    <Typography
                        sx={{
                            fontSize: 22,
                            fontWeight: 700,
                            letterSpacing: '0.1em',
                            color: '#ef4444',
                            textTransform: 'uppercase',
                        }}
                    >
                        ● {t('idle.now')} · {eventTime(current, locale, t, now)}
                    </Typography>
                    <Typography
                        sx={{fontSize: 40, fontWeight: 700, color: c.text, lineHeight: 1.15}}
                    >
                        {title(current)}
                    </Typography>
                </Box>
            ) : (
                <Typography sx={{fontSize: 34, fontWeight: 700, color: '#22c55e', mb: 3}}>
                    {freeUntil
                        ? t('idle.freeUntil', {time: formatTime(freeUntil, locale)})
                        : t('idle.freeRestOfDay')}
                </Typography>
            )}
            {upcoming.length > 0 && (
                <>
                    <Label c={c}>{t('idle.next')}</Label>
                    {upcoming.slice(0, max).map((e) => (
                        <Box
                            key={e.start + e.title}
                            sx={{
                                display: 'flex',
                                gap: 3,
                                py: 1,
                                borderTop: `1px solid ${c.border}`,
                            }}
                        >
                            <Typography
                                sx={{
                                    fontSize: 26,
                                    color: c.muted,
                                    minWidth: 240,
                                    fontVariantNumeric: 'tabular-nums',
                                }}
                            >
                                {eventTime(e, locale, t, now)}
                            </Typography>
                            <Typography sx={{fontSize: 26, fontWeight: 600, color: c.text}} noWrap>
                                {title(e)}
                            </Typography>
                        </Box>
                    ))}
                </>
            )}
        </Box>
    );
};

const NewsBlock = ({widgets, c, max}: {widgets: Widgets; c: Colors; max: number}) => {
    const {locale} = useI18n();
    return (
        <Box sx={{display: 'grid', gap: 3}}>
            {widgets.news.slice(0, max).map((item) => (
                <Box key={item.url}>
                    <Typography sx={{fontSize: 18, color: c.primary, fontWeight: 700}}>
                        {new Date(item.date).toLocaleDateString(locale, {
                            day: 'numeric',
                            month: 'long',
                        })}
                    </Typography>
                    <Typography
                        sx={{fontSize: 30, fontWeight: 700, color: c.text, lineHeight: 1.2}}
                    >
                        {item.title}
                    </Typography>
                    {item.description && (
                        <Typography
                            sx={{
                                fontSize: 22,
                                color: c.muted,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                            }}
                        >
                            {item.description}
                        </Typography>
                    )}
                </Box>
            ))}
        </Box>
    );
};

const breathe = keyframes`
    0%, 100% { opacity: 1; }
    50% { opacity: .55; }
`;

const AMBER = '#f59e0b';
const RED = '#ef4444';
const GREEN = '#22c55e';
const HOUR = 3600;

type CountdownPhase =
    | {kind: 'live'; event: AgendaEvent; seconds: number; fraction: number; after?: AgendaEvent}
    | {kind: 'next'; event: AgendaEvent; seconds: number; fraction: number}
    | {kind: 'free'}
    | {kind: 'none'};

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Works out what the countdown ring shows: time left in the current meeting or until the next one today. */
export const countdownPhase = (agenda: Agenda, now: Date): CountdownPhase => {
    if (!agenda.configured) return {kind: 'none'};
    const timed = agenda.events
        .filter((e) => !e.allDay)
        .sort((a, b) => a.start.localeCompare(b.start));
    const t = now.getTime();
    const current = timed.find((e) => Date.parse(e.start) <= t && Date.parse(e.end) > t);
    if (current) {
        const start = Date.parse(current.start);
        const end = Date.parse(current.end);
        const after = timed.find(
            (e) => e !== current && Date.parse(e.start) >= end && sameDay(new Date(e.start), now)
        );
        return {
            kind: 'live',
            event: current,
            seconds: Math.max(0, (end - t) / 1000),
            fraction: Math.max(0, Math.min(1, (end - t) / Math.max(1, end - start))),
            after: after && Date.parse(after.start) - end < 15 * 60_000 ? after : undefined,
        };
    }
    const next = timed.find((e) => Date.parse(e.start) > t && sameDay(new Date(e.start), now));
    if (next) {
        const seconds = (Date.parse(next.start) - t) / 1000;
        // The ring empties during the last hour before the meeting.
        return {kind: 'next', event: next, seconds, fraction: Math.min(1, seconds / HOUR)};
    }
    return {kind: 'free'};
};

const formatCountdown = (seconds: number, t: Translate) => {
    const s = Math.ceil(seconds);
    if (s >= HOUR) {
        const h = Math.floor(s / HOUR);
        const m = Math.floor((s % HOUR) / 60);
        return {value: `${h}:${String(m).padStart(2, '0')}`, unit: t('idle.countdown.hours')};
    }
    if (s >= 600) return {value: String(Math.ceil(s / 60)), unit: t('idle.countdown.minutes')};
    const m = Math.floor(s / 60);
    return {value: `${m}:${String(s % 60).padStart(2, '0')}`, unit: t('idle.countdown.minutes')};
};

const Ring = ({
    fraction,
    color,
    track,
    size,
    children,
}: React.PropsWithChildren<{fraction: number; color: string; track: string; size: number}>) => {
    const stroke = 34;
    const r = (size - stroke) / 2;
    const length = 2 * Math.PI * r;
    return (
        <Box sx={{position: 'relative', width: size, height: size, flexShrink: 0}}>
            <svg
                width={size}
                height={size}
                style={{transform: 'rotate(-90deg)', overflow: 'visible'}}
            >
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={track}
                    strokeWidth={stroke}
                />
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={color}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={length}
                    strokeDashoffset={length * (1 - fraction)}
                    style={{
                        transition: 'stroke-dashoffset 1s linear, stroke 800ms ease',
                        filter: `drop-shadow(0 0 28px ${color}66)`,
                    }}
                />
            </svg>
            <Box
                sx={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    px: '110px',
                }}
            >
                {children}
            </Box>
        </Box>
    );
};

const CountdownLayout = ({
    room,
    branding,
    agenda,
    c,
    scan,
    shareUrl,
    message,
}: {
    room: IdleRoom;
    branding: Branding;
    agenda: Agenda;
    c: Colors;
    scan: React.ReactNode;
    shareUrl?: string;
    message: React.ReactNode;
}) => {
    const {t, locale} = useI18n();
    const now = useNow(1000);
    const phase = countdownPhase(agenda, now);
    const title = (e: AgendaEvent) => e.title || t('idle.busy');
    const range = (e: AgendaEvent) =>
        `${formatTime(new Date(e.start), locale)}–${formatTime(new Date(e.end), locale)}`;

    let color = c.primary;
    let fraction = 1;
    let ring: React.ReactNode;
    let status: React.ReactNode;

    const caption = (text: string) => (
        <Typography sx={{fontSize: 34, fontWeight: 600, color: c.muted, lineHeight: 1.2}}>
            {text}
        </Typography>
    );
    const big = (value: string, unit?: string) => (
        <Box sx={{display: 'flex', alignItems: 'baseline', gap: 2, my: 1}}>
            <Typography
                sx={{
                    fontSize: value.length > 4 ? 200 : 240,
                    fontWeight: 800,
                    lineHeight: 1,
                    letterSpacing: '-0.05em',
                    color: c.text,
                    fontVariantNumeric: 'tabular-nums',
                }}
            >
                {value}
            </Typography>
            {unit && (
                <Typography sx={{fontSize: 56, fontWeight: 700, color: c.muted}}>{unit}</Typography>
            )}
        </Box>
    );
    const tag = (text: string, tagColor: string, pulse?: boolean) => (
        <Typography
            sx={{
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: tagColor,
                mb: 2,
                animation: pulse ? `${breathe} 1.6s ease-in-out infinite` : undefined,
            }}
        >
            ● {text}
        </Typography>
    );
    const eventTitle = (text: string) => (
        <Typography
            sx={{
                fontSize: 76,
                fontWeight: 700,
                lineHeight: 1.05,
                letterSpacing: '-0.03em',
                color: c.text,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
            }}
        >
            {text}
        </Typography>
    );
    const sub = (text: string) => (
        <Typography sx={{fontSize: 38, color: c.muted, mt: 1.5}}>{text}</Typography>
    );

    switch (phase.kind) {
        case 'live': {
            const left = formatCountdown(phase.seconds, t);
            const ending = phase.seconds <= 5 * 60;
            color = phase.seconds <= 60 ? RED : ending ? AMBER : c.primary;
            fraction = phase.fraction;
            ring = (
                <>
                    {caption(t('idle.countdown.remaining'))}
                    {big(left.value, left.unit)}
                    {caption(
                        t('idle.countdown.until', {
                            time: formatTime(new Date(phase.event.end), locale),
                        })
                    )}
                </>
            );
            status = (
                <>
                    {tag(
                        ending ? t('idle.countdown.almost') : t('idle.now'),
                        ending ? color : RED,
                        ending
                    )}
                    {eventTitle(title(phase.event))}
                    {sub(range(phase.event))}
                    {phase.after &&
                        sub(
                            t('idle.countdown.after', {
                                time: formatTime(new Date(phase.after.start), locale),
                                title: title(phase.after),
                            })
                        )}
                </>
            );
            break;
        }
        case 'next': {
            const left = formatCountdown(phase.seconds, t);
            const soon = phase.seconds <= 5 * 60;
            color = soon ? AMBER : c.primary;
            fraction = phase.fraction;
            ring = (
                <>
                    {caption(t('idle.countdown.startsIn'))}
                    {big(left.value, left.unit)}
                    {caption(
                        t('idle.countdown.at', {
                            time: formatTime(new Date(phase.event.start), locale),
                        })
                    )}
                </>
            );
            status = (
                <>
                    {tag(
                        soon ? t('idle.countdown.soon') : t('idle.next'),
                        soon ? AMBER : c.primary,
                        soon
                    )}
                    {eventTitle(title(phase.event))}
                    {sub(range(phase.event))}
                </>
            );
            break;
        }
        case 'free':
            color = GREEN;
            ring = (
                <>
                    {big(t('idle.countdown.free'))}
                    {caption(t('idle.countdown.restOfDay'))}
                </>
            );
            status = (
                <>
                    {tag(t('idle.freeRestOfDay'), GREEN)}
                    {eventTitle(room.name)}
                </>
            );
            break;
        case 'none':
            // Without a calendar the ring follows the seconds of the current minute.
            fraction = (now.getSeconds() + 1) / 60;
            ring = (
                <>
                    {big(formatTime(now, locale))}
                    {caption(formatDate(now, locale))}
                </>
            );
            status = caption(t('idle.countdown.noCalendar'));
            break;
    }

    return (
        <Box
            sx={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                p: '80px 110px',
                gap: '110px',
            }}
        >
            <Ring fraction={fraction} color={color} track={c.border} size={860}>
                {ring}
            </Ring>
            <Box
                sx={{
                    flex: 1,
                    minWidth: 0,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 4,
                    }}
                >
                    <BrandLogo branding={branding} height={80} sx={{alignSelf: 'flex-start'}} />
                    {phase.kind !== 'none' && (
                        <Typography
                            sx={{
                                fontSize: 56,
                                fontWeight: 700,
                                color: c.text,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                        >
                            {formatTime(now, locale)}
                        </Typography>
                    )}
                </Box>
                <Box
                    sx={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                    }}
                >
                    {phase.kind !== 'free' && (
                        <Typography sx={{fontSize: 34, fontWeight: 600, color: c.muted, mb: 3}}>
                            {room.name}
                        </Typography>
                    )}
                    {status}
                    {message}
                </Box>
                {shareUrl && (
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 4}}>
                        <QrCode value={shareUrl} size={210} />
                        <Box>{scan}</Box>
                    </Box>
                )}
            </Box>
        </Box>
    );
};

/**
 * The screen shown on a meeting room display while nobody is presenting.
 * Always rendered at 1920x1080 and scaled by its parent.
 */
export const IdleScreen = ({
    room,
    code,
    branding,
    layout = room.layout ?? 'welcome',
    agenda = {configured: false, events: []},
    widgets = {weather: null, news: []},
    footer,
}: {
    room: IdleRoom;
    /** Current presenter code; the QR code and code text are hidden without it. */
    code?: string;
    branding: Branding;
    layout?: Layout;
    agenda?: Agenda;
    widgets?: Widgets;
    footer?: React.ReactNode;
}) => {
    const {t, locale} = useI18n();
    const c = brandColors(branding);
    const now = useNow();
    const shareUrl = code ? roomUrl(room.id, 'share', code) : undefined;
    const host = presentHost(room.location);

    const glow = `radial-gradient(1200px 700px at 85% 15%, ${c.primary}33, transparent 60%), radial-gradient(900px 600px at 10% 100%, ${c.primary}1f, transparent 60%), radial-gradient(${c.grid} 2px, transparent 2px)`;

    const codeBlock = code && (
        <Box>
            <Typography sx={{fontSize: 26, color: c.muted}}>
                {t('idle.orGoTo')}{' '}
                <Box component="span" sx={{color: c.text, fontWeight: 700}}>
                    {host}
                </Box>{' '}
                {t('idle.andEnter')}
            </Typography>
            <Typography
                sx={{
                    fontSize: 84,
                    fontWeight: 800,
                    lineHeight: 1.1,
                    letterSpacing: '0.06em',
                    color: c.primary,
                    fontVariantNumeric: 'tabular-nums',
                }}
            >
                {formatCode(code)}
            </Typography>
        </Box>
    );

    const scan = shareUrl && (
        <>
            <Typography sx={{fontSize: 34, fontWeight: 650, color: c.text, mb: 2}}>
                {t('idle.scan')}
            </Typography>
            {codeBlock}
        </>
    );

    const codeLine = code && (
        <Typography sx={{fontSize: 30, color: c.muted}}>
            {t('idle.presentHint')}{' '}
            <Box component="span" sx={{color: c.text, fontWeight: 700}}>
                {host}
            </Box>{' '}
            · {t('idle.code')}{' '}
            <Box component="span" sx={{color: c.primary, fontWeight: 800, letterSpacing: '0.06em'}}>
                {formatCode(code)}
            </Box>
        </Typography>
    );

    const message = room.message && (
        <Typography sx={{fontSize: 36, color: c.muted, mt: 3, maxWidth: 1000, lineHeight: 1.35}}>
            {room.message}
        </Typography>
    );

    const clock = (size: number) => (
        <Typography
            sx={{
                fontSize: size,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '-0.04em',
                color: c.text,
                fontVariantNumeric: 'tabular-nums',
            }}
        >
            {formatTime(now, locale)}
        </Typography>
    );

    let content: React.ReactNode;
    switch (layout) {
        case 'clock':
            content = (
                <Box
                    sx={{height: '100%', display: 'flex', flexDirection: 'column', p: '80px 100px'}}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                        }}
                    >
                        <BrandLogo branding={branding} height={90} sx={{alignSelf: 'flex-start'}} />
                        {widgets.weather ? (
                            <WeatherBlock widgets={widgets} c={c} />
                        ) : (
                            <Typography sx={{fontSize: 40, fontWeight: 600, color: c.text}}>
                                {room.name}
                            </Typography>
                        )}
                    </Box>
                    <Box
                        sx={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {clock(300)}
                        <Typography sx={{fontSize: 56, color: c.muted, mt: 3}}>
                            {formatDate(now, locale)}
                        </Typography>
                        {message}
                    </Box>
                    <Box
                        sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-end',
                        }}
                    >
                        {codeLine}
                        {widgets.weather && (
                            <Typography sx={{fontSize: 34, fontWeight: 600, color: c.text}}>
                                {room.name}
                            </Typography>
                        )}
                    </Box>
                </Box>
            );
            break;
        case 'qr':
            content = (
                <Box
                    sx={{
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '120px',
                        p: '100px',
                    }}
                >
                    {shareUrl && <QrCode value={shareUrl} size={600} />}
                    <Box sx={{maxWidth: 820}}>
                        <BrandLogo
                            branding={branding}
                            height={80}
                            sx={{mb: 6, alignSelf: 'flex-start'}}
                        />
                        <Typography
                            sx={{
                                fontSize: 96,
                                fontWeight: 700,
                                lineHeight: 1.05,
                                color: c.text,
                                mb: 4,
                            }}
                        >
                            {room.name}
                        </Typography>
                        {scan}
                        {message}
                    </Box>
                </Box>
            );
            break;
        case 'dashboard':
            content = (
                <Box
                    sx={{
                        height: '100%',
                        p: '64px 72px',
                        display: 'grid',
                        gridTemplateColumns: '1.05fr 1fr',
                        gridTemplateRows: 'auto minmax(0, 1fr)',
                        gap: '40px 56px',
                    }}
                >
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 4, minWidth: 0}}>
                        <BrandLogo branding={branding} height={72} />
                        <Typography sx={{fontSize: 44, fontWeight: 700, color: c.text}} noWrap>
                            {room.name}
                        </Typography>
                    </Box>
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 4,
                        }}
                    >
                        <Typography sx={{fontSize: 30, color: c.muted}}>
                            {formatDate(now, locale)}
                        </Typography>
                        {clock(96)}
                    </Box>
                    <Box sx={{display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0}}>
                        {agenda.configured && (
                            <Panel c={c}>
                                <Label c={c}>{t('idle.agenda')}</Label>
                                <AgendaBlock agenda={agenda} c={c} max={3} />
                            </Panel>
                        )}
                        {widgets.weather && widgets.news.length > 0 && (
                            <Panel c={c}>
                                <WeatherBlock widgets={widgets} c={c} large />
                            </Panel>
                        )}
                        {message}
                    </Box>
                    <Box sx={{display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0}}>
                        {widgets.weather && widgets.news.length === 0 && (
                            <Panel c={c}>
                                <WeatherBlock widgets={widgets} c={c} large />
                            </Panel>
                        )}
                        {widgets.news.length > 0 && (
                            <Panel c={c} sx={{flex: 1, overflow: 'hidden'}}>
                                <Label c={c}>{t('idle.news')}</Label>
                                <NewsBlock widgets={widgets} c={c} max={3} />
                            </Panel>
                        )}
                        {shareUrl && (
                            <Panel c={c} sx={{display: 'flex', alignItems: 'center', gap: 4}}>
                                <QrCode value={shareUrl} size={220} />
                                <Box>{scan}</Box>
                            </Panel>
                        )}
                    </Box>
                </Box>
            );
            break;
        case 'countdown':
            content = (
                <CountdownLayout
                    room={room}
                    branding={branding}
                    agenda={agenda}
                    c={c}
                    scan={scan}
                    shareUrl={shareUrl}
                    message={message}
                />
            );
            break;
        case 'logo':
            content = (
                <Box
                    sx={{
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                    }}
                >
                    <BrandLogo branding={branding} height={260} sx={{maxWidth: 1200}} />
                    <Typography sx={{fontSize: 48, fontWeight: 600, color: c.muted}}>
                        {room.name}
                    </Typography>
                    {message}
                </Box>
            );
            break;
        case 'welcome':
        default:
            content = (
                <Box sx={{height: '100%', display: 'flex', p: '90px 110px', gap: '100px'}}>
                    <Box sx={{flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0}}>
                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <BrandLogo
                                branding={branding}
                                height={100}
                                sx={{alignSelf: 'flex-start'}}
                            />
                            {widgets.weather && <WeatherBlock widgets={widgets} c={c} />}
                        </Box>
                        <Box
                            sx={{
                                flex: 1,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                            }}
                        >
                            <Typography
                                sx={{
                                    fontSize: 34,
                                    fontWeight: 600,
                                    color: c.primary,
                                    mb: 2,
                                    letterSpacing: '0.08em',
                                    textTransform: 'uppercase',
                                }}
                            >
                                {t('idle.welcome')}
                            </Typography>
                            <Typography
                                sx={{
                                    fontSize: 120,
                                    fontWeight: 700,
                                    lineHeight: 1.02,
                                    letterSpacing: '-0.03em',
                                    color: c.text,
                                }}
                            >
                                {room.name}
                            </Typography>
                            {message}
                            {agenda.configured && (
                                <Box sx={{mt: 5, maxWidth: 1000}}>
                                    <AgendaBlock agenda={agenda} c={c} max={2} />
                                </Box>
                            )}
                        </Box>
                        <Box sx={{display: 'flex', alignItems: 'baseline', gap: 4}}>
                            {clock(120)}
                            <Typography sx={{fontSize: 40, color: c.muted}}>
                                {formatDate(now, locale)}
                            </Typography>
                        </Box>
                    </Box>
                    {shareUrl && (
                        <Box
                            sx={{
                                width: 560,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                textAlign: 'center',
                                gap: 5,
                            }}
                        >
                            <QrCode value={shareUrl} size={440} />
                            <Box>{scan}</Box>
                        </Box>
                    )}
                </Box>
            );
    }

    return (
        <Box
            sx={{
                position: 'relative',
                width: DESIGN_WIDTH,
                height: DESIGN_HEIGHT,
                bgcolor: c.background,
                backgroundImage: glow,
                backgroundSize: 'auto, auto, 36px 36px',
                color: c.text,
                overflow: 'hidden',
                fontFamily: displayFont,
                '& .MuiTypography-root': {fontFamily: displayFont},
            }}
        >
            {content}
            {footer && (
                <Box
                    sx={{
                        position: 'absolute',
                        left: 40,
                        right: 40,
                        bottom: 30,
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 2,
                    }}
                >
                    {footer}
                </Box>
            )}
        </Box>
    );
};

/** Scales the 1920x1080 idle screen to fit the viewport. */
export const FitToViewport = ({
    children,
    background,
}: React.PropsWithChildren<{background: string}>) => {
    const [scale, setScale] = React.useState(1);
    React.useEffect(() => {
        const update = () =>
            setScale(
                Math.min(window.innerWidth / DESIGN_WIDTH, window.innerHeight / DESIGN_HEIGHT)
            );
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    return (
        <Box
            sx={{
                position: 'fixed',
                inset: 0,
                bgcolor: background,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
            }}
        >
            <Box sx={{width: DESIGN_WIDTH * scale, height: DESIGN_HEIGHT * scale, flexShrink: 0}}>
                <Box sx={{transform: `scale(${scale})`, transformOrigin: 'top left'}}>
                    {children}
                </Box>
            </Box>
        </Box>
    );
};
