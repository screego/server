import React from 'react';

export type AnnotationTool = 'pen' | 'laser';

/** A drawing operation; points are flat x,y pairs relative to the video (0..1). */
export interface AnnotationOp {
    op: 'draw' | 'undo' | 'clear';
    id?: string;
    tool?: AnnotationTool;
    color?: string;
    points?: number[];
}

export interface Stroke {
    id: string;
    tool: AnnotationTool;
    color: string;
    points: number[];
    /** Last time points were added (ms); laser strokes fade out after it. */
    updated: number;
}

export const ANNOTATION_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ffffff'];

const LASER_HOLD = 600;
const LASER_FADE = 700;

export const applyOp = (strokes: Stroke[], op: AnnotationOp, now = performance.now()): Stroke[] => {
    switch (op.op) {
        case 'clear':
            return [];
        case 'undo': {
            let index = -1;
            strokes.forEach((s, i) => {
                if (s.tool === 'pen') index = i;
            });
            return index < 0 ? strokes : strokes.filter((_, i) => i !== index);
        }
        case 'draw': {
            if (!op.id || !op.points?.length) return strokes;
            const existing = strokes.find((s) => s.id === op.id);
            if (existing) {
                return strokes.map((s) =>
                    s === existing ? {...s, points: [...s.points, ...op.points!], updated: now} : s
                );
            }
            return [
                ...strokes,
                {
                    id: op.id,
                    tool: op.tool ?? 'pen',
                    color: op.color ?? ANNOTATION_COLORS[0],
                    points: [...op.points],
                    updated: now,
                },
            ];
        }
    }
};

/** Removes laser strokes that have fully faded out. */
export const pruneStrokes = (strokes: Stroke[], now: number) =>
    strokes.filter((s) => s.tool === 'pen' || now - s.updated < LASER_HOLD + LASER_FADE);

/** The area inside an element where a video with object-fit: contain is painted. */
export const contentRect = (video: HTMLVideoElement | null, width: number, height: number) => {
    const vw = video?.videoWidth || 16;
    const vh = video?.videoHeight || 9;
    const scale = Math.min(width / vw, height / vh);
    const w = vw * scale;
    const h = vh * scale;
    return {x: (width - w) / 2, y: (height - h) / 2, w, h};
};

const drawStroke = (
    ctx: CanvasRenderingContext2D,
    stroke: Stroke,
    rect: {x: number; y: number; w: number; h: number},
    now: number
) => {
    // A laser shows only the tail of its path.
    const points = stroke.tool === 'laser' ? stroke.points.slice(-48) : stroke.points;
    const px = (i: number) => rect.x + points[i] * rect.w;
    const py = (i: number) => rect.y + points[i + 1] * rect.h;
    const base = Math.max(2, rect.w * 0.004);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    if (stroke.tool === 'laser') {
        const age = now - stroke.updated;
        ctx.globalAlpha = age < LASER_HOLD ? 1 : Math.max(0, 1 - (age - LASER_HOLD) / LASER_FADE);
        ctx.shadowColor = stroke.color;
        ctx.shadowBlur = base * 4;
        ctx.lineWidth = base * 1.4;
    } else {
        ctx.lineWidth = base;
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = base;
    }
    if (points.length === 2) {
        ctx.beginPath();
        ctx.arc(px(0), py(0), ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.beginPath();
        ctx.moveTo(px(0), py(0));
        // Smooth the line through the midpoints of the segments.
        for (let i = 2; i < points.length - 2; i += 2) {
            const mx = (px(i) + px(i + 2)) / 2;
            const my = (py(i) + py(i + 2)) / 2;
            ctx.quadraticCurveTo(px(i), py(i), mx, my);
        }
        ctx.lineTo(px(points.length - 2), py(points.length - 2));
        ctx.stroke();
    }
    if (stroke.tool === 'laser') {
        // A bright dot at the tip of the laser.
        const last = points.length - 2;
        ctx.beginPath();
        ctx.fillStyle = '#fff';
        ctx.arc(px(last), py(last), base * 1.1, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
};

/**
 * A canvas over a video that draws the strokes. It covers its parent; strokes are
 * positioned on the painted video area so they line up on every screen size.
 */
export const AnnotationCanvas = ({
    strokes,
    video,
    onFrame,
    style,
    canvasRef,
}: {
    /** Read every frame, so it can be a ref that changes without re-rendering. */
    strokes: React.RefObject<Stroke[]>;
    video: HTMLVideoElement | null;
    onFrame?: (now: number) => void;
    style?: React.CSSProperties;
    canvasRef?: React.Ref<HTMLCanvasElement>;
}) => {
    const canvas = React.useRef<HTMLCanvasElement | null>(null);
    const setRefs = React.useCallback(
        (el: HTMLCanvasElement | null) => {
            canvas.current = el;
            if (typeof canvasRef === 'function') canvasRef(el);
            else if (canvasRef) canvasRef.current = el;
        },
        [canvasRef]
    );
    const frame = React.useRef(onFrame);
    frame.current = onFrame;

    React.useEffect(() => {
        let handle = 0;
        const render = (now: number) => {
            handle = requestAnimationFrame(render);
            frame.current?.(now);
            const el = canvas.current;
            if (!el) return;
            const ratio = window.devicePixelRatio || 1;
            const width = el.clientWidth;
            const height = el.clientHeight;
            if (
                el.width !== Math.round(width * ratio) ||
                el.height !== Math.round(height * ratio)
            ) {
                el.width = Math.round(width * ratio);
                el.height = Math.round(height * ratio);
            }
            const ctx = el.getContext('2d');
            if (!ctx) return;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clearRect(0, 0, width, height);
            const list = strokes.current ?? [];
            if (!list.length) return;
            const rect = contentRect(video, width, height);
            list.forEach((s) => drawStroke(ctx, s, rect, now));
        };
        handle = requestAnimationFrame(render);
        return () => cancelAnimationFrame(handle);
    }, [strokes, video]);

    return (
        <canvas
            ref={setRefs}
            style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                ...style,
            }}
        />
    );
};

/** Strokes per presenter on a display, updated from incoming annotation messages. */
export const useAnnotationStore = () => {
    const store = React.useRef<Record<string, React.RefObject<Stroke[]>>>({});
    const refFor = React.useCallback((user: string) => {
        if (!store.current[user]) store.current[user] = {current: []};
        return store.current[user];
    }, []);
    const apply = React.useCallback(
        (user: string, op: AnnotationOp) => {
            const ref = refFor(user);
            ref.current = pruneStrokes(applyOp(ref.current, op), performance.now());
        },
        [refFor]
    );
    const prune = React.useCallback((active: string[]) => {
        Object.keys(store.current).forEach((user) => {
            if (!active.includes(user)) delete store.current[user];
        });
    }, []);
    return {refFor, apply, prune};
};
