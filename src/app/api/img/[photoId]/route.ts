import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { getThumbnail, readOriginal } from '@/lib/storage';
import { verify } from '@/lib/signing';
import { fail, route } from '@/lib/api';

type Ctx = { params: Promise<{ photoId: string }> };

/**
 * Image proxy (§11.1) — Drive hotlink ใช้ไม่ได้จริง จึงเสิร์ฟผ่านที่นี่
 *
 *   ?size=thumb (ค่าเริ่มต้น) → thumbnail จาก Supabase Storage, cache ยาว
 *   ?full=1                   → ไฟล์ต้นฉบับจาก Drive, ต้องมีสิทธิ์หรือลายเซ็น
 *   ?t=<sig>                  → ลายเซ็นอายุ 30 นาทีจาก /api/download/manifest
 *   ?token=<shareToken>       → เข้าถึงผ่านลิงก์แชร์
 */
export const GET = route(async (req: Request, ctx: Ctx) => {
  const { photoId } = await ctx.params;
  const url = new URL(req.url);
  const wantsFull = url.searchParams.get('full') === '1';
  const sig = url.searchParams.get('t');
  const shareToken = url.searchParams.get('token');

  const photo = await db().getPhoto(photoId);
  if (!photo) return fail(404, 'ไม่พบรูป');

  // ลายเซ็นจาก manifest ผ่านได้เลย ไม่ต้องเช็คสิทธิ์ซ้ำ
  const signed = verify(`img:${photoId}`, sig);
  if (!signed) {
    const viewer = await getSessionUser();
    const access = await resolveAlbumAccess({
      albumId: photo.album_id,
      shareToken,
      viewer,
    });
    if (typeof access === 'string') return fail(403, 'ไม่มีสิทธิ์ดูรูปนี้');
    if (wantsFull && !access.canDownload) return fail(403, 'ลิงก์นี้ดาวน์โหลดต้นฉบับไม่ได้');
  }

  if (!wantsFull && photo.thumb_path) {
    const buf = await getThumbnail(photo.thumb_path);
    if (buf) {
      return new Response(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=31536000, immutable',
          'Content-Length': String(buf.length),
        },
      });
    }
  }

  const original = await readOriginal(photo.drive_file_id);
  const bytes =
    original.body instanceof Buffer ? new Uint8Array(original.body) : original.body;
  return new Response(bytes as BodyInit, {
    headers: {
      'Content-Type': original.mimeType,
      'Cache-Control': signed ? 'private, max-age=1800' : 'private, max-age=3600',
      ...(original.size ? { 'Content-Length': String(original.size) } : {}),
      'Content-Disposition': `inline; filename="${encodeURIComponent(photo.filename)}"`,
    },
  });
});
