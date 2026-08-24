import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { body, fail, json, route } from '@/lib/api';

/**
 * §10.3 — ปุ่ม "ไม่ใช่ฉัน" ในผลการค้นหา
 * เก็บไว้เป็น feedback สำหรับปรับ threshold ทีหลัง ไม่ได้แก้ข้อมูลใบหน้าใด ๆ
 */
export const POST = route(async (req: Request) => {
  const input = await body<{
    photoId: string;
    distance: number;
    bucket: 'match' | 'maybe';
    shareToken?: string | null;
  }>(req);

  const photo = await db().getPhoto(input.photoId);
  if (!photo) return fail(404, 'ไม่พบรูป');

  const viewer = await getSessionUser();
  const access = await resolveAlbumAccess({
    albumId: photo.album_id,
    shareToken: input.shareToken ?? null,
    viewer,
  });
  if (typeof access === 'string') return fail(403, 'ไม่มีสิทธิ์');

  await db().recordSearchFeedback({
    photo_id: photo.id,
    album_id: photo.album_id,
    distance: Number(input.distance) || 0,
    bucket: input.bucket === 'maybe' ? 'maybe' : 'match',
    verdict: 'wrong',
  });
  return json({ ok: true });
});
