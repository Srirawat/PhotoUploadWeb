import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { FACE_QUALITY } from '@/lib/constants';
import { isValidDescriptor } from '@/lib/face/math';
import { assignFace } from '@/lib/face/cluster';
import { body, fail, json, route } from '@/lib/api';
import type { ExtractedExif } from '@/lib/exif';
import type { NewFace } from '@/lib/db/types';

interface IncomingFace {
  descriptor: number[];
  bbox: { x: number; y: number; w: number; h: number };
  score?: number;
}

interface CompleteBody {
  albumId: string;
  driveFileId: string;
  filename: string;
  mimeType?: string;
  sizeBytes?: number;
  thumbPath?: string;
  blurhash?: string | null;
  exif?: Partial<ExtractedExif>;
  faces?: IncomingFace[];
}

/**
 * §8.1 ข้อ 8-9 — บันทึก metadata + descriptors ที่ browser คำนวณมาแล้ว
 * ตั้ง index_status = 'indexed' ทันที เพราะ face detection ทำที่ browser เสร็จแล้ว
 */
export const POST = route(async (req: Request) => {
  const owner = await requireOwner();
  const input = await body<CompleteBody>(req);
  if (!input.driveFileId || !input.filename) return fail(400, 'ข้อมูลไม่ครบ');

  const album = await db().getAlbum(input.albumId);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');

  const dup = await db().findPhotoByDriveId(input.driveFileId);
  if (dup) return json({ photo: dup, duplicate: true });

  const exif = input.exif ?? {};
  const photo = await db().createPhoto({
    album_id: album.id,
    owner_id: owner.id,
    drive_file_id: input.driveFileId,
    filename: input.filename,
    mime_type: input.mimeType ?? 'image/jpeg',
    size_bytes: input.sizeBytes ?? null,
    width: exif.width ?? null,
    height: exif.height ?? null,
    thumb_path: input.thumbPath ?? null,
    blurhash: input.blurhash ?? null,
    taken_at: exif.taken_at ?? null,
    camera_make: exif.camera_make ?? null,
    camera_model: exif.camera_model ?? null,
    lens_model: exif.lens_model ?? null,
    focal_length: exif.focal_length ?? null,
    aperture: exif.aperture ?? null,
    shutter_speed: exif.shutter_speed ?? null,
    iso: exif.iso ?? null,
    orientation: exif.orientation ?? null,
    gps_lat: exif.gps_lat ?? null,
    gps_lng: exif.gps_lng ?? null,
    gps_altitude: exif.gps_altitude ?? null,
    exif_raw: (exif.exif_raw as Record<string, unknown>) ?? null,
    index_status: 'indexed',
    index_error: null,
  });

  const accepted = (input.faces ?? []).filter(
    (f) =>
      isValidDescriptor(f.descriptor) &&
      (f.score ?? 1) >= FACE_QUALITY.minDetectScore &&
      f.bbox.w >= FACE_QUALITY.minBoxRatio,
  );

  if (accepted.length > 0) {
    const rows: NewFace[] = accepted.map((f) => ({
      photo_id: photo.id,
      descriptor: f.descriptor,
      bbox_x: f.bbox.x,
      bbox_y: f.bbox.y,
      bbox_w: f.bbox.w,
      bbox_h: f.bbox.h,
      detect_score: f.score ?? null,
    }));
    const created = await db().insertFaces(rows);

    // §11.7 หมายเหตุเรื่อง Cron — บน Hobby ให้ trigger cluster_assign ตอนอัปเสร็จเลย
    if (album.clustering_enabled) {
      for (const face of created) {
        await assignFace(db(), owner.id, face.id);
      }
    }
  }

  return json({
    photo,
    facesSaved: accepted.length,
    facesRejected: (input.faces ?? []).length - accepted.length,
  });
});
