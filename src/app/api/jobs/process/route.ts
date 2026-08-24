import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { env } from '@/lib/env';
import { DOWNLOAD_LOG_RETENTION_DAYS, JOB_BATCH } from '@/lib/constants';
import { readOriginal, putThumbnail } from '@/lib/storage';
import { makeThumbnail } from '@/lib/image-server';
import { extractExif } from '@/lib/exif';
import { assignFace, rebuildClusters } from '@/lib/face/cluster';
import { fail, json, route } from '@/lib/api';
import type { Job } from '@/lib/db/types';

export const maxDuration = 60;

/**
 * §8.2 ข้อ 4 — worker ที่ Vercel Cron เรียก
 * ทำครั้งละไม่กี่รูปเพราะ function timeout (§11.2)
 */
export const POST = route(async (req: Request) => {
  const auth = req.headers.get('authorization');
  const isCron = env.cronSecret && auth === `Bearer ${env.cronSecret}`;
  if (!isCron) {
    const user = await getSessionUser();
    if (!user || user.role !== 'owner') return fail(403, 'ต้องเป็น Owner เท่านั้น');
  }

  const jobs = await db().claimJobs(JOB_BATCH);
  const results: { id: string; type: string; ok: boolean; error?: string }[] = [];

  for (const job of jobs) {
    try {
      await runJob(job);
      await db().finishJob(job.id, 'done');
      results.push({ id: job.id, type: job.type, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db().finishJob(job.id, 'failed', message);
      results.push({ id: job.id, type: job.type, ok: false, error: message });
    }
  }

  // §12.2 — ลบ log ดาวน์โหลดที่เก่ากว่า 90 วัน
  const purged = await db().purgeOldDownloadEvents(DOWNLOAD_LOG_RETENTION_DAYS);

  return json({ processed: results.length, results, purgedDownloadEvents: purged });
});

export const GET = POST;

async function runJob(job: Job): Promise<void> {
  switch (job.type) {
    case 'index_photo':
      return indexPhoto(job.payload as unknown as IndexPayload);
    case 'cluster_assign': {
      const p = job.payload as unknown as { ownerId: string; faceId: string };
      await assignFace(db(), p.ownerId, p.faceId);
      return;
    }
    case 'cluster_rebuild': {
      const p = job.payload as unknown as { ownerId: string };
      await rebuildClusters(db(), p.ownerId);
      return;
    }
    default:
      throw new Error(`ไม่รู้จัก job type: ${job.type}`);
  }
}

interface IndexPayload {
  albumId: string;
  ownerId: string;
  driveFileId: string;
  filename: string;
  mimeType?: string;
  size?: number;
}

/**
 * ดาวน์โหลดจาก Drive → สกัด EXIF → ทำ thumbnail → เก็บลง Storage
 * ตั้ง index_status = 'awaiting_face' เพราะ face detection ต้องรอเบราว์เซอร์ (§11.4)
 */
async function indexPhoto(p: IndexPayload): Promise<void> {
  if (await db().findPhotoByDriveId(p.driveFileId)) return;

  const original = await readOriginal(p.driveFileId);
  const buffer =
    original.body instanceof Buffer
      ? original.body
      : Buffer.from(await new Response(original.body as ReadableStream).arrayBuffer());

  const exif = await extractExif(buffer);
  const thumb = await makeThumbnail(buffer);
  const key = `${p.albumId}/${p.driveFileId}.jpg`;
  await putThumbnail(key, thumb.jpeg);

  await db().createPhoto({
    album_id: p.albumId,
    owner_id: p.ownerId,
    drive_file_id: p.driveFileId,
    filename: p.filename,
    mime_type: p.mimeType ?? original.mimeType,
    size_bytes: p.size ?? original.size ?? buffer.length,
    width: exif.width ?? thumb.width,
    height: exif.height ?? thumb.height,
    thumb_path: key,
    blurhash: thumb.blurhash,
    taken_at: exif.taken_at,
    camera_make: exif.camera_make,
    camera_model: exif.camera_model,
    lens_model: exif.lens_model,
    focal_length: exif.focal_length,
    aperture: exif.aperture,
    shutter_speed: exif.shutter_speed,
    iso: exif.iso,
    orientation: exif.orientation,
    gps_lat: exif.gps_lat,
    gps_lng: exif.gps_lng,
    gps_altitude: exif.gps_altitude,
    exif_raw: exif.exif_raw,
    index_status: 'awaiting_face',
    index_error: null,
  });
}
