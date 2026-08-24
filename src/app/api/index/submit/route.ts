import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { FACE_QUALITY } from '@/lib/constants';
import { isValidDescriptor } from '@/lib/face/math';
import { assignFace } from '@/lib/face/cluster';
import { body, fail, json, route } from '@/lib/api';
import type { NewFace } from '@/lib/db/types';

interface SubmitBody {
  photoId: string;
  faces: { descriptor: number[]; bbox: { x: number; y: number; w: number; h: number }; score?: number }[];
  error?: string;
}

/** รับ descriptor ที่เบราว์เซอร์คำนวณให้รูปที่ sync มาจาก Drive */
export const POST = route(async (req: Request) => {
  const owner = await requireOwner();
  const input = await body<SubmitBody>(req);

  const photo = await db().getPhoto(input.photoId);
  if (!photo || photo.owner_id !== owner.id) return fail(404, 'ไม่พบรูป');

  if (input.error) {
    await db().updatePhoto(photo.id, { index_status: 'failed', index_error: input.error });
    return json({ ok: false, status: 'failed' });
  }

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

    const album = photo.album_id ? await db().getAlbum(photo.album_id) : null;
    if (album?.clustering_enabled) {
      // US-20 — รูปใหม่ถูกจัดเข้ากลุ่มที่มีอยู่โดยอัตโนมัติ
      for (const face of created) await assignFace(db(), owner.id, face.id);
    }
  }

  await db().updatePhoto(photo.id, {
    index_status: 'indexed',
    index_error: null,
    face_count: accepted.length,
  });

  return json({ ok: true, faces: accepted.length, rejected: (input.faces ?? []).length - accepted.length });
});
