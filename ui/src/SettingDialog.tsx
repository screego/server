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
} from '@mui/material';
import {
    CodecBestQuality,
    CodecDefault,
    codecName,
    loadSettings,
    PreferredCodec,
    saveSettings,
} from './settings';
import {NumberField} from './NumberField';
import {useI18n} from './i18n';

const getAvailableCodecs = (): PreferredCodec[] => {
    if ('getCapabilities' in RTCRtpSender) {
        return RTCRtpSender.getCapabilities('video')?.codecs ?? [];
    }
    return [];
};

const NativeCodecs = getAvailableCodecs();

export const SettingDialog = ({open, onClose}: {open: boolean; onClose: () => void}) => {
    const {t} = useI18n();
    const [settings, setSettings] = React.useState(loadSettings);

    React.useEffect(() => {
        if (open) setSettings(loadSettings());
    }, [open]);

    const save = (event?: React.FormEvent) => {
        event?.preventDefault();
        saveSettings({...loadSettings(), ...settings, name: loadSettings().name});
        onClose();
    };

    const {preferCodec, framerate, width, height} = settings;

    return (
        <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
            <DialogTitle>{t('quality.title')}</DialogTitle>
            <DialogContent>
                <Box component="form" onSubmit={save} sx={{display: 'grid', gap: 2, pt: 1}}>
                    {NativeCodecs.length > 0 && (
                        <Autocomplete<PreferredCodec>
                            options={[CodecBestQuality, CodecDefault, ...NativeCodecs]}
                            getOptionLabel={({mimeType, sdpFmtpLine}) =>
                                codecName(mimeType, t) + (sdpFmtpLine ? ` (${sdpFmtpLine})` : '')
                            }
                            value={preferCodec}
                            isOptionEqualToValue={(a, b) =>
                                a.mimeType === b.mimeType && a.sdpFmtpLine === b.sdpFmtpLine
                            }
                            onChange={(_, value) =>
                                setSettings((c) => ({...c, preferCodec: value ?? undefined}))
                            }
                            renderInput={(params) => (
                                <TextField {...params} label={t('quality.codec')} />
                            )}
                        />
                    )}
                    <NumberField
                        label={t('quality.fps')}
                        min={1}
                        onChange={(framerate) => setSettings((c) => ({...c, framerate}))}
                        value={framerate}
                        fullWidth
                    />
                    <Box sx={{display: 'flex', gap: 1}}>
                        <NumberField
                            label={t('quality.maxWidth')}
                            helperText={t('quality.unlimited')}
                            min={0}
                            onChange={(width) => setSettings((c) => ({...c, width}))}
                            value={width}
                            fullWidth
                        />
                        <NumberField
                            label={t('quality.maxHeight')}
                            helperText={t('quality.unlimited')}
                            min={0}
                            onChange={(height) => setSettings((c) => ({...c, height}))}
                            value={height}
                            fullWidth
                        />
                    </Box>
                    <button type="submit" hidden />
                </Box>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t('common.cancel')}</Button>
                <Button onClick={() => save()} variant="contained">
                    {t('common.save')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
