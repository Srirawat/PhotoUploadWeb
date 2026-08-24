'use client';

import { THUMB_LONG_EDGE } from '@/lib/constants';

/**
 * §8.1 ข้อ 3 — ย่อรูปและสร้าง blurhash ในเบราว์เซอร์
 * ทำที่ฝั่ง client เพื่อไม่ต้องมี worker ฝั่ง server เลยสำหรับ path การอัปโหลด
 */

export interface PreparedImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  thumbnail: Blob;
  blurhash: string | null;
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;

  const scale = Math.min(1, THUMB_LONG_EDGE / Math.max(width, height));
  const tw = Math.max(1, Math.round(width * scale));
  const th = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('เบราว์เซอร์นี้ใช้ canvas ไม่ได้');
  ctx.drawImage(bitmap, 0, 0, tw, th);

  const thumbnail = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('สร้าง thumbnail ไม่สำเร็จ'))),
      'image/jpeg',
      0.8,
    );
  });

  return { bitmap, width, height, thumbnail, blurhash: await makeBlurhash(bitmap) };
}

async function makeBlurhash(bitmap: ImageBitmap): Promise<string | null> {
  try {
    const { encode } = await import('blurhash');
    const size = 32;
    const ratio = bitmap.width / bitmap.height;
    const w = ratio >= 1 ? size : Math.max(1, Math.round(size * ratio));
    const h = ratio >= 1 ? Math.max(1, Math.round(size / ratio)) : size;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    return encode(data.data, w, h, 4, 3);
  } catch {
    return null;
  }
}

/** แปลง blurhash เป็น data URL เล็ก ๆ ไว้แสดงระหว่างรอรูปจริง (§10.1) */
export async function blurhashToDataUrl(
  hash: string,
  w = 32,
  h = 32,
): Promise<string | null> {
  try {
    const { decode } = await import('blurhash');
    const pixels = decode(hash, w, h);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imageData = ctx.createImageData(w, h);
    imageData.data.set(pixels);
    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL();
  } catch {
    return null;
  }
}

/** โหลด Blob เป็น <img> เพื่อป้อนให้ face-api */
export function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('เปิดไฟล์รูปไม่ได้'));
    };
    img.src = url;
  });
}
