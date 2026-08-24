import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { body, fail, json, route } from '@/lib/api';
import type { Album } from '@/lib/db/types';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const album = await db().getAlbum(id);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');

  const patch = await body<Partial<Album>>(req);
  const allowed: (keyof Album)[] = [
    'title',
    'description',
    'visibility',
    'drive_folder_id',
    'cover_photo_id',
    'clustering_enabled',
    'show_names_to_guests',
  ];
  const clean = Object.fromEntries(
    Object.entries(patch).filter(([k]) => allowed.includes(k as keyof Album)),
  );
  return json({ album: await db().updateAlbum(id, clean) });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const album = await db().getAlbum(id);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');
  await db().deleteAlbum(id);
  return json({ ok: true });
});
