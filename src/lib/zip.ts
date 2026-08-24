'use client';

import { downloadZip } from 'client-zip';
import { ZIP_CAPS } from '@/lib/constants';

/**
 * ดาวน์โหลดหลายรูปเป็น ZIP — ซิปฝั่งเบราว์เซอร์แบบ streaming (§8.4)
 *
 * client-zip เขียนแบบ STORE (ไม่บีบอัด) อยู่แล้ว ซึ่งคือสิ่งที่เราต้องการ:
 * JPEG บีบซ้ำได้ไม่ถึง 2% แต่กิน CPU มาก
 */

export interface ZipFile {
  photoId: string;
  name: string;
  size: number;
  url: string;
}

export type ZipMode = 'streaming' | 'desktopBlob' | 'mobileBlob';

export interface ZipCapability {
  mode: ZipMode;
  maxPhotos: number;
  maxBytes: number;
  /** คำอธิบายไว้บอกผู้ใช้ว่าทำไมเพดานถึงต่างกัน (§11.6) */
  reason: string;
}

/**
 * §11.6 — File System Access API มีเฉพาะ Chrome/Edge บนเดสก์ท็อป
 * เบราว์เซอร์อื่นต้องสร้าง ZIP ทั้งก้อนในหน่วยความจำ จึงต้องลดเพดานลง
 */
export function detectZipCapability(): ZipCapability {
  if (typeof window === 'undefined') {
    return {
      mode: 'mobileBlob',
      maxPhotos: ZIP_CAPS.mobileBlob.photos,
      maxBytes: ZIP_CAPS.mobileBlob.bytes,
      reason: '',
    };
  }

  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const hasPicker = typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';

  if (hasPicker && !isMobile) {
    return {
      mode: 'streaming',
      maxPhotos: ZIP_CAPS.streaming.photos,
      maxBytes: ZIP_CAPS.streaming.bytes,
      reason: 'เบราว์เซอร์นี้เขียนไฟล์ลงดิสก์ได้โดยตรง จึงไม่จำกัดขนาดรวม',
    };
  }
  if (isMobile) {
    return {
      mode: 'mobileBlob',
      maxPhotos: ZIP_CAPS.mobileBlob.photos,
      maxBytes: ZIP_CAPS.mobileBlob.bytes,
      reason:
        'บนมือถือ ZIP ต้องถูกสร้างในหน่วยความจำทั้งก้อน ระบบจะปิดแท็บถ้าใช้ RAM มากเกินไป จึงเลือกได้น้อยกว่าบนคอมพิวเตอร์',
    };
  }
  return {
    mode: 'desktopBlob',
    maxPhotos: ZIP_CAPS.desktopBlob.photos,
    maxBytes: ZIP_CAPS.desktopBlob.bytes,
    reason:
      'Safari และ Firefox ยังเขียนไฟล์ลงดิสก์โดยตรงไม่ได้ ZIP จึงถูกสร้างในหน่วยความจำก่อน',
  };
}

export interface ZipProgress {
  done: number;
  total: number;
  bytesDone: number;
  currentName: string;
}

export interface ZipResult {
  cancelled: boolean;
  written: number;
  bytes: number;
  /** ไฟล์ที่โหลดไม่สำเร็จ — ข้ามไปแล้วสรุปตอนจบ ไม่ล้มทั้งงาน (§10.4) */
  failed: { name: string; reason: string }[];
}

const CONCURRENCY = 4;

export async function zipAndSave(opts: {
  files: ZipFile[];
  filename: string;
  capability: ZipCapability;
  signal?: AbortSignal;
  onProgress?: (p: ZipProgress) => void;
}): Promise<ZipResult> {
  const { files, capability, signal, onProgress } = opts;
  const failed: ZipResult['failed'] = [];
  let done = 0;
  let bytesDone = 0;

  // ขอที่บันทึกไฟล์ "ก่อน" เริ่มโหลด — showSaveFilePicker ต้องถูกเรียกจาก user gesture
  let writable: FileSystemWritableFileStream | null = null;
  if (capability.mode === 'streaming') {
    try {
      const picker = (window as unknown as {
        showSaveFilePicker: (o: unknown) => Promise<FileSystemFileHandle>;
      }).showSaveFilePicker;
      const handle = await picker({
        suggestedName: opts.filename,
        types: [{ description: 'ZIP archive', accept: { 'application/zip': ['.zip'] } }],
      });
      writable = await handle.createWritable();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { cancelled: true, written: 0, bytes: 0, failed: [] };
      }
      writable = null; // ผู้ใช้ปฏิเสธหรือ API ใช้ไม่ได้ → ตกไปใช้ Blob
    }
  }

  async function fetchOne(file: ZipFile) {
    try {
      const res = await fetch(file.url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      return { name: file.name, input: blob, lastModified: new Date() };
    } catch (err) {
      if (signal?.aborted) throw err;
      failed.push({
        name: file.name,
        reason: err instanceof Error ? err.message : 'โหลดไม่สำเร็จ',
      });
      return null;
    }
  }

  /** ดึงล่วงหน้าได้หลายไฟล์ แต่ป้อนเข้า ZIP ตามลำดับเดิม */
  async function* stream() {
    const pending: (Promise<Awaited<ReturnType<typeof fetchOne>>> | null)[] = [];
    let started = 0;
    for (let i = 0; i < files.length; i++) {
      while (started < files.length && started < i + CONCURRENCY) {
        pending[started] = fetchOne(files[started]);
        started++;
      }
      const item = await pending[i]!;
      pending[i] = null;
      if (signal?.aborted) return;
      done++;
      if (item) {
        bytesDone += (item.input as Blob).size;
        onProgress?.({ done, total: files.length, bytesDone, currentName: item.name });
        yield item;
      } else {
        onProgress?.({ done, total: files.length, bytesDone, currentName: files[i].name });
      }
    }
  }

  try {
    const response = downloadZip(stream());

    if (writable) {
      await response.body!.pipeTo(writable, { signal });
    } else {
      const blob = await response.blob();
      if (signal?.aborted) return { cancelled: true, written: done, bytes: bytesDone, failed };
      triggerBlobDownload(blob, opts.filename);
    }
  } catch (err) {
    if (signal?.aborted || (err as Error)?.name === 'AbortError') {
      try {
        await writable?.abort();
      } catch {
        /* ปิดไม่ได้ก็ปล่อย */
      }
      return { cancelled: true, written: done, bytes: bytesDone, failed };
    }
    throw err;
  }

  return { cancelled: false, written: done - failed.length, bytes: bytesDone, failed };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
