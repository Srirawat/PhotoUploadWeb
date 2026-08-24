import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { body, fail, json, route } from '@/lib/api';

type Ctx = { params: Promise<{ id: string }> };

/**
 * ตั้งชื่อกลุ่ม (US-09) — สร้าง/ผูก person แล้วตั้ง is_locked
 * is_locked = true แปลว่า Owner ยืนยันแล้ว ระบบจะไม่ขยับ centroid หรือรื้อกลุ่มนี้อีก
 */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const cluster = await db().getCluster(id);
  if (!cluster || cluster.owner_id !== owner.id) return fail(404, 'ไม่พบกลุ่มนี้');

  const { name } = await body<{ name: string }>(req);
  const trimmed = (name ?? '').trim();

  if (!trimmed) {
    // ลบชื่อออก = คืนกลุ่มให้ระบบจัดการต่อได้
    await db().updateCluster(id, { person_id: null, is_locked: false });
    return json({ ok: true, person: null });
  }

  const existing = (await db().listPersons(owner.id)).find(
    (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
  );
  const person = existing ?? (await db().createPerson({ owner_id: owner.id, name: trimmed }));

  if (!person.cover_face_id && cluster.cover_face_id) {
    await db().updatePerson(person.id, { cover_face_id: cluster.cover_face_id });
  }
  await db().updateCluster(id, { person_id: person.id, is_locked: true });
  return json({ ok: true, person });
});
