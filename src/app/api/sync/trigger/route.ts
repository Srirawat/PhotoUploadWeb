import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { env } from '@/lib/env';
import { listDriveImages } from '@/lib/storage';
import { body, fail, json, route } from '@/lib/api';

/**
 * §8.2 ข้อ 1-3 — สแกนโฟลเดอร์ Drive แล้วสร้าง job index_photo ต่อไฟล์ใหม่
 * เรียกได้จากปุ่ม Sync ของ Owner (US-02) หรือจาก Vercel Cron
 */
export const POST = route(async (req: Request) => {
  const auth = req.headers.get('authorization');
  const isCron = env.cronSecret && auth === `Bearer ${env.cronSecret}`;

  const user = isCron ? null : await getSessionUser();
  if (!isCron && (!user || user.role !== 'owner')) return fail(403, 'ต้องเป็น Owner เท่านั้น');

  const { albumId } = await body<{ albumId?: string }>(req).catch(() => ({ albumId: undefined }));

  const albums = albumId
    ? [await db().getAlbum(albumId)].filter(Boolean)
    : (await db().listAlbums({ viewerId: user?.id ?? null })).filter((a) => a.drive_folder_id);

  let queued = 0;
  let skipped = 0;

  for (const album of albums) {
    if (!album?.drive_folder_id) continue;
    let pageToken: string | undefined;
    do {
      const page = await listDriveImages(album.drive_folder_id, pageToken);
      for (const file of page.files) {
        if (await db().findPhotoByDriveId(file.id)) {
          skipped++;
          continue;
        }
        await db().enqueueJob('index_photo', {
          albumId: album.id,
          ownerId: album.owner_id,
          driveFileId: file.id,
          filename: file.name,
          mimeType: file.mimeType,
          size: file.size,
        });
        queued++;
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
  }

  return json({ queued, skipped, albums: albums.length });
});
