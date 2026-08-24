import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { searchableAlbumIds } from '@/lib/access';
import { FACE_SEARCH_RATE, SEARCH_THRESHOLD } from '@/lib/constants';
import { distanceToConfidence, isValidDescriptor } from '@/lib/face/math';
import { clientIp, rateLimit } from '@/lib/quota';
import { hashIp } from '@/lib/signing';
import { body, fail, json, route } from '@/lib/api';
import type { Photo } from '@/lib/db/types';

interface SearchBody {
  descriptor: number[];
  albumId?: string | null;
  shareToken?: string | null;
}

export interface SearchHit {
  photo: Photo;
  distance: number;
  confidence: number;
  bucket: 'match' | 'maybe';
}

/**
 * §8.3 — รับเฉพาะเวกเตอร์ 128 มิติ ไม่เคยรับรูปหน้า
 * ตัวรูปเซลฟีถูกทิ้งในเบราว์เซอร์ตั้งแต่ขั้นที่ 5 ของ flow (US-10)
 */
export const POST = route(async (req: Request) => {
  const ip = hashIp(clientIp(req.headers));
  if (!rateLimit(`face:${ip}`, FACE_SEARCH_RATE.perMinute, 60_000)) {
    return fail(429, 'ค้นหาถี่เกินไป กรุณารอสักครู่แล้วลองใหม่');
  }

  const input = await body<SearchBody>(req);
  if (!isValidDescriptor(input.descriptor)) {
    return fail(400, 'descriptor ต้องเป็นตัวเลข 128 ค่า');
  }

  const viewer = await getSessionUser();
  const albumIds = await searchableAlbumIds({
    albumId: input.albumId,
    shareToken: input.shareToken,
    viewer,
  });
  if (albumIds.length === 0) return fail(403, 'ไม่มีอัลบั้มที่ค้นหาได้');

  const matches = await db().searchFaces(input.descriptor, { albumIds, limit: 200 });

  // §8.3 ข้อ 8 — กรอง cutoff แล้ว join กลับไป photos
  const kept = matches.filter((m) => m.distance <= SEARCH_THRESHOLD.cutoff);
  const photos = await db().getPhotosByIds([...new Set(kept.map((m) => m.face.photo_id))]);
  const photoById = new Map(photos.map((p) => [p.id, p]));

  // รูปหนึ่งใบอาจมีหลายหน้าที่แมตช์ — เก็บระยะที่ดีที่สุดต่อรูป
  const best = new Map<string, number>();
  for (const m of kept) {
    const prev = best.get(m.face.photo_id);
    if (prev === undefined || m.distance < prev) best.set(m.face.photo_id, m.distance);
  }

  const hits: SearchHit[] = [...best.entries()]
    .map(([photoId, distance]) => {
      const photo = photoById.get(photoId);
      if (!photo) return null;
      return {
        photo,
        distance,
        confidence: distanceToConfidence(distance, SEARCH_THRESHOLD.cutoff),
        bucket: distance < SEARCH_THRESHOLD.strong ? 'match' : 'maybe',
      } as SearchHit;
    })
    .filter((x): x is SearchHit => x !== null)
    .sort((a, b) => a.distance - b.distance);

  return json({
    matches: hits.filter((h) => h.bucket === 'match'),
    maybes: hits.filter((h) => h.bucket === 'maybe'),
    scanned: matches.length,
    thresholds: SEARCH_THRESHOLD,
  });
});
