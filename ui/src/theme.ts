import {alpha, createTheme, darken, getLuminance, keyframes, lighten, Theme} from '@mui/material';
import {Branding} from './api';

export const DefaultPrimary = '#3b82f6';
export const DefaultBackground = '#0b1120';

export const displayFont =
    '"Bricolage Grotesque Variable", "Inter Variable", -apple-system, "Segoe UI", sans-serif';
export const bodyFont =
    '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const pulse = keyframes`
    0% { transform: scale(1); opacity: 0.55; }
    100% { transform: scale(2.4); opacity: 0; }
`;

export const rise = keyframes`
    from { opacity: 0; transform: translateY(14px); }
    to { opacity: 1; transform: none; }
`;

/** All colors of the app are derived from the two brand colors set in the admin panel. */
export const brandColors = (branding?: Branding) => {
    const primary = branding?.primaryColor || DefaultPrimary;
    const background = branding?.backgroundColor || DefaultBackground;
    const light = getLuminance(background) > 0.5;
    const text = light ? '#0f172a' : '#eef2f7';
    return {
        primary,
        background,
        light,
        paper: light ? darken(background, 0.025) : lighten(background, 0.045),
        glass: alpha(light ? '#ffffff' : lighten(background, 0.08), light ? 0.72 : 0.55),
        text,
        muted: light ? '#475569' : '#93a1b5',
        border: alpha(text, light ? 0.1 : 0.1),
        grid: alpha(text, light ? 0.07 : 0.06),
        onPrimary: getLuminance(primary) > 0.45 ? '#0b1120' : '#ffffff',
    };
};

/** Brand glow + fine dot grid, used behind every page. */
export const backdrop = (c: ReturnType<typeof brandColors>) => ({
    backgroundColor: c.background,
    backgroundImage: [
        `radial-gradient(900px 520px at 100% -10%, ${alpha(c.primary, 0.28)}, transparent 70%)`,
        `radial-gradient(700px 480px at -10% 110%, ${alpha(c.primary, 0.16)}, transparent 70%)`,
        `radial-gradient(${c.grid} 1px, transparent 1px)`,
    ].join(', '),
    backgroundSize: 'auto, auto, 22px 22px',
    backgroundAttachment: 'fixed',
});

export const makeTheme = (branding?: Branding): Theme => {
    const c = brandColors(branding);

    return createTheme({
        palette: {
            mode: c.light ? 'light' : 'dark',
            background: {default: c.background, paper: c.paper},
            divider: c.border,
            text: {primary: c.text, secondary: c.muted},
            primary: {main: c.primary, contrastText: c.onPrimary},
            error: {main: '#ef4444'},
            success: {main: '#22c55e'},
        },
        shape: {borderRadius: 14},
        typography: {
            fontFamily: bodyFont,
            h1: {fontFamily: displayFont, fontWeight: 700, letterSpacing: '-0.04em'},
            h2: {fontFamily: displayFont, fontWeight: 700, letterSpacing: '-0.035em'},
            h3: {fontFamily: displayFont, fontWeight: 700, letterSpacing: '-0.03em'},
            h4: {fontFamily: displayFont, fontWeight: 700, letterSpacing: '-0.025em'},
            h5: {fontFamily: displayFont, fontWeight: 650, letterSpacing: '-0.02em'},
            h6: {fontFamily: displayFont, fontWeight: 650, letterSpacing: '-0.01em'},
            overline: {fontWeight: 700, letterSpacing: '0.14em'},
            button: {textTransform: 'none', fontWeight: 650},
        },
        components: {
            MuiCssBaseline: {
                styleOverrides: {
                    body: {...backdrop(c), minHeight: '100%'},
                    '::selection': {background: alpha(c.primary, 0.35)},
                    code: {
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontSize: '0.9em',
                        padding: '1px 6px',
                        borderRadius: 6,
                        background: alpha(c.text, 0.08),
                    },
                },
            },
            MuiPaper: {
                defaultProps: {elevation: 0},
                styleOverrides: {
                    root: {backgroundImage: 'none'},
                    outlined: {borderColor: c.border},
                },
            },
            MuiCard: {
                defaultProps: {variant: 'outlined'},
                styleOverrides: {
                    root: {
                        borderRadius: 20,
                        backgroundColor: c.glass,
                        backdropFilter: 'blur(14px) saturate(140%)',
                    },
                },
            },
            MuiDialog: {
                styleOverrides: {
                    paper: {
                        border: `1px solid ${c.border}`,
                        borderRadius: 22,
                        backgroundColor: c.paper,
                    },
                },
            },
            MuiDialogTitle: {
                styleOverrides: {root: {fontFamily: displayFont, fontWeight: 700}},
            },
            MuiButton: {
                defaultProps: {disableElevation: true},
                styleOverrides: {
                    root: {borderRadius: 999, paddingInline: 18},
                    sizeLarge: {padding: '12px 26px', fontSize: '1rem'},
                },
                variants: [
                    {
                        props: {variant: 'contained', color: 'primary'},
                        style: {
                            boxShadow: `0 8px 24px -10px ${alpha(c.primary, 0.9)}`,
                            '&:hover': {boxShadow: `0 10px 28px -8px ${alpha(c.primary, 0.95)}`},
                        },
                    },
                ],
            },
            MuiChip: {
                styleOverrides: {root: {fontWeight: 600, borderRadius: 999}},
            },
            MuiOutlinedInput: {
                styleOverrides: {
                    root: {
                        borderRadius: 12,
                        backgroundColor: c.light ? '#ffffff' : alpha('#000000', 0.22),
                    },
                },
            },
            MuiLink: {
                defaultProps: {underline: 'hover'},
            },
            MuiTooltip: {
                defaultProps: {arrow: true},
                styleOverrides: {
                    tooltip: {fontSize: '0.8rem', fontWeight: 500, borderRadius: 8},
                },
            },
            MuiTabs: {
                styleOverrides: {
                    root: {minHeight: 40},
                    indicator: {height: '100%', borderRadius: 999, zIndex: 0, opacity: 0.16},
                },
            },
            MuiTab: {
                styleOverrides: {
                    root: {
                        textTransform: 'none',
                        fontWeight: 650,
                        minHeight: 40,
                        borderRadius: 999,
                        zIndex: 1,
                        paddingInline: 18,
                    },
                },
            },
        },
    });
};
