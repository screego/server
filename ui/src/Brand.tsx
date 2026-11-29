import React from 'react';
import QRCode from 'qrcode';
import {Box, BoxProps} from '@mui/material';
import {Branding, logoUrl} from './api';

/**
 * The company logo. `height` is meant for a typical wordmark (about 3:1); wider logos are drawn a
 * bit lower and squarer ones a bit higher, so every logo looks equally big.
 */
export const BrandLogo = ({
    branding,
    height = 40,
    ...props
}: {branding: Branding; height?: number | string} & BoxProps) => {
    const [ratio, setRatio] = React.useState<number>();
    const src = logoUrl(branding);
    React.useEffect(() => setRatio(undefined), [src]);
    const factor =
        ratio && typeof height === 'number'
            ? Math.min(1.6, Math.max(0.6, Math.sqrt(3 / ratio)))
            : 1;
    return (
        <Box
            component="img"
            src={src}
            alt={branding.companyName || 'RoomCast'}
            onLoad={(e: React.SyntheticEvent<HTMLImageElement>) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                    setRatio(img.naturalWidth / img.naturalHeight);
                }
            }}
            {...props}
            sx={{
                height: typeof height === 'number' ? Math.round(height * factor) : height,
                width: 'auto',
                maxWidth: '100%',
                objectFit: 'contain',
                display: 'block',
                flexShrink: 0,
                ...props.sx,
            }}
        />
    );
};

export const useNow = (interval = 1000): Date => {
    const [now, setNow] = React.useState(() => new Date());
    React.useEffect(() => {
        const handle = window.setInterval(() => setNow(new Date()), interval);
        return () => window.clearInterval(handle);
    }, [interval]);
    return now;
};

export const formatTime = (date: Date, locale = 'nl-NL') =>
    date.toLocaleTimeString(locale, {hour: '2-digit', minute: '2-digit'});

export const formatDate = (date: Date, locale = 'nl-NL') => {
    const text = date.toLocaleDateString(locale, {weekday: 'long', day: 'numeric', month: 'long'});
    return text.charAt(0).toUpperCase() + text.slice(1);
};

export const QrCode = ({value, size}: {value: string; size: number | string}) => {
    const [src, setSrc] = React.useState<string>();
    React.useEffect(() => {
        let active = true;
        QRCode.toDataURL(value, {
            margin: 1,
            width: 640,
            errorCorrectionLevel: 'M',
            color: {dark: '#0b1120', light: '#ffffff'},
        }).then((url) => active && setSrc(url));
        return () => {
            active = false;
        };
    }, [value]);
    return (
        <Box
            sx={{
                width: size,
                height: size,
                p: '4%',
                bgcolor: '#ffffff',
                borderRadius: '8%',
                boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
                flexShrink: 0,
            }}
        >
            {src && (
                <Box
                    component="img"
                    src={src}
                    alt="QR-code"
                    sx={{
                        width: '100%',
                        height: '100%',
                        display: 'block',
                        imageRendering: 'pixelated',
                    }}
                />
            )}
        </Box>
    );
};

/** Renders children at a fixed design size and scales them to the available width. */
export const ScaledFrame = ({
    width = 1920,
    height = 1080,
    children,
}: React.PropsWithChildren<{width?: number; height?: number}>) => {
    const ref = React.useRef<HTMLDivElement>(null);
    const [scale, setScale] = React.useState(0);
    React.useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        const observer = new ResizeObserver(() => setScale(element.clientWidth / width));
        observer.observe(element);
        return () => observer.disconnect();
    }, [width]);
    return (
        <Box
            ref={ref}
            sx={{
                position: 'relative',
                width: '100%',
                aspectRatio: `${width} / ${height}`,
                overflow: 'hidden',
                borderRadius: 1.5,
            }}
        >
            <Box
                sx={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width,
                    height,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                    pointerEvents: 'none',
                }}
            >
                {children}
            </Box>
        </Box>
    );
};
