/** Colors suggested from a logo: an accent, a matching background and the main colors. */
export interface LogoPalette {
    primary: string;
    background: string;
    swatches: string[];
}

type RGB = [number, number, number];

const SIZE = 96;

const toHex = ([r, g, b]: RGB) =>
    '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const hsl = ([r, g, b]: RGB) => {
    const [rn, gn, bn] = [r / 255, g / 255, b / 255];
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    return {s, l};
};

const luminance = ([r, g, b]: RGB) => {
    const lin = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const mix = (a: RGB, b: RGB, amount: number): RGB => [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
];

const loadImage = (url: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('could not load logo'));
        img.src = url;
    });

/** Picks the brand colors from a (same-origin) logo image. */
export const extractLogoPalette = async (url: string): Promise<LogoPalette> => {
    const img = await loadImage(url);
    const ratio = (img.naturalWidth || SIZE) / (img.naturalHeight || SIZE);
    const width = ratio >= 1 ? SIZE : Math.max(8, Math.round(SIZE * ratio));
    const height = ratio >= 1 ? Math.max(8, Math.round(SIZE / ratio)) : SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;

    // Group pixels in buckets of similar color (4 bits per channel).
    const buckets = new Map<number, {sum: RGB; count: number}>();
    let opaque = 0;
    let lumSum = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 160) continue;
        const rgb: RGB = [data[i], data[i + 1], data[i + 2]];
        opaque++;
        lumSum += luminance(rgb);
        const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
        const bucket = buckets.get(key) ?? {sum: [0, 0, 0], count: 0};
        bucket.sum = [bucket.sum[0] + rgb[0], bucket.sum[1] + rgb[1], bucket.sum[2] + rgb[2]];
        bucket.count++;
        buckets.set(key, bucket);
    }
    if (!opaque) throw new Error('logo has no visible pixels');

    const colors = [...buckets.values()]
        .map(({sum, count}) => ({
            rgb: [sum[0] / count, sum[1] / count, sum[2] / count] as RGB,
            count,
        }))
        .sort((a, b) => b.count - a.count);

    // Main colors, skipping near-duplicates.
    const swatches: RGB[] = [];
    for (const {rgb, count} of colors) {
        if (count < opaque * 0.01) break;
        if (swatches.every((s) => distance(s, rgb) > 48)) swatches.push(rgb);
        if (swatches.length === 6) break;
    }

    // The accent is the most present color that is clearly colored (not grey, white or black).
    const score = ({rgb, count}: {rgb: RGB; count: number}) => {
        const {s, l} = hsl(rgb);
        if (l < 0.18 || l > 0.85 || s < 0.25) return 0;
        return count * s ** 1.5 * (1 - Math.abs(l - 0.5));
    };
    const accent = colors.reduce((best, c) => (score(c) > score(best) ? c : best), colors[0]);
    const primary: RGB = score(accent) > 0 ? accent.rgb : [59, 130, 246];

    // A light logo needs a dark background and the other way around, tinted with the accent.
    const logoIsLight = lumSum / opaque > 0.45;
    const background = logoIsLight
        ? mix([11, 13, 18], primary, 0.08)
        : mix([255, 255, 255], primary, 0.04);

    return {
        primary: toHex(primary),
        background: toHex(background),
        swatches: swatches.map(toHex),
    };
};
