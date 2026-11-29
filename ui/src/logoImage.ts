/**
 * Prepares an uploaded logo: removes empty or plain-colored margins around it and scales it
 * down to a sensible size, so it looks right everywhere (start page, screens, favicon).
 * SVG logos are kept as they are: they are sharp at every size.
 */
const MAX_WIDTH = 1200;
const MAX_HEIGHT = 600;
const MAX_BYTES = 1.8 * 1024 * 1024;

const loadImage = (file: File) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('could not read the image'));
        };
        img.src = url;
    });

/** The area that differs from the background (transparent, or the color of the corners). */
const contentBox = (data: Uint8ClampedArray, width: number, height: number) => {
    const at = (x: number, y: number) => (y * width + x) * 4;
    const corner = at(0, 0);
    const bg = [data[corner], data[corner + 1], data[corner + 2], data[corner + 3]];
    const isBackground = (i: number) => {
        if (data[i + 3] < 16) return true;
        if (bg[3] < 16) return false;
        return (
            Math.abs(data[i] - bg[0]) +
                Math.abs(data[i + 1] - bg[1]) +
                Math.abs(data[i + 2] - bg[2]) <
            36
        );
    };
    let top = height;
    let left = width;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!isBackground(at(x, y))) {
                if (y < top) top = y;
                if (y > bottom) bottom = y;
                if (x < left) left = x;
                if (x > right) right = x;
            }
        }
    }
    if (right < 0) return {x: 0, y: 0, w: width, h: height};
    return {x: left, y: top, w: right - left + 1, h: bottom - top + 1};
};

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export const prepareLogo = async (file: File): Promise<File> => {
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name) || file.type === 'image/gif') {
        return file;
    }
    const img = await loadImage(file);
    const source = document.createElement('canvas');
    source.width = img.naturalWidth;
    source.height = img.naturalHeight;
    const sctx = source.getContext('2d', {willReadFrequently: true});
    if (!sctx || !source.width || !source.height) return file;
    sctx.drawImage(img, 0, 0);
    const box = contentBox(
        sctx.getImageData(0, 0, source.width, source.height).data,
        source.width,
        source.height
    );

    // A small margin keeps the logo from touching the edges.
    const pad = Math.round(Math.max(box.w, box.h) * 0.03);
    const sx = Math.max(0, box.x - pad);
    const sy = Math.max(0, box.y - pad);
    const sw = Math.min(source.width - sx, box.w + pad * 2);
    const sh = Math.min(source.height - sy, box.h + pad * 2);
    const scale = Math.min(1, MAX_WIDTH / sw, MAX_HEIGHT / sh);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const octx = out.getContext('2d');
    if (!octx) return file;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(source, sx, sy, sw, sh, 0, 0, out.width, out.height);

    let blob = await toBlob(out, 'image/png');
    if (!blob || blob.size > MAX_BYTES) blob = await toBlob(out, 'image/webp', 0.9);
    if (!blob) return file;
    const name =
        file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png');
    return new File([blob], name, {type: blob.type});
};
