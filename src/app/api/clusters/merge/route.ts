import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { euclidean, mean } from '@/lib/face/math';
import { body, fail, json, route } from '@/lib/api';

/**
 * US-19 — รวมหลายกลุ่มเป็นคนเดียวกัน
 * เก็บกลุ่มแรกไว้เป็นหลัก ย้ายสมาชิกที่เหลือเข้ามา แล้วคำนวณ centroid ใหม่
 */
export const POST = route(async (req: Request) => {
  const owner = await requireOwner();
  const { clusterIds } = await body<{ clusterIds: string[] }>(req);
  if (!Array.isArray(clusterIds) || clusterIds.length < 2) {
    return fail(400, 'ต้องเลือกอย่างน้อย 2 กลุ่ม');
  }

  const clusters = await Promise.all(clusterIds.map((id) => db().getCluster(id)));
  if (clusters.some((c) => !c || c.owner_id !== owner.id)) {
    return fail(404, 'มีกลุ่มที่ไม่พบหรือไม่ใช่ของคุณ');
  }

  // เลือกกลุ่มที่มีชื่ออยู่แล้วเป็นตัวหลัก ถ้าไม่มีก็ใช้กลุ่มที่ใหญ่สุด
  const sorted = clusters
    .filter((c): c is NonNullable<typeof c> => c !== null)
    .sort((a, b) => {
      if (!!a.person_id !== !!b.person_id) return a.person_id ? -1 : 1;
      return b.face_count - a.face_count;
    });
  const [primary, ...rest] = sorted;

  for (const c of rest) {
    await db().reassignFaces(c.id, primary.id);
    await db().deleteCluster(c.id);
  }

  const members = await db().listFacesByCluster(primary.id, owner.id);
  const centroid = mean(members.map((f) => f.descriptor));
  await db().updateCluster(primary.id, { centroid, face_count: members.length });
  for (const f of members) {
    await db().updateFace(f.id, { cluster_distance: euclidean(centroid, f.descriptor) });
  }
  await db().recountCluster(primary.id);

  return json({ clusterId: primary.id, merged: rest.length, faces: members.length });
});
