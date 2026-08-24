import { shutterFromSeconds } from '@/lib/format';

/**
 * สกัด EXIF ให้ได้ field ตามตาราง photos ใน §7
 * ใช้ได้ทั้งฝั่ง browser (File/Blob) และฝั่ง Node (Buffer) เพราะ exifr รองรับทั้งคู่
 */
export interface ExtractedExif {
  taken_at: string | null;
  camera_make: string | null;
  camera_model: string | null;
  lens_model: string | null;
  focal_length: number | null;
  aperture: number | null;
  shutter_speed: string | null;
  iso: number | null;
  orientation: number | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_altitude: number | null;
  width: number | null;
  height: number | null;
  exif_raw: Record<string, unknown> | null;
}

export const EMPTY_EXIF: ExtractedExif = {
  taken_at: null,
  camera_make: null,
  camera_model: null,
  lens_model: null,
  focal_length: null,
  aperture: null,
  shutter_speed: null,
  iso: null,
  orientation: null,
  gps_lat: null,
  gps_lng: null,
  gps_altitude: null,
  width: null,
  height: null,
  exif_raw: null,
};

type Source = Blob | ArrayBuffer | Uint8Array | Buffer;

export async function extractExif(source: Source): Promise<ExtractedExif> {
  const exifr = (await import('exifr')).default;
  let raw: Record<string, unknown> | null = null;
  try {
    raw = (await exifr.parse(source as never, {
      tiff: true,
      exif: true,
      gps: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true,
    })) as Record<string, unknown> | null;
  } catch {
    raw = null;
  }
  // §14 ข้อ 6 — รูปจาก LINE/Facebook มักถูกลบ EXIF ทิ้ง ต้องไม่ล้ม
  if (!raw) return { ...EMPTY_EXIF };

  const num = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const text = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v.trim() : null;
  const date = (v: unknown): string | null => {
    if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString();
    if (typeof v === 'string') {
      const d = new Date(v.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    return null;
  };

  return {
    taken_at:
      date(raw.DateTimeOriginal) ?? date(raw.CreateDate) ?? date(raw.ModifyDate),
    camera_make: text(raw.Make),
    camera_model: text(raw.Model),
    lens_model: text(raw.LensModel) ?? text(raw.Lens) ?? text(raw.LensID),
    focal_length: num(raw.FocalLength),
    aperture: num(raw.FNumber) ?? num(raw.ApertureValue),
    shutter_speed:
      shutterFromSeconds(num(raw.ExposureTime)) ?? text(raw.ShutterSpeedValue),
    iso: num(raw.ISO) ?? num(raw.ISOSpeedRatings),
    orientation: num(raw.Orientation),
    gps_lat: num(raw.latitude),
    gps_lng: num(raw.longitude),
    gps_altitude: num(raw.GPSAltitude),
    width: num(raw.ExifImageWidth) ?? num(raw.ImageWidth),
    height: num(raw.ExifImageHeight) ?? num(raw.ImageHeight),
    // เก็บดิบไว้เผื่ออยากใช้ field อื่นภายหลัง แต่ตัด binary ออกกันบวม
    exif_raw: sanitize(raw),
  };
}

function sanitize(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) continue;
    if (v instanceof Date) out[k] = v.toISOString();
    else if (['string', 'number', 'boolean'].includes(typeof v)) out[k] = v;
    else if (Array.isArray(v) && v.length <= 8) out[k] = v;
  }
  return out;
}
