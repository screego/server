import React from 'react';
import {Box, Button, CircularProgress, CssBaseline, ThemeProvider, Typography} from '@mui/material';
import {Admin} from './Admin';
import {logoUrl, Role} from './api';
import {Display} from './Display';
import {Home} from './Home';
import {Overview} from './Overview';
import {I18nProvider, useI18n} from './i18n';
import {Presenter} from './Presenter';
import {makeTheme} from './theme';
import {urlWithSlash} from './url';
import {useConfig} from './useConfig';

const params = new URLSearchParams(window.location.search);
const roomParam = params.get('room') ?? undefined;
const modeParam: Role = params.get('mode') === 'share' ? 'share' : 'view';
const isAdmin = /\/admin\/?$/.test(window.location.pathname);
const isOverview = !roomParam && params.get('mode') === 'overview';
const isDisplay = (!!roomParam && modeParam === 'view') || isOverview;
/** The last path segment, e.g. "gent" for the page of a location. */
const pathSlug = isAdmin ? '' : (window.location.pathname.split('/').pop() ?? '');

const Centered = ({children}: React.PropsWithChildren) => (
    <Box sx={{minHeight: '100%', display: 'grid', placeItems: 'center', p: 3, textAlign: 'center'}}>
        <Box>{children}</Box>
    </Box>
);

const Unreachable = ({error, retry}: {error: string; retry: () => void}) => {
    const {t} = useI18n();
    return (
        <Centered>
            <Typography variant="h6">{t('app.unreachable')}</Typography>
            <Typography color="text.secondary" sx={{mb: 2}}>
                {error}
            </Typography>
            <Button variant="outlined" onClick={retry}>
                {t('common.retry')}
            </Button>
        </Centered>
    );
};

const RoomNotFound = ({id}: {id: string}) => {
    const {t} = useI18n();
    return (
        <Centered>
            <Typography variant="h5" sx={{mb: 1}}>
                {t('room.notFound.title')}
            </Typography>
            <Typography color="text.secondary" sx={{mb: 3}}>
                {t('room.notFound.text', {id})}
            </Typography>
            {!isDisplay && (
                <Button variant="contained" href={urlWithSlash}>
                    {t('common.allRooms')}
                </Button>
            )}
        </Centered>
    );
};

export const App = () => {
    const {config, error, refetch} = useConfig();
    // Only rebuild the theme when the branding actually changed (config is refetched periodically).
    const brandingKey = JSON.stringify(config?.branding ?? null);
    const theme = React.useMemo(() => makeTheme(config?.branding), [brandingKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // Use the uploaded company logo as favicon.
    const logoVersion = config?.branding.logoVersion ?? 0;
    React.useEffect(() => {
        const icon = document.querySelector<HTMLLinkElement>(
            'link[rel="icon"][type="image/svg+xml"]'
        );
        if (icon && config) {
            icon.href = logoVersion > 0 ? logoUrl(config.branding) : `${urlWithSlash}icon.svg`;
        }
    }, [logoVersion, config]);

    // Keep displays and presenters in sync with changes made in the admin panel.
    React.useEffect(() => {
        if (isAdmin) return;
        const handle = window.setInterval(() => void refetch(), 60_000);
        return () => window.clearInterval(handle);
    }, [refetch]);

    let content: React.ReactNode;
    if (!config) {
        content = error ? (
            <Unreachable error={error} retry={() => void refetch()} />
        ) : (
            <Centered>
                <CircularProgress />
            </Centered>
        );
    } else if (isAdmin) {
        content = <Admin config={config} refetch={refetch} />;
    } else if (isOverview) {
        content = <Overview config={config} />;
    } else if (roomParam) {
        const room = config.rooms.find(({id}) => id === roomParam);
        if (!room) {
            content = <RoomNotFound id={roomParam} />;
        } else if (modeParam === 'share') {
            content = <Presenter room={room} branding={config.branding} />;
        } else {
            content = <Display room={room} branding={config.branding} />;
        }
    } else {
        const location = config.locations.find(({id}) => id === pathSlug);
        content = <Home config={config} location={location} />;
    }

    return (
        <I18nProvider defaultLanguage={config?.branding.language ?? 'nl'} ignoreStored={isDisplay}>
            <ThemeProvider theme={theme}>
                <CssBaseline />
                {content}
            </ThemeProvider>
        </I18nProvider>
    );
};
