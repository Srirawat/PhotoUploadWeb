import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { json, route } from '@/lib/api';

/** US-18 — รายการกลุ่ม เรียงตามจำนวนสมาชิกมากไปน้อย */
export const GET = route(async (req: Request) => {
  const owner = await requireOwner();
  const named = new URL(req.url).searchParams.get('named');
  const clusters = await db().listClusters({
    ownerId: owner.id,
    named: named === null ? undefined : named === 'true',
  });
  const counts = await db().countFaces(owner.id);
  return json({ clusters, counts });
});
