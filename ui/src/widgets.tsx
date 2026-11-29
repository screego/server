import React from 'react';
import {SvgIconProps} from '@mui/material';
import AcUnitIcon from '@mui/icons-material/AcUnit';
import CloudIcon from '@mui/icons-material/Cloud';
import FilterDramaIcon from '@mui/icons-material/FilterDrama';
import FoggyIcon from '@mui/icons-material/Foggy';
import GrainIcon from '@mui/icons-material/Grain';
import NightsStayIcon from '@mui/icons-material/NightsStay';
import ThunderstormIcon from '@mui/icons-material/Thunderstorm';
import UmbrellaIcon from '@mui/icons-material/Umbrella';
import WbSunnyIcon from '@mui/icons-material/WbSunny';
import {Agenda, AgendaEvent, request, Widgets} from './api';
import {TranslationKey} from './i18n';

const usePolling = <T,>(path: string | undefined, interval: number, initial: T): T => {
    const [value, setValue] = React.useState<T>(initial);
    React.useEffect(() => {
        if (!path) return;
        let active = true;
        const load = () =>
            request<T>(path).then(
                (v) => active && setValue(v),
                () => undefined
            );
        void load();
        const handle = window.setInterval(load, interval);
        return () => {
            active = false;
            window.clearInterval(handle);
        };
    }, [path, interval]);
    return value;
};

const emptyWidgets: Widgets = {weather: null, news: []};
const emptyAgenda: Agenda = {configured: false, events: []};

/** Weather and news; for a room the weather of its location is used. */
export const useWidgets = (roomId?: string) =>
    usePolling<Widgets>(
        roomId ? `api/widgets?room=${encodeURIComponent(roomId)}` : 'api/widgets',
        5 * 60_000,
        emptyWidgets
    );

export const useAgenda = (roomId: string, enabled: boolean) =>
    usePolling<Agenda>(
        enabled ? `api/rooms/${encodeURIComponent(roomId)}/agenda` : undefined,
        60_000,
        emptyAgenda
    );

/** WMO weather code → translation key and icon. */
export const weatherInfo = (code: number, isDay = true) => {
    const map: [number[], TranslationKey, React.ComponentType<SvgIconProps>][] = [
        [[0], 'weather.clear', isDay ? WbSunnyIcon : NightsStayIcon],
        [[1, 2], 'weather.partly', FilterDramaIcon],
        [[3], 'weather.cloudy', CloudIcon],
        [[45, 48], 'weather.fog', FoggyIcon],
        [[51, 53, 55, 56, 57], 'weather.drizzle', GrainIcon],
        [[61, 63, 65, 66, 67], 'weather.rain', UmbrellaIcon],
        [[71, 73, 75, 77, 85, 86], 'weather.snow', AcUnitIcon],
        [[80, 81, 82], 'weather.showers', UmbrellaIcon],
        [[95, 96, 99], 'weather.thunder', ThunderstormIcon],
    ];
    const found = map.find(([codes]) => codes.includes(code)) ?? map[2];
    return {key: found[1], Icon: found[2]};
};

export interface AgendaSummary {
    current?: AgendaEvent;
    upcoming: AgendaEvent[];
    freeUntil?: Date;
}

/** Splits the agenda into the meeting going on now and the ones later today/tomorrow. */
export const summarizeAgenda = (events: AgendaEvent[], now: Date): AgendaSummary => {
    const timed = events.filter((e) => !e.allDay);
    const current = timed.find((e) => new Date(e.start) <= now && new Date(e.end) > now);
    const upcoming = events.filter((e) => e !== current && (e.allDay || new Date(e.start) > now));
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);
    const nextToday = timed.find((e) => new Date(e.start) > now && new Date(e.start) <= todayEnd);
    return {
        current,
        upcoming,
        freeUntil: current ? undefined : nextToday && new Date(nextToday.start),
    };
};

export const isTomorrow = (iso: string, now: Date) => {
    const d = new Date(iso);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    return d.toDateString() === tomorrow.toDateString();
};
