import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { body, fail, json, route } from '@/lib/api';

export const GET = route(async () => {
  const owner = await requireOwner();
  return json({ persons: await db().listPersons(owner.id) });
});

/**
 * §12.2 — "ปุ่มลบใบหน้าของฉันออกจากระบบ"
 * ลบ descriptor ทั้งหมดของคนนั้น รวมถึงกลุ่มที่ผูกไว้ ไม่แตะไฟล์รูป
 */
export const DELETE = route(async (req: Request) => {
  const owner = await requireOwner();
  const { personId } = await body<{ personId: string }>(req);
  const person = await db().getPerson(personId);
  if (!person || person.owner_id !== owner.id) return fail(404, 'ไม่พบบุคคลนี้');
  const deleted = await db().deleteFacesOfPerson(personId);
  return json({ deleted });
});
