import 'server-only';
import { THUMB_LONG_EDGE } from '@/lib/constants';

/** สร้าง thumbnail + blurhash ฝั่ง server ด้วย sharp — ใช้ในเส้นทาง sync จาก Drive (§8.2) */
export async function makeThumbnail(input: Buffer): Promise<{
  jpeg: Buffer;
  width: number;
  height: number;
  blurhash: string | null;
}> {
  const sharp = (await import('sharp')).default;
  const base = sharp(input, { failOn: 'none' }).rotate();
  const meta = await base.metadata();

  const jpeg = await base
    .clone()
    .resize({
      width: THUMB_LONG_EDGE,
      height: THUMB_LONG_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  let blurhash: string | null = null;
  try {
    const { encode } = await import('blurhash');
    const small = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize(32, 32, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    blurhash = encode(
      new Uint8ClampedArray(small.data),
      small.info.width,
      small.info.height,
      4,
      3,
    );
  } catch {
    blurhash = null;
  }

  return {
    jpeg,
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    blurhash,
  };
}
