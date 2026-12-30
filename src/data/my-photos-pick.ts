import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { fit, shrink, toBytes } from './my-photos-jpeg';

export type Picked = { photos: string[]; /** How many couldn't be read. */ failed: number };
/** Opens the iPhone's own picker. It hands over only what they choose, so the app never gets to look through their library. */
export async function choosePhotos(most: number, onWork: () => void, tries?: [number, number][]): Promise<Picked> {
  const r = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: most > 1, selectionLimit: most, orderedSelection: true, exif: false, quality: 1 }), out: Picked = { photos: [], failed: 0 };
  if (r.canceled) return out;
  onWork();
  for (const a of r.assets.slice(0, most)) {
    const p = await shrink(async (side, quality) => {
      const drawn = await ImageManipulator.manipulate(a.uri).resize(fit(a.width, a.height, side)).renderAsync();
      const { base64 } = await drawn.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: true });
      return base64 ? toBytes(base64) : null;
    }, tries).catch(() => null);
    if (p) out.photos.push(p); else out.failed++;
  }
  return out;
}
