import 'server-only';
import { DOWNLOAD_POLICY } from '@/lib/constants';
import { db } from '@/lib/db';
import type { ShareLink } from '@/lib/db/types';

/** ผลการตรวจโควตาก่อนออก manifest (§11.5) */
export interface QuotaVerdict {
  ok: boolean;
  reason?: string;
  remainingBytes?: number;
}

export async function checkDownloadQuota(opts: {
  shareLink: ShareLink | null;
  ipHash: string;
  photoCount: number;
  bytesTotal: number;
}): Promise<QuotaVerdict> {
  if (opts.photoCount > DOWNLOAD_POLICY.maxPhotosPerRequest) {
    return {
      ok: false,
      reason: `เลือกได้สูงสุด ${DOWNLOAD_POLICY.maxPhotosPerRequest} รูปต่อครั้ง (เลือกมา ${opts.photoCount} รูป)`,
    };
  }

  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const byIp = await db().downloadUsage({ ipHash: opts.ipHash, sinceISO: hourAgo });
  if (byIp.events >= DOWNLOAD_POLICY.maxDownloadsPerHourPerIp) {
    return {
      ok: false,
      reason: `ดาวน์โหลดได้ ${DOWNLOAD_POLICY.maxDownloadsPerHourPerIp} ครั้ง/ชั่วโมง — ลองใหม่อีกครั้งในภายหลัง`,
    };
  }

  if (opts.shareLink) {
    if (!opts.shareLink.allow_download) {
      return { ok: false, reason: 'ลิงก์นี้ถูกตั้งค่าให้ดูได้อย่างเดียว ดาวน์โหลดไม่ได้' };
    }
    const dayAgo = new Date(Date.now() - 86400_000).toISOString();
    const quota =
      opts.shareLink.daily_bytes_quota ?? DOWNLOAD_POLICY.defaultDailyBytesPerLink;
    const used = await db().downloadUsage({
      shareLinkId: opts.shareLink.id,
      sinceISO: dayAgo,
    });
    const remaining = quota - used.bytes;
    if (opts.bytesTotal > remaining) {
      return {
        ok: false,
        reason: 'ลิงก์นี้ใช้โควตาดาวน์โหลดของวันนี้เกือบหมดแล้ว ลองใหม่พรุ่งนี้หรือแจ้งเจ้าของอัลบั้ม',
        remainingBytes: Math.max(0, remaining),
      };
    }
    return { ok: true, remainingBytes: remaining };
  }

  return { ok: true };
}

/** rate limit แบบง่ายในหน่วยความจำ — ใช้กับ /api/face/search (§12.3) */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
  return true;
}

export function clientIp(headers: Headers): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    headers.get('x-real-ip') ??
    '0.0.0.0'
  );
}
