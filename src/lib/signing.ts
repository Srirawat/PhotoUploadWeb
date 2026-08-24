import crypto from 'node:crypto';
import { env } from '@/lib/env';

/**
 * ลายเซ็นอายุสั้นสำหรับ URL รูปต้นฉบับใน ZIP manifest (§8.4 ข้อ 4)
 * รูปแบบ: <expiryEpoch>.<hmac>
 */
export function sign(payload: string, ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const mac = hmac(`${payload}:${exp}`);
  return `${exp}.${mac}`;
}

export function verify(payload: string, token: string | null): boolean {
  if (!token) return false;
  const [expStr, mac] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = hmac(`${payload}:${exp}`);
  return timingSafeEqual(mac ?? '', expected);
}

function hmac(data: string): string {
  return crypto.createHmac('sha256', env.appSecret).update(data).digest('base64url');
}

function timingSafeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/** hash IP สำหรับ log — ไม่เก็บ IP ดิบ (PDPA §12.2) */
export function hashIp(ip: string): string {
  return crypto
    .createHmac('sha256', env.appSecret)
    .update(`ip:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

/** cookie session แบบเซ็น (ใช้เฉพาะโหมด demo) */
export function signSession(value: string): string {
  return `${Buffer.from(value).toString('base64url')}.${hmac(value)}`;
}

export function readSignedSession(cookie: string | undefined): string | null {
  if (!cookie) return null;
  const [b64, mac] = cookie.split('.');
  if (!b64 || !mac) return null;
  const value = Buffer.from(b64, 'base64url').toString('utf8');
  return timingSafeEqual(mac, hmac(value)) ? value : null;
}
