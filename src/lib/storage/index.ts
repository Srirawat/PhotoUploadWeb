import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HAS_DRIVE, IS_DEMO, env } from '@/lib/env';

/**
 * ชั้นเก็บไฟล์ แยกเป็น 2 ส่วนตามสเปค §11.1
 *   - originals : ไฟล์ต้นฉบับ อยู่ Google Drive (โหมด demo = .data/files)
 *   - thumbs    : thumbnail ~1600px อยู่ Supabase Storage (โหมด demo = .data/thumbs)
 */

const FILES_DIR = path.join(process.cwd(), '.data', 'files');
const THUMBS_DIR = path.join(process.cwd(), '.data', 'thumbs');

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime?: string;
}

/* ══════════════════════ Google Drive ══════════════════════ */

async function driveClient() {
  const { google } = await import('googleapis');
  const auth = new google.auth.OAuth2(env.googleClientId, env.googleClientSecret);
  auth.setCredentials({ refresh_token: env.googleRefreshToken });
  return google.drive({ version: 'v3', auth });
}

/** ขอ resumable upload URL เพื่อให้ browser อัปไฟล์ตรงเข้า Drive (§8.1 ข้อ 5-6) */
export async function createResumableUpload(input: {
  filename: string;
  mimeType: string;
  folderId?: string | null;
}): Promise<{ uploadUrl: string; kind: 'drive' | 'local'; fileId?: string }> {
  if (!HAS_DRIVE) {
    // โหมด demo: ให้ browser PUT ไฟล์มาที่ /api/upload/blob แทน
    const fileId = `local_${crypto.randomUUID()}`;
    return { uploadUrl: `/api/upload/blob?id=${fileId}`, kind: 'local', fileId };
  }

  const { google } = await import('googleapis');
  const auth = new google.auth.OAuth2(env.googleClientId, env.googleClientSecret);
  auth.setCredentials({ refresh_token: env.googleRefreshToken });
  const token = await auth.getAccessToken();

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token.token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': input.mimeType,
      },
      body: JSON.stringify({
        name: input.filename,
        parents: input.folderId ? [input.folderId] : env.driveRootFolderId ? [env.driveRootFolderId] : undefined,
      }),
    },
  );
  if (!res.ok) throw new Error(`Drive resumable init failed: ${res.status} ${await res.text()}`);
  const uploadUrl = res.headers.get('location');
  if (!uploadUrl) throw new Error('Drive did not return an upload URL');
  return { uploadUrl, kind: 'drive' };
}

/** รายชื่อไฟล์รูปในโฟลเดอร์ Drive (§8.2 ข้อ 2) */
export async function listDriveImages(
  folderId: string,
  pageToken?: string,
): Promise<{ files: DriveFileMeta[]; nextPageToken?: string }> {
  if (!HAS_DRIVE) return { files: await listLocalFiles() };
  const drive = await driveClient();
  const res = await drive.files.list({
    q: `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`,
    fields: 'nextPageToken, files(id,name,mimeType,size,modifiedTime)',
    pageSize: 200,
    pageToken,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  return {
    files: (res.data.files ?? []).map((f) => ({
      id: f.id!,
      name: f.name!,
      mimeType: f.mimeType ?? 'image/jpeg',
      size: Number(f.size ?? 0),
      modifiedTime: f.modifiedTime ?? undefined,
    })),
    nextPageToken: res.data.nextPageToken ?? undefined,
  };
}

/** ดาวน์โหลดไฟล์ต้นฉบับจาก Drive (ใช้ใน image proxy และ worker) */
export async function readOriginal(driveFileId: string): Promise<{
  body: ReadableStream<Uint8Array> | Buffer;
  mimeType: string;
  size: number;
}> {
  if (driveFileId.startsWith('local_') || !HAS_DRIVE) {
    const file = path.join(FILES_DIR, driveFileId);
    const buf = await fs.readFile(file);
    return { body: buf, mimeType: guessMime(driveFileId), size: buf.length };
  }
  const drive = await driveClient();
  const meta = await drive.files.get({
    fileId: driveFileId,
    fields: 'size,mimeType',
    supportsAllDrives: true,
  });
  const res = await drive.files.get(
    { fileId: driveFileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'arraybuffer' },
  );
  const buf = Buffer.from(res.data as ArrayBuffer);
  return {
    body: buf,
    mimeType: meta.data.mimeType ?? 'image/jpeg',
    size: Number(meta.data.size ?? buf.length),
  };
}

export async function deleteOriginal(driveFileId: string): Promise<void> {
  if (driveFileId.startsWith('local_') || !HAS_DRIVE) {
    await fs.rm(path.join(FILES_DIR, driveFileId), { force: true });
    return;
  }
  const drive = await driveClient();
  await drive.files.delete({ fileId: driveFileId, supportsAllDrives: true });
}

/* ══════════════════════ local originals (demo) ══════════════════════ */

export async function writeLocalOriginal(fileId: string, data: Buffer): Promise<void> {
  await fs.mkdir(FILES_DIR, { recursive: true });
  await fs.writeFile(path.join(FILES_DIR, fileId), data);
}

async function listLocalFiles(): Promise<DriveFileMeta[]> {
  try {
    const names = await fs.readdir(FILES_DIR);
    return Promise.all(
      names.map(async (n) => {
        const st = await fs.stat(path.join(FILES_DIR, n));
        return { id: n, name: n, mimeType: guessMime(n), size: st.size };
      }),
    );
  } catch {
    return [];
  }
}

function guessMime(name: string): string {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.heic') return 'image/heic';
  return 'image/jpeg';
}

/* ══════════════════════ thumbnails ══════════════════════ */

/** อัป thumbnail — Supabase Storage เมื่อพร้อม, ไม่งั้นเก็บลงดิสก์ */
export async function putThumbnail(key: string, data: Buffer): Promise<string> {
  if (IS_DEMO) {
    await fs.mkdir(THUMBS_DIR, { recursive: true });
    await fs.writeFile(path.join(THUMBS_DIR, key.replaceAll('/', '_')), data);
    return key;
  }
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(env.supabaseUrl!, env.supabaseServiceKey!, {
    auth: { persistSession: false },
  });
  const { error } = await sb.storage
    .from(env.supabaseBucket)
    .upload(key, data, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
  return key;
}

export async function getThumbnail(key: string): Promise<Buffer | null> {
  if (IS_DEMO) {
    try {
      return await fs.readFile(path.join(THUMBS_DIR, key.replaceAll('/', '_')));
    } catch {
      return null;
    }
  }
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(env.supabaseUrl!, env.supabaseServiceKey!, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.storage.from(env.supabaseBucket).download(key);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

export async function deleteThumbnail(key: string): Promise<void> {
  if (IS_DEMO) {
    await fs.rm(path.join(THUMBS_DIR, key.replaceAll('/', '_')), { force: true });
    return;
  }
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(env.supabaseUrl!, env.supabaseServiceKey!, {
    auth: { persistSession: false },
  });
  await sb.storage.from(env.supabaseBucket).remove([key]);
}
