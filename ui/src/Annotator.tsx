import React from 'react';
import {Alert, Box, Dialog, IconButton, Tooltip, Typography} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CreateIcon from '@mui/icons-material/Create';
import DeleteSweepOutlinedIcon from '@mui/icons-material/DeleteSweepOutlined';
import FlareIcon from '@mui/icons-material/Flare';
import UndoIcon from '@mui/icons-material/Undo';
import {
    ANNOTATION_COLORS,
    AnnotationCanvas,
    AnnotationOp,
    AnnotationTool,
    applyOp,
    contentRect,
    pruneStrokes,
    Stroke,
} from './annotate';
import {useI18n} from './i18n';

const FLUSH_MS = 40;
/** A laser trail is split into short strokes so it keeps fading behind the pointer. */
const LASER_STROKE_POINTS = 120;
const MAX_POINTS_PER_MESSAGE = 500;

const newId = () => Math.random().toString(36).slice(2, 12);

/**
 * Full-screen drawing surface over the presenter's own screen. Everything drawn here is
 * shown on the room displays on top of the stream, but is not part of the shared screen.
 */
export const Annotator = ({
    stream,
    open,
    onClose,
    send,
}: {
    stream: MediaStream;
    open: boolean;
    onClose: () => void;
    send: (op: AnnotationOp) => void;
}) => {
    const {t} = useI18n();
    const [tool, setTool] = React.useState<AnnotationTool>('pen');
    const [color, setColor] = React.useState(ANNOTATION_COLORS[0]);
    const [video, setVideo] = React.useState<HTMLVideoElement | null>(null);
    const strokes = React.useRef<Stroke[]>([]);
    const current = React.useRef<{id: string; tool: AnnotationTool; color: string; count: number}>(
        undefined
    );
    const pending = React.useRef<number[]>([]);
    const lastFlush = React.useRef(0);
    const lastLaser = React.useRef(0);
    const drawing = React.useRef(false);
    const surface = stream.getVideoTracks()[0]?.getSettings().displaySurface;

    React.useEffect(() => {
        if (video) {
            video.srcObject = stream;
            void video.play().catch(() => undefined);
        }
    }, [video, stream]);

    const local = (op: AnnotationOp) => {
        strokes.current = pruneStrokes(applyOp(strokes.current, op), performance.now());
    };

    const flush = () => {
        const stroke = current.current;
        if (!stroke || !pending.current.length) return;
        const points = pending.current.splice(0, MAX_POINTS_PER_MESSAGE);
        send({op: 'draw', id: stroke.id, tool: stroke.tool, color: stroke.color, points});
        lastFlush.current = performance.now();
    };

    const point = (e: React.PointerEvent<HTMLElement>) => {
        const bounds = e.currentTarget.getBoundingClientRect();
        const rect = contentRect(video, bounds.width, bounds.height);
        const x = (e.clientX - bounds.left - rect.x) / rect.w;
        const y = (e.clientY - bounds.top - rect.y) / rect.h;
        return [
            Math.round(Math.min(1, Math.max(0, x)) * 10000) / 10000,
            Math.round(Math.min(1, Math.max(0, y)) * 10000) / 10000,
        ];
    };

    const begin = () => {
        flush();
        current.current = {id: newId(), tool, color, count: 0};
    };

    const add = (p: number[]) => {
        const stroke = current.current;
        if (!stroke) return;
        stroke.count += 1;
        pending.current.push(...p);
        local({op: 'draw', id: stroke.id, tool: stroke.tool, color: stroke.color, points: p});
    };

    const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        begin();
        add(point(e));
    };

    const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
        const now = performance.now();
        if (tool === 'laser') {
            // The laser follows the mouse without pressing; touch and pens need contact.
            if (!drawing.current && e.pointerType !== 'mouse') return;
            if (
                !current.current ||
                current.current.tool !== 'laser' ||
                now - lastLaser.current > 400 ||
                current.current.count >= LASER_STROKE_POINTS
            ) {
                begin();
            }
            lastLaser.current = now;
            add(point(e));
            return;
        }
        if (drawing.current) add(point(e));
    };

    const onPointerUp = () => {
        drawing.current = false;
        flush();
        if (tool === 'pen') current.current = undefined;
    };

    const onFrame = (now: number) => {
        if (now - lastFlush.current >= FLUSH_MS) flush();
    };

    const command = (op: 'undo' | 'clear') => {
        flush();
        current.current = undefined;
        local({op});
        send({op});
    };

    React.useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                command('undo');
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const toolButton = (value: AnnotationTool, icon: React.ReactNode, label: string) => (
        <Tooltip title={label}>
            <IconButton
                onClick={() => {
                    flush();
                    current.current = undefined;
                    setTool(value);
                }}
                aria-pressed={tool === value}
                sx={{
                    color: '#fff',
                    bgcolor: tool === value ? 'rgba(255,255,255,0.18)' : 'transparent',
                    '&:hover': {bgcolor: 'rgba(255,255,255,0.24)'},
                }}
            >
                {icon}
            </IconButton>
        </Tooltip>
    );

    return (
        <Dialog
            fullScreen
            open={open}
            onClose={onClose}
            slotProps={{paper: {sx: {bgcolor: '#000', backgroundImage: 'none'}}}}
        >
            <Box
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                sx={{
                    position: 'absolute',
                    inset: 0,
                    touchAction: 'none',
                    cursor: tool === 'laser' ? 'none' : 'crosshair',
                }}
            >
                <video
                    ref={setVideo}
                    muted
                    playsInline
                    style={{width: '100%', height: '100%', objectFit: 'contain', display: 'block'}}
                />
                <AnnotationCanvas strokes={strokes} video={video} onFrame={onFrame} />
            </Box>

            {surface === 'monitor' && (
                <Alert
                    severity="warning"
                    sx={{position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)'}}
                >
                    {t('annotate.monitorWarning')}
                </Alert>
            )}

            <Box
                sx={{
                    position: 'absolute',
                    left: '50%',
                    bottom: 24,
                    transform: 'translateX(-50%)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    px: 1.5,
                    py: 1,
                    borderRadius: 999,
                    bgcolor: 'rgba(20,20,24,0.82)',
                    backdropFilter: 'blur(14px)',
                    boxShadow: '0 20px 60px -20px rgba(0,0,0,0.8)',
                    border: '1px solid rgba(255,255,255,0.1)',
                }}
            >
                {toolButton('pen', <CreateIcon />, t('annotate.pen'))}
                {toolButton('laser', <FlareIcon />, t('annotate.laser'))}
                <Box sx={{width: '1px', height: 28, bgcolor: 'rgba(255,255,255,0.15)', mx: 0.75}} />
                {ANNOTATION_COLORS.map((value) => (
                    <Box
                        key={value}
                        component="button"
                        aria-label={value}
                        onClick={() => {
                            flush();
                            current.current = undefined;
                            setColor(value);
                        }}
                        sx={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            bgcolor: value,
                            border: 0,
                            cursor: 'pointer',
                            outline: color === value ? '3px solid #fff' : 'none',
                            outlineOffset: 2,
                            mx: 0.5,
                            transition: 'transform 150ms',
                            '&:hover': {transform: 'scale(1.12)'},
                        }}
                    />
                ))}
                <Box sx={{width: '1px', height: 28, bgcolor: 'rgba(255,255,255,0.15)', mx: 0.75}} />
                <Tooltip title={t('annotate.undo')}>
                    <IconButton onClick={() => command('undo')} sx={{color: '#fff'}}>
                        <UndoIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip title={t('annotate.clear')}>
                    <IconButton onClick={() => command('clear')} sx={{color: '#fff'}}>
                        <DeleteSweepOutlinedIcon />
                    </IconButton>
                </Tooltip>
                <Box sx={{width: '1px', height: 28, bgcolor: 'rgba(255,255,255,0.15)', mx: 0.75}} />
                <Tooltip title={t('annotate.close')}>
                    <IconButton onClick={onClose} sx={{color: '#fff'}}>
                        <CloseIcon />
                    </IconButton>
                </Tooltip>
            </Box>
            <Typography
                variant="caption"
                sx={{
                    position: 'absolute',
                    right: 24,
                    bottom: 34,
                    color: 'rgba(255,255,255,0.55)',
                    display: {xs: 'none', md: 'block'},
                }}
            >
                {t('annotate.hint')}
            </Typography>
        </Dialog>
    );
};
