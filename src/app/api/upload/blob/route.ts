import { requireOwner } from '@/lib/auth';
import { writeLocalOriginal } from '@/lib/storage';
import { fail, json, route } from '@/lib/api';

/**
 * ปลายทางสำรองสำหรับโหมด demo (ไม่ได้ต่อ Google Drive)
 * รับไฟล์ต้นฉบับตรง ๆ แล้วเก็บลง .data/files
 *
 * บน Vercel เส้นทางนี้จะชนเพดาน body 4.5 MB — จึงใช้เฉพาะตอน dev
 * เส้นทางจริงคือ resumable upload เข้า Drive ตาม §8.1
 */
export const PUT = route(async (req: Request) => {
  await requireOwner();
  const id = new URL(req.url).searchParams.get('id');
  if (!id?.startsWith('local_')) return fail(400, 'id ไม่ถูกต้อง');
  const buf = Buffer.from(await req.arrayBuffer());
  await writeLocalOriginal(id, buf);
  return json({ id, size: buf.length });
});
