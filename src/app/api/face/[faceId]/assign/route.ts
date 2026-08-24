import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { euclidean } from '@/lib/face/math';
import { body, fail, json, route } from '@/lib/api';

type Ctx = { params: Promise<{ faceId: string }> };

/**
 * US-19 — ย้ายใบหน้าไปกลุ่มอื่น หรือดึงออกจากกลุ่ม ("ไม่ใช่คนนี้")
 * ทุกการแก้ด้วยมือทำเครื่องหมาย assigned_by = 'manual' เพื่อไม่ให้ระบบย้ายกลับเอง
 */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { faceId } = await ctx.params;
  const face = await db().getFace(faceId);
  if (!face) return fail(404, 'ไม่พบใบหน้านี้');

  const photo = await db().getPhoto(face.photo_id);
  if (!photo || photo.owner_id !== owner.id) return fail(403, 'ไม่มีสิทธิ์');

  const { clusterId } = await body<{ clusterId: string | null }>(req);
  const previous = face.cluster_id;

  if (clusterId) {
    const target = await db().getCluster(clusterId);
    if (!target || target.owner_id !== owner.id) return fail(404, 'ไม่พบกลุ่มปลายทาง');
    await db().updateFace(faceId, {
      cluster_id: clusterId,
      cluster_distance: euclidean(target.centroid, face.descriptor),
      assigned_by: 'manual',
    });
    await db().recountCluster(clusterId);
  } else {
    await db().updateFace(faceId, {
      cluster_id: null,
      cluster_distance: null,
      assigned_by: 'manual',
    });
  }

  if (previous && previous !== clusterId) await db().recountCluster(previous);
  return json({ ok: true });
});
