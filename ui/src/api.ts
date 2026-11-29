import {urlWithSlash} from './url';

export type Layout = 'welcome' | 'clock' | 'qr' | 'dashboard' | 'countdown' | 'logo';
export type Role = 'view' | 'share';
export type Language = 'nl' | 'en';

/** A room as everybody may see it (no code, display key or calendar link). */
export interface PublicRoom {
    id: string;
    name: string;
    layout: Layout;
    message: string;
    hasCalendar: boolean;
    /** Id of the location (vestiging), or empty. */
    location: string;
}

/** A room as the admin sees it. */
export interface MeetingRoom extends Omit<PublicRoom, 'hasCalendar'> {
    code: string;
    displayKey: string;
    calendar: string;
    hideTitles: boolean;
}

export interface Branding {
    companyName: string;
    primaryColor: string;
    backgroundColor: string;
    hideRoomList: boolean;
    rotateCodes: boolean;
    language: Language;
    logoVersion: number;
}

export interface PublicLocation {
    id: string;
    name: string;
}

/** A location as the admin sees it, with the networks presenters must be on. */
export interface Location extends PublicLocation {
    networks: string[];
    /** Own place for the weather on its displays; empty place uses the general setting. */
    weather: {place: string; latitude: number; longitude: number};
    /** Own SharePoint news site; uses the Microsoft 365 connection from the integrations. */
    news: {enabled: boolean; siteUrl: string; maxItems: number};
}

export interface UIConfig {
    version: string;
    branding: Branding;
    rooms: PublicRoom[];
    locations: PublicLocation[];
    /** The location whose network this browser is on, or empty. */
    currentLocation: string;
}

export interface OverviewRoom {
    id: string;
    name: string;
    location: string;
    live: boolean;
    presenters: string[];
    displays: number;
    configured: boolean;
    events: AgendaEvent[];
}

export interface Overview {
    rooms: OverviewRoom[];
    locations: PublicLocation[];
}

export interface PublicRoomStatus {
    live: boolean;
    displays: number;
}

export interface RoomStatus {
    viewers: number;
    presenters: number;
    streaming: string[];
    waiting: number;
}

export interface AgendaEvent {
    title: string;
    start: string;
    end: string;
    allDay: boolean;
}

export interface Agenda {
    configured: boolean;
    events: AgendaEvent[];
}

export interface Weather {
    place: string;
    temperature: number;
    code: number;
    isDay: boolean;
    wind: number;
    days: {date: string; max: number; min: number; code: number}[];
}

export interface NewsItem {
    title: string;
    description: string;
    url: string;
    date: string;
}

export interface Widgets {
    weather: Weather | null;
    news: NewsItem[];
}

export const Layouts: Layout[] = ['welcome', 'clock', 'qr', 'dashboard', 'countdown', 'logo'];

export const logoUrl = (branding: Branding): string =>
    branding.logoVersion > 0
        ? `${urlWithSlash}branding/logo?v=${branding.logoVersion}`
        : `${urlWithSlash}logo.svg`;

/** 482913 → "482 913" */
export const formatCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/**
 * Link to a room. Presenters need the current code (share), displays the display key (view).
 */
export const roomUrl = (id: string, role: Role, secret?: string): string => {
    const params = new URLSearchParams({room: id, mode: role});
    if (secret) params.set(role === 'share' ? 'code' : 'key', secret);
    return `${urlWithSlash}?${params}`;
};

/** The page of a location: only its rooms, e.g. https://roomcast.example.com/gent */
export const locationUrl = (id: string): string => `${urlWithSlash}${encodeURIComponent(id)}`;

/** Host and path people type to present, e.g. "roomcast.example.com/gent". */
export const presentHost = (location?: string): string =>
    urlWithSlash.replace(/^https?:\/\//, '').replace(/\/$/, '') + (location ? `/${location}` : '');

/** Link to the overview screen with all rooms, optionally of one location. */
export const overviewUrl = (key: string, location?: string): string => {
    const params = new URLSearchParams({mode: 'overview', key});
    if (location) params.set('location', location);
    return `${urlWithSlash}?${params}`;
};

export class ApiError extends Error {
    constructor(
        message: string,
        public status: number,
        public body: Record<string, string> = {}
    ) {
        super(message);
    }
}

export const request = async <T>(
    path: string,
    init?: RequestInit & {json?: unknown}
): Promise<T> => {
    const {json, ...rest} = init ?? {};
    const response = await fetch(urlWithSlash + path, {
        credentials: 'same-origin',
        ...rest,
        headers:
            json === undefined
                ? rest.headers
                : {'Content-Type': 'application/json', ...(rest.headers ?? {})},
        body: json === undefined ? rest.body : JSON.stringify(json),
    });
    if (response.status === 204) {
        return undefined as T;
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new ApiError(
            body?.message ?? `Request failed (${response.status})`,
            response.status,
            body ?? {}
        );
    }
    return body as T;
};

/** Resolves a presenter code to its room. */
export const joinByCode = (code: string) =>
    request<{id: string; code: string}>('api/join', {method: 'POST', json: {code}});
