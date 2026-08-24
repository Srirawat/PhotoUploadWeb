import { requireOwner } from '@/lib/auth';
import { putThumbnail } from '@/lib/storage';
import { fail, json, route } from '@/lib/api';

/**
 * §8.1 ข้อ 7 — รับ thumbnail ที่ browser ย่อมาแล้ว (~1600px, JPEG q80 ≈ 300 KB)
 * แล้วส่งต่อเข้า Supabase Storage
 */
export const POST = route(async (req: Request) => {
  await requireOwner();
  const key = new URL(req.url).searchParams.get('key');
  if (!key || !/^[\w./-]+$/.test(key)) return fail(400, 'key ไม่ถูกต้อง');
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length === 0) return fail(400, 'ไม่มีข้อมูลรูป');
  await putThumbnail(key, buf);
  return json({ key, size: buf.length });
});
