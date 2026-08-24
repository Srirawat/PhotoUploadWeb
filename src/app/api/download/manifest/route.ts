import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { DOWNLOAD_POLICY } from '@/lib/constants';
import { checkDownloadQuota, clientIp } from '@/lib/quota';
import { hashIp, sign } from '@/lib/signing';
import { zipEntryName } from '@/lib/format';
import { body, fail, json, route } from '@/lib/api';

export interface ManifestEntry {
  photoId: string;
  name: string;
  size: number;
  url: string;
}

/**
 * §8.4 ข้อ 4 — ตรวจสิทธิ์ทุก photoId + ตรวจโควตา แล้วคืนรายการ URL ที่เซ็นแล้ว
 * ลายเซ็นอายุ 30 นาที ป้องกันการเอา URL ไปใช้ต่อ
 */
export const POST = route(async (req: Request) => {
  const input = await body<{
    photoIds: string[];
    albumId?: string | null;
    shareToken?: string | null;
  }>(req);

  if (!Array.isArray(input.photoIds) || input.photoIds.length === 0) {
    return fail(400, 'ยังไม่ได้เลือกรูป');
  }
  // ตรวจเพดานจากจำนวนที่ client ขอมา ก่อนจะไป query — กันทั้ง abuse และ query ก้อนใหญ่
  if (input.photoIds.length > DOWNLOAD_POLICY.maxPhotosPerRequest) {
    return fail(
      429,
      `เลือกได้สูงสุด ${DOWNLOAD_POLICY.maxPhotosPerRequest} รูปต่อครั้ง (ขอมา ${input.photoIds.length} รูป)`,
    );
  }

  const viewer = await getSessionUser();
  const access = await resolveAlbumAccess({
    albumId: input.albumId,
    shareToken: input.shareToken,
    viewer,
  });
  if (typeof access === 'string') return fail(403, 'ไม่มีสิทธิ์เข้าถึงอัลบั้มนี้');
  if (!access.canDownload) return fail(403, 'ลิงก์นี้ดูได้อย่างเดียว ดาวน์โหลดไม่ได้');

  const photos = await db().getPhotosByIds([...new Set(input.photoIds)]);
  // ต้องอยู่ในอัลบั้มที่ token นี้เข้าถึงได้จริง — ไม่เชื่อ id ที่ client ส่งมา
  const allowed = photos.filter((p) => p.album_id === access.album.id);
  if (allowed.length === 0) return fail(403, 'รูปที่เลือกไม่ได้อยู่ในอัลบั้มนี้');

  const bytesTotal = allowed.reduce((s, p) => s + (p.size_bytes ?? 0), 0);
  const verdict = await checkDownloadQuota({
    shareLink: access.shareLink,
    ipHash: hashIp(clientIp(req.headers)),
    photoCount: allowed.length,
    bytesTotal,
  });
  if (!verdict.ok) return fail(429, verdict.reason ?? 'เกินโควตา', {
      remainingBytes: verdict.remainingBytes,
    });

  // เรียงตาม taken_at แล้วตั้งชื่อไฟล์ กันชื่อซ้ำด้วยเลขลำดับ
  const ordered = [...allowed].sort((a, b) =>
    (a.taken_at ?? a.created_at).localeCompare(b.taken_at ?? b.created_at),
  );
  const seen = new Map<string, number>();
  const files: ManifestEntry[] = ordered.map((p) => {
    const sig = sign(`img:${p.id}`, DOWNLOAD_POLICY.signedUrlTtlSeconds);
    return {
      photoId: p.id,
      name: zipEntryName(p.filename, p.taken_at, seen),
      size: p.size_bytes ?? 0,
      url: `/api/img/${p.id}?full=1&t=${encodeURIComponent(sig)}`,
    };
  });

  return json({
    files,
    bytesTotal,
    skipped: input.photoIds.length - allowed.length,
    albumId: access.album.id,
    shareLinkId: access.shareLink?.id ?? null,
    expiresInSeconds: DOWNLOAD_POLICY.signedUrlTtlSeconds,
  });
});
