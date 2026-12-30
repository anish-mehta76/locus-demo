/** Size and quality to try, best first. The first that comes in under TARGET is used; the last will do if it's under MOST, the database's limit. */
export const TRIES: [side: number, quality: number][] = [[1280, 0.75], [1280, 0.6], [1024, 0.6], [800, 0.5]];
/** A profile picture is only ever drawn small. */
export const SMALL: [side: number, quality: number][] = [[400, 0.75], [320, 0.6]];
export const TARGET = 300 * 1024, MOST = 400 * 1024;
/** Fits a picture inside a square without stretching it, and never makes it bigger. */
export function fit(width: number, height: number, side: number) {
  const k = Math.min(1, side / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
export function toBytes(base64: string) { const s = atob(base64), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
export function toBase64(b: Uint8Array) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }

const starts = (b: Uint8Array, at: number, text: string) => [...text].every((c, i) => b[at + i] === c.charCodeAt(0));
/**
 * Keeps only what's needed to draw the picture: no EXIF (place, time, camera), no captions, no hidden thumbnail.
 * Drawing it again at a smaller size already leaves those behind. This makes sure, whatever drew it. Null if it isn't a JPEG.
 */
export function clean(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  for (let i = 2; i < b.length - 3;) {
    if (b[i] !== 0xff) return null;
    const kind = b[i + 1];
    if (kind === 0xff) { i++; continue; } // padding
    const end = i + 2 + (b[i + 2] << 8 | b[i + 3]);
    if (end > b.length || end < i + 4) return null;
    if (kind === 0xda) { // the picture itself, up to its end mark; some cameras hide more after that
      let stop = b.length;
      for (let k = end; k < b.length - 1; k++) if (b[k] === 0xff && b[k + 1] === 0xd9) { stop = k + 2; break; }
      keep.push(b.subarray(i, stop));
      const out = new Uint8Array(keep.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const x of keep) { out.set(x, at); at += x.length; }
      return out;
    }
    // Of the extras, only the basic header, the color profile and Adobe's color note change how it looks.
    const extra = (kind >= 0xe0 && kind <= 0xef) || kind === 0xfe, looks = (kind === 0xe0 && starts(b, i + 4, 'JFIF')) || (kind === 0xe2 && starts(b, i + 4, 'ICC_PROFILE')) || (kind === 0xee && starts(b, i + 4, 'Adobe'));
    if (!extra || looks) keep.push(b.subarray(i, end));
    i = end;
  }
  return null;
}
/** Makes one picture by asking `draw` for smaller and smaller versions. Base64, ready to save; null if it can't be done. */
export async function shrink(draw: (side: number, quality: number) => Promise<Uint8Array | null>, tries = TRIES): Promise<string | null> {
  let last: Uint8Array | null = null;
  for (const [side, quality] of tries) {
    const drawn = await draw(side, quality), b = drawn && clean(drawn);
    if (!b) return null;
    last = b;
    if (b.length <= TARGET) break;
  }
  return last && last.length <= MOST ? toBase64(last) : null;
}
