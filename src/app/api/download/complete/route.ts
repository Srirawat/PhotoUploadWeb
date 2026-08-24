import { db } from '@/lib/db';
import { clientIp } from '@/lib/quota';
import { hashIp } from '@/lib/signing';
import { body, json, route } from '@/lib/api';

/** §8.4 ข้อ 8 — บันทึกลง download_events (เก็บ hash ของ IP ไม่เก็บ IP ดิบ) */
export const POST = route(async (req: Request) => {
  const input = await body<{
    albumId?: string | null;
    shareLinkId?: string | null;
    photoCount: number;
    bytesTotal: number;
  }>(req);

  await db().recordDownload({
    album_id: input.albumId ?? null,
    share_link_id: input.shareLinkId ?? null,
    ip_hash: hashIp(clientIp(req.headers)),
    photo_count: Math.max(0, Number(input.photoCount) || 0),
    bytes_total: Math.max(0, Number(input.bytesTotal) || 0),
  });

  return json({ ok: true });
});
