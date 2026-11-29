import React from 'react';
import {
    Alert,
    Box,
    Button,
    Card,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    IconButton,
    Radio,
    RadioGroup,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ApartmentIcon from '@mui/icons-material/Apartment';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import {useSnackbar} from 'notistack';
import {Location, request} from './api';
import {SectionHeader, useCopy, useError, useMe} from './adminShared';
import {useI18n} from './i18n';

interface AdminUser {
    id: string;
    username: string;
    name: string;
    role: 'all' | 'location';
    locations: string[];
    created: string;
}

const emptyUser: AdminUser = {
    id: '',
    username: '',
    name: '',
    role: 'location',
    locations: [],
    created: '',
};

/** A readable random password: 4 groups of 4 characters. */
const generatePassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const raw = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    return raw.match(/.{4}/g)!.join('-');
};

const UserDialog = ({
    user,
    locations,
    onClose,
    onSaved,
}: {
    user: AdminUser;
    locations: Location[];
    onClose: () => void;
    onSaved: () => void;
}) => {
    const {t} = useI18n();
    const [draft, setDraft] = React.useState(user);
    const [password, setPassword] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const showError = useError();
    const copy = useCopy();
    const isNew = !user.id;
    const valid =
        /^[a-z0-9._@-]{3,60}$/.test(draft.username.trim().toLowerCase()) &&
        (isNew ? password.length >= 10 : password === '' || password.length >= 10) &&
        (draft.role === 'all' || draft.locations.length > 0);

    const save = async () => {
        setSaving(true);
        try {
            const json = {
                username: draft.username,
                name: draft.name,
                role: draft.role,
                locations: draft.locations,
                password,
            };
            if (isNew) await request('admin/api/users', {method: 'POST', json});
            else
                await request(`admin/api/users/${encodeURIComponent(user.id)}`, {
                    method: 'PUT',
                    json,
                });
            onSaved();
        } catch (e) {
            showError(e);
        } finally {
            setSaving(false);
        }
    };

    const toggle = (id: string) =>
        setDraft({
            ...draft,
            locations: draft.locations.includes(id)
                ? draft.locations.filter((l) => l !== id)
                : [...draft.locations, id],
        });

    return (
        <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle>{isNew ? t('users.add') : t('users.edit')}</DialogTitle>
            <DialogContent>
                <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2.5, pt: 1}}>
                    <Box sx={{display: 'grid', gap: 2, gridTemplateColumns: {sm: '1fr 1fr'}}}>
                        <TextField
                            label={t('users.name')}
                            placeholder="Jan Peeters"
                            value={draft.name}
                            onChange={(e) => setDraft({...draft, name: e.target.value})}
                            slotProps={{htmlInput: {maxLength: 60}}}
                            autoFocus
                        />
                        <TextField
                            label={t('users.username')}
                            placeholder="jan.peeters"
                            value={draft.username}
                            onChange={(e) =>
                                setDraft({...draft, username: e.target.value.toLowerCase()})
                            }
                            helperText={t('users.usernameHelp')}
                            slotProps={{htmlInput: {maxLength: 60, autoComplete: 'off'}}}
                        />
                    </Box>
                    <Box sx={{display: 'flex', gap: 1, alignItems: 'flex-start'}}>
                        <TextField
                            fullWidth
                            label={isNew ? t('users.password') : t('users.newPassword')}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            helperText={isNew ? t('users.passwordHelp') : t('users.passwordKeep')}
                            slotProps={{
                                htmlInput: {
                                    autoComplete: 'new-password',
                                    style: {fontFamily: 'ui-monospace, monospace'},
                                },
                            }}
                        />
                        <Tooltip title={t('users.generate')}>
                            <IconButton
                                sx={{mt: 1}}
                                onClick={() => {
                                    const p = generatePassword();
                                    setPassword(p);
                                    void copy(p, t('users.passwordCopied'));
                                }}
                            >
                                <AutorenewIcon />
                            </IconButton>
                        </Tooltip>
                    </Box>
                    <Box>
                        <Typography variant="subtitle2" sx={{mb: 0.5}}>
                            {t('users.role')}
                        </Typography>
                        <RadioGroup
                            value={draft.role}
                            onChange={(e) =>
                                setDraft({...draft, role: e.target.value as AdminUser['role']})
                            }
                        >
                            <FormControlLabel
                                value="location"
                                control={<Radio />}
                                label={
                                    <Box>
                                        <Typography sx={{fontWeight: 600}}>
                                            {t('users.role.location')}
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary">
                                            {t('users.role.locationText')}
                                        </Typography>
                                    </Box>
                                }
                                sx={{
                                    alignItems: 'flex-start',
                                    mb: 1,
                                    '& .MuiRadio-root': {pt: 0.5},
                                }}
                            />
                            <FormControlLabel
                                value="all"
                                control={<Radio />}
                                label={
                                    <Box>
                                        <Typography sx={{fontWeight: 600}}>
                                            {t('users.role.all')}
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary">
                                            {t('users.role.allText')}
                                        </Typography>
                                    </Box>
                                }
                                sx={{alignItems: 'flex-start', '& .MuiRadio-root': {pt: 0.5}}}
                            />
                        </RadioGroup>
                    </Box>
                    {draft.role === 'location' && (
                        <Box>
                            <Typography variant="subtitle2" sx={{mb: 1}}>
                                {t('users.locations')}
                            </Typography>
                            {locations.length === 0 ? (
                                <Alert severity="info">{t('users.noLocations')}</Alert>
                            ) : (
                                <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}>
                                    {locations.map((l) => {
                                        const selected = draft.locations.includes(l.id);
                                        return (
                                            <Chip
                                                key={l.id}
                                                icon={<ApartmentIcon />}
                                                label={l.name}
                                                color={selected ? 'primary' : 'default'}
                                                variant={selected ? 'filled' : 'outlined'}
                                                onClick={() => toggle(l.id)}
                                            />
                                        );
                                    })}
                                </Box>
                            )}
                        </Box>
                    )}
                </Box>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t('common.cancel')}</Button>
                <Button variant="contained" onClick={save} disabled={saving || !valid}>
                    {t('common.save')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export const UsersTab = ({locations}: {locations: Location[]}) => {
    const {t} = useI18n();
    const me = useMe();
    const [data, setData] = React.useState<{service: string; users: AdminUser[]}>();
    const [editing, setEditing] = React.useState<AdminUser>();
    const [deleting, setDeleting] = React.useState<AdminUser>();
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();

    const reload = React.useCallback(
        () =>
            request<{service: string; users: AdminUser[]}>('admin/api/users').then(
                setData,
                showError
            ),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );
    React.useEffect(() => {
        void reload();
    }, [reload]);

    const remove = async (user: AdminUser) => {
        try {
            await request(`admin/api/users/${encodeURIComponent(user.id)}`, {method: 'DELETE'});
            setDeleting(undefined);
            enqueueSnackbar(t('users.deleted'), {variant: 'success'});
            await reload();
        } catch (e) {
            showError(e);
        }
    };

    const locationName = (id: string) => locations.find((l) => l.id === id)?.name ?? id;

    return (
        <>
            <SectionHeader
                title={t('users.title')}
                subtitle={t('users.subtitle')}
                action={
                    <Button
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={() => setEditing(emptyUser)}
                    >
                        {t('users.add')}
                    </Button>
                }
            />
            <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.25}}>
                {data && (
                    <Card sx={{p: 2, display: 'flex', alignItems: 'center', gap: 2}}>
                        <ShieldOutlinedIcon color="primary" />
                        <Box sx={{flex: 1}}>
                            <Typography sx={{fontWeight: 700}}>
                                {data.service}{' '}
                                <Chip size="small" label={t('users.service')} sx={{ml: 0.5}} />
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('users.serviceText')}
                            </Typography>
                        </Box>
                    </Card>
                )}
                {data?.users.map((user) => (
                    <Card
                        key={user.id}
                        sx={{p: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap'}}
                    >
                        <Box
                            sx={{
                                width: 40,
                                height: 40,
                                borderRadius: '50%',
                                display: 'grid',
                                gridTemplateColumns: 'minmax(0, 1fr)',
                                placeItems: 'center',
                                bgcolor: 'primary.main',
                                color: 'primary.contrastText',
                                fontWeight: 800,
                                flexShrink: 0,
                            }}
                        >
                            {(user.name || user.username).charAt(0).toUpperCase()}
                        </Box>
                        <Box sx={{flex: 1, minWidth: 200}}>
                            <Typography sx={{fontWeight: 700}}>
                                {user.name || user.username}
                                {me?.id === user.id && (
                                    <Chip size="small" label={t('users.you')} sx={{ml: 1}} />
                                )}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {user.username}
                            </Typography>
                        </Box>
                        <Box sx={{display: 'flex', gap: 0.75, flexWrap: 'wrap'}}>
                            {user.role === 'all' ? (
                                <Chip color="primary" label={t('users.role.all')} />
                            ) : user.locations.length ? (
                                user.locations.map((l) => (
                                    <Chip
                                        key={l}
                                        variant="outlined"
                                        icon={<ApartmentIcon />}
                                        label={locationName(l)}
                                    />
                                ))
                            ) : (
                                <Chip
                                    color="warning"
                                    variant="outlined"
                                    label={t('users.noAccess')}
                                />
                            )}
                        </Box>
                        <Box>
                            <Tooltip title={t('users.edit')}>
                                <IconButton onClick={() => setEditing(user)}>
                                    <EditOutlinedIcon />
                                </IconButton>
                            </Tooltip>
                            <Tooltip title={t('common.delete')}>
                                <span>
                                    <IconButton
                                        disabled={me?.id === user.id}
                                        onClick={() => setDeleting(user)}
                                    >
                                        <DeleteOutlinedIcon />
                                    </IconButton>
                                </span>
                            </Tooltip>
                        </Box>
                    </Card>
                ))}
                {data && data.users.length === 0 && (
                    <Alert severity="info">{t('users.empty')}</Alert>
                )}
            </Box>

            {editing && (
                <UserDialog
                    user={editing}
                    locations={locations}
                    onClose={() => setEditing(undefined)}
                    onSaved={async () => {
                        setEditing(undefined);
                        enqueueSnackbar(t('users.saved'), {variant: 'success'});
                        await reload();
                    }}
                />
            )}

            <Dialog
                open={!!deleting}
                onClose={() => setDeleting(undefined)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{t('users.delete.title')}</DialogTitle>
                <DialogContent>
                    <Typography>
                        {t('users.delete.text', {
                            name: deleting?.name || deleting?.username || '',
                        })}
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
