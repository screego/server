import React from 'react';
import {
    Autocomplete,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    TextField,
    Typography,
} from '@mui/material';
import {useSnackbar} from 'notistack';
import {request} from './api';
import {useI18n} from './i18n';

export type Refresh = () => Promise<void>;

export interface Place {
    name: string;
    region: string;
    country: string;
    latitude: number;
    longitude: number;
}

export const placeLabel = (p: Place) => [p.name, p.region, p.country].filter(Boolean).join(', ');

export const useCopy = () => {
    const {enqueueSnackbar} = useSnackbar();
    const {t} = useI18n();
    return (text: string, label = t('common.copied')) =>
        navigator.clipboard?.writeText(text).then(
            () => enqueueSnackbar(label, {variant: 'success'}),
            () => enqueueSnackbar(t('common.copyFailed'), {variant: 'error'})
        );
};

export const useError = () => {
    const {enqueueSnackbar} = useSnackbar();
    return (e: unknown) =>
        enqueueSnackbar(e instanceof Error ? e.message : String(e), {variant: 'error'});
};

export const SectionHeader = ({
    title,
    subtitle,
    action,
}: {
    title: string;
    subtitle: string;
    action?: React.ReactNode;
}) => (
    <Box sx={{display: 'flex', alignItems: 'flex-end', gap: 2, mb: 3, flexWrap: 'wrap'}}>
        <Box sx={{flex: 1, minWidth: 260}}>
            <Typography variant="h5">{title}</Typography>
            <Typography color="text.secondary">{subtitle}</Typography>
        </Box>
        {action}
    </Box>
);

/** Search field for a place (municipality) with suggestions from the weather service. */
export const PlaceSearch = ({
    label,
    onSelect,
}: {
    label: string;
    onSelect: (place: Place) => void;
}) => {
    const [places, setPlaces] = React.useState<Place[]>([]);
    const [query, setQuery] = React.useState('');
    React.useEffect(() => {
        if (query.trim().length < 2) return;
        const handle = window.setTimeout(() => {
            request<Place[]>(`admin/api/places?q=${encodeURIComponent(query)}`).then(
                setPlaces,
                () => setPlaces([])
            );
        }, 300);
        return () => window.clearTimeout(handle);
    }, [query]);
    return (
        <Autocomplete<Place>
            options={places}
            filterOptions={(x) => x}
            getOptionLabel={placeLabel}
            onInputChange={(_, value) => setQuery(value)}
            onChange={(_, place) => place && onSelect(place)}
            renderInput={(params) => <TextField {...params} label={label} />}
            noOptionsText="—"
        />
    );
};

/** How to get the iCal link of a room calendar in Google and Microsoft 365. */
export const CalendarHelp = () => {
    const {t} = useI18n();
    return (
        <Box sx={{display: 'grid', gap: 1.5}}>
            <Box>
                <Typography variant="subtitle2">{t('agenda.google')}</Typography>
                <Typography variant="body2" color="text.secondary">
                    {t('agenda.googleSteps')}
                </Typography>
            </Box>
            <Box>
                <Typography variant="subtitle2">{t('agenda.microsoft')}</Typography>
                <Typography variant="body2" color="text.secondary">
                    {t('agenda.microsoftSteps')}
                </Typography>
            </Box>
        </Box>
    );
};

/** The logged in administrator. */
export interface Me {
    id: string;
    username: string;
    name: string;
    role: 'all' | 'location';
    locations: string[];
    /** The service account from the environment. */
    service: boolean;
}

export const MeContext = React.createContext<Me | undefined>(undefined);
export const useMe = () => React.useContext(MeContext);
/** Whether the administrator manages everything (branding, connections, administrators, …). */
export const useCanManageAll = () => {
    const me = useMe();
    return !me || me.service || me.role === 'all';
};

interface ConfirmOptions {
    title: string;
    text: string;
    confirm: string;
    /** Red confirm button (default) for deleting; false for other actions. */
    danger?: boolean;
}

/**
 * Asks for confirmation before something is deleted. Render `dialog` once and call
 * `ask({...})`, which resolves to true when the administrator confirms.
 */
export const useConfirm = () => {
    const {t} = useI18n();
    const [state, setState] = React.useState<ConfirmOptions & {resolve: (ok: boolean) => void}>();
    const ask = React.useCallback(
        (options: ConfirmOptions) =>
            new Promise<boolean>((resolve) => setState({...options, resolve})),
        []
    );
    const close = (ok: boolean) => {
        state?.resolve(ok);
        setState(undefined);
    };
    const dialog = (
        <Dialog open={!!state} onClose={() => close(false)} maxWidth="xs" fullWidth>
            <DialogTitle>{state?.title}</DialogTitle>
            <DialogContent>
                <Typography>{state?.text}</Typography>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => close(false)}>{t('common.cancel')}</Button>
                <Button
                    color={state?.danger === false ? 'primary' : 'error'}
                    variant="contained"
                    onClick={() => close(true)}
                    autoFocus
                >
                    {state?.confirm}
                </Button>
            </DialogActions>
        </Dialog>
    );
    return {ask, dialog};
};
