import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { fail, json, route } from '@/lib/api';

type Ctx = { params: Promise<{ id: string }> };

/**
 * §12.2 — "Owner ลบข้อมูลใบหน้าทั้งหมดของอัลบั้มได้ในคลิกเดียว"
 * ลบเฉพาะ descriptor/bbox ไม่แตะไฟล์รูป
 */
export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const album = await db().getAlbum(id);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');

  const deleted = await db().deleteFacesOfAlbum(id);
  await db().updateAlbum(id, { clustering_enabled: false });
  return json({ deleted });
});
