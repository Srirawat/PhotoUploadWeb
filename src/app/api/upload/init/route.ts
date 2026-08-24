import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { createResumableUpload } from '@/lib/storage';
import { body, fail, json, route } from '@/lib/api';

/**
 * §8.1 ข้อ 5 — ขอ resumable upload URL
 * ไฟล์ต้นฉบับอัปจาก browser ตรงเข้า Drive ไม่ผ่าน Vercel
 * (เลี่ยงเพดาน request body 4.5 MB ตาม §11.2)
 */
export const POST = route(async (req: Request) => {
  await requireOwner();
  const input = await body<{ filename: string; mimeType: string; albumId?: string }>(req);
  if (!input.filename) return fail(400, 'ต้องระบุ filename');

  let folderId: string | null = null;
  if (input.albumId) {
    const album = await db().getAlbum(input.albumId);
    folderId = album?.drive_folder_id ?? null;
  }

  const session = await createResumableUpload({
    filename: input.filename,
    mimeType: input.mimeType || 'image/jpeg',
    folderId,
  });
  return json(session);
});
