import React from 'react';
import {alpha, Box, InputBase, Typography} from '@mui/material';
import {useI18n} from './i18n';
import {displayFont} from './theme';

const CODE_LENGTH = 6;

/**
 * 'network:<location>': the code is right, but this device is not on the network of the location.
 * 'tooMany:<seconds>': too many wrong codes; wait that long.
 */
export type CodeResult = 'ok' | 'unknown' | `tooMany:${number}` | `network:${string}`;

/** Cooldown after the n-th wrong code: 1, 2, 4, 8, 16, 30, 30 … seconds. */
const cooldown = (failures: number) => Math.min(30, 2 ** Math.max(0, failures - 1));

/** Maps an error from POST api/join to a code result. */
export const joinError = (e: unknown): CodeResult => {
    if (e && typeof e === 'object' && 'status' in e) {
        const err = e as {status: number; body?: Record<string, string>};
        if (err.status === 429) return `tooMany:${Number(err.body?.retryAfter) || 60}`;
        if (err.status === 403) return `network:${err.body?.location ?? ''}`;
    }
    return 'unknown';
};

/** Six digit boxes. Typing, pasting and backspace move between the boxes. */
export const CodeEntry = ({
    accent,
    onSubmit,
    hint,
    autoFocus = true,
}: {
    accent: string;
    onSubmit: (code: string) => Promise<CodeResult>;
    hint?: string;
    autoFocus?: boolean;
}) => {
    const {t} = useI18n();
    const [digits, setDigits] = React.useState<string[]>(() => Array(CODE_LENGTH).fill(''));
    const [error, setError] = React.useState<Exclude<CodeResult, 'ok'>>();
    const [busy, setBusy] = React.useState(false);
    const [lockedUntil, setLockedUntil] = React.useState(0);
    const [now, setNow] = React.useState(Date.now());
    const failures = React.useRef(0);
    const inputs = React.useRef<(HTMLInputElement | null)[]>([]);
    const remaining = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
    const locked = remaining > 0;

    // Count down while locked, then clear the boxes for the next try.
    React.useEffect(() => {
        if (!lockedUntil) return;
        const handle = window.setInterval(() => {
            const t = Date.now();
            setNow(t);
            if (t >= lockedUntil) {
                window.clearInterval(handle);
                setLockedUntil(0);
                setDigits(Array(CODE_LENGTH).fill(''));
                window.setTimeout(() => inputs.current[0]?.focus(), 0);
            }
        }, 250);
        return () => window.clearInterval(handle);
    }, [lockedUntil]);

    const submit = async (code: string) => {
        setBusy(true);
        const result = await onSubmit(code);
        setBusy(false);
        if (result === 'ok') {
            failures.current = 0;
            return;
        }
        setError(result);
        let seconds = 1;
        if (result.startsWith('tooMany:')) {
            seconds = Number(result.slice(8)) || 60;
        } else if (result === 'unknown') {
            failures.current += 1;
            seconds = cooldown(failures.current);
        }
        setNow(Date.now());
        setLockedUntil(Date.now() + seconds * 1000);
    };

    const fill = (start: number, value: string) => {
        const clean = value.replace(/\D/g, '');
        if (!clean || busy || locked) return;
        setError(undefined);
        const next = [...digits];
        clean
            .slice(0, CODE_LENGTH - start)
            .split('')
            .forEach((d, i) => (next[start + i] = d));
        setDigits(next);
        inputs.current[Math.min(start + clean.length, CODE_LENGTH - 1)]?.focus();
        if (next.every((d) => d !== '')) void submit(next.join(''));
    };

    const onKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace') {
            e.preventDefault();
            const next = [...digits];
            if (next[index]) {
                next[index] = '';
            } else if (index > 0) {
                next[index - 1] = '';
                inputs.current[index - 1]?.focus();
            }
            setDigits(next);
        } else if (e.key === 'ArrowLeft' && index > 0) {
            inputs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
            inputs.current[index + 1]?.focus();
        }
    };

    return (
        <Box>
            <Box
                sx={{
                    display: 'flex',
                    gap: {xs: 0.5, sm: 1.25},
                    animation: error ? 'rc-shake 400ms' : 'none',
                    '@keyframes rc-shake': {
                        '0%, 100%': {transform: 'none'},
                        '20%, 60%': {transform: 'translateX(-8px)'},
                        '40%, 80%': {transform: 'translateX(8px)'},
                    },
                }}
            >
                {digits.map((digit, index) => (
                    <React.Fragment key={index}>
                        {index === 3 && (
                            <Box
                                sx={{
                                    width: {xs: 6, sm: 12},
                                    alignSelf: 'center',
                                    height: 3,
                                    borderRadius: 2,
                                    bgcolor: 'divider',
                                }}
                            />
                        )}
                        <InputBase
                            inputRef={(el: HTMLInputElement | null) => {
                                inputs.current[index] = el;
                            }}
                            value={digit}
                            disabled={locked}
                            autoFocus={autoFocus && index === 0}
                            onChange={(e) => fill(index, e.target.value)}
                            onKeyDown={onKeyDown(index)}
                            onPaste={(e) => {
                                e.preventDefault();
                                fill(0, e.clipboardData.getData('text'));
                            }}
                            inputProps={{
                                inputMode: 'numeric',
                                autoComplete: 'one-time-code',
                                maxLength: CODE_LENGTH,
                                'aria-label': t('code.digit', {n: index + 1}),
                            }}
                            sx={{
                                width: {xs: 40, sm: 68},
                                height: {xs: 54, sm: 84},
                                borderRadius: '16px',
                                border: 2,
                                borderColor: error ? 'error.main' : digit ? accent : 'divider',
                                bgcolor: 'background.paper',
                                opacity: busy || locked ? 0.5 : 1,
                                transition: 'border-color 150ms, box-shadow 150ms, opacity 150ms',
                                '&.Mui-focused': {
                                    borderColor: error ? 'error.main' : accent,
                                    boxShadow: `0 0 0 5px ${alpha(accent, 0.18)}`,
                                },
                                '& input': {
                                    textAlign: 'center',
                                    fontFamily: displayFont,
                                    fontWeight: 800,
                                    fontSize: {xs: 26, sm: 40},
                                    p: 0,
                                    caretColor: accent,
                                },
                            }}
                        />
                    </React.Fragment>
                ))}
            </Box>
            <Typography
                variant="body2"
                sx={{
                    mt: 1.5,
                    color: error ? 'error.main' : 'text.secondary',
                    minHeight: 20,
                    maxWidth: 520,
                }}
            >
                {error?.startsWith('tooMany:')
                    ? locked
                        ? t('code.tooManyWait', {seconds: remaining})
                        : t('code.tryAgain')
                    : error === 'unknown' && remaining > 1
                      ? t('code.unknownWait', {seconds: remaining})
                      : error?.startsWith('network:')
                        ? t('code.network', {location: error.slice(8) || '—'})
                        : error
                          ? t('code.unknown')
                          : (hint ?? t('code.hint'))}
            </Typography>
        </Box>
    );
};
