import { fit, shrink } from './my-photos-jpeg';

export type Picked = { photos: string[]; /** How many couldn't be read. */ failed: number };
async function one(file: File, tries?: [number, number][]): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await shrink(async (side, quality) => {
      // A canvas holds colors and nothing else, so what the file said about where and when stays behind. The browser has already turned it the right way up.
      const { width, height } = fit(img.naturalWidth, img.naturalHeight, side), canvas = Object.assign(document.createElement('canvas'), { width, height }), pen = canvas.getContext('2d');
      if (!pen) return null;
      pen.fillStyle = 'white'; pen.fillRect(0, 0, width, height); // JPEGs have no see-through parts
      pen.drawImage(img, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
      return blob && new Uint8Array(await blob.arrayBuffer());
    }, tries);
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
/** Opens the browser's file picker. Call it straight from a tap, or the browser won't. `onWork` runs once something was chosen. */
export function choosePhotos(most: number, onWork: () => void, tries?: [number, number][]): Promise<Picked> {
  return new Promise((done) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: most > 1 });
    input.style.display = 'none';
    const finish = (p: Picked) => { input.remove(); done(p); };
    input.addEventListener('cancel', () => finish({ photos: [], failed: 0 }));
    input.addEventListener('change', async () => {
      const files = [...(input.files ?? [])].slice(0, most), out: Picked = { photos: [], failed: 0 };
      if (files.length) onWork();
      for (const f of files) { const p = await one(f, tries); if (p) out.photos.push(p); else out.failed++; } // one by one: big pictures take a lot of memory
      finish(out);
    });
    document.body.appendChild(input); // Safari ignores one that isn't on the page
    input.click();
  });
}
