import React from 'react';
import {
    Alert,
    Box,
    Button,
    Card,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    Typography,
} from '@mui/material';
import BackupOutlinedIcon from '@mui/icons-material/BackupOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import RestoreIcon from '@mui/icons-material/Restore';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {useSnackbar} from 'notistack';
import {request} from './api';
import {SectionHeader, useError} from './adminShared';
import {useI18n} from './i18n';
import {urlWithSlash} from './url';

type Pending = {file: File};

export const BackupTab = ({onRestored}: {onRestored: () => void}) => {
    const {t} = useI18n();
    const [pending, setPending] = React.useState<Pending>();
    const [confirmed, setConfirmed] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const fileInput = React.useRef<HTMLInputElement>(null);
    const showError = useError();
    const {enqueueSnackbar} = useSnackbar();

    const restore = async () => {
        if (!pending) return;
        setBusy(true);
        try {
            await request('admin/api/restore', {
                method: 'POST',
                body: await pending.file.text(),
                headers: {'Content-Type': 'application/json'},
            });
            setPending(undefined);
            enqueueSnackbar(t('backup.restored'), {variant: 'success'});
            onRestored();
        } catch (e) {
            showError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <SectionHeader title={t('backup.title')} subtitle={t('backup.subtitle')} />
            <Box sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2.5}}>
                <Card sx={{p: {xs: 2.5, sm: 3}, display: 'grid', gap: 2}}>
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 1.5}}>
                        <BackupOutlinedIcon color="primary" />
                        <Typography variant="h6">{t('backup.now')}</Typography>
                    </Box>
                    <Typography color="text.secondary">{t('backup.nowText')}</Typography>
                    <Box sx={{display: 'flex', gap: 1, flexWrap: 'wrap'}}>
                        <Button
                            variant="contained"
                            startIcon={<DownloadIcon />}
                            href={`${urlWithSlash}admin/api/backup`}
                        >
                            {t('backup.download')}
                        </Button>
                        <Button
                            startIcon={<UploadFileIcon />}
                            onClick={() => fileInput.current?.click()}
                        >
                            {t('backup.upload')}
                        </Button>
                        <input
                            ref={fileInput}
                            type="file"
                            accept="application/json,.json"
                            hidden
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                    setConfirmed(false);
                                    setPending({file});
                                }
                                e.target.value = '';
                            }}
                        />
                    </Box>
                    <Alert severity="warning">{t('backup.secret')}</Alert>
                </Card>

                <Card sx={{p: {xs: 2.5, sm: 3}}}>
                    <Typography variant="h6" sx={{mb: 1}}>
                        {t('backup.move')}
                    </Typography>
                    <Box
                        component="ol"
                        sx={{
                            m: 0,
                            pl: 2.5,
                            color: 'text.secondary',
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1fr)',
                            gap: 0.75,
                        }}
                    >
                        <li>{t('backup.move1')}</li>
                        <li>{t('backup.move2')}</li>
                        <li>{t('backup.move3')}</li>
                        <li>{t('backup.move4')}</li>
                    </Box>
                </Card>
            </Box>

            <Dialog open={!!pending} onClose={() => setPending(undefined)} maxWidth="sm" fullWidth>
                <DialogTitle>{t('backup.confirmTitle')}</DialogTitle>
                <DialogContent
                    sx={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2}}
                >
                    <Typography>
                        {t('backup.confirmText', {
                            name: pending?.file.name ?? '',
                        })}
                    </Typography>
                    <Alert severity="warning">{t('backup.confirmSafe')}</Alert>
                    <FormControlLabel
                        control={
                            <Checkbox checked={confirmed} onChange={(_, c) => setConfirmed(c)} />
                        }
                        label={t('backup.confirmCheck')}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPending(undefined)}>{t('common.cancel')}</Button>
                    <Button
                        color="error"
                        variant="contained"
                        disabled={!confirmed || busy}
                        startIcon={<RestoreIcon />}
                        onClick={() => void restore()}
                    >
                        {t('backup.restore')}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
