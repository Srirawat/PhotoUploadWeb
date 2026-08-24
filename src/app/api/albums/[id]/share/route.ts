import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { body, fail, json, route } from '@/lib/api';

type Ctx = { params: Promise<{ id: string }> };

/** สร้างลิงก์แชร์ (US-11) */
export const POST = route(async (req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const album = await db().getAlbum(id);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');

  const input = await body<{
    expiresInDays?: number | null;
    dailyGb?: number | null;
    allowDownload?: boolean;
  }>(req);

  const expires_at =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 86400_000).toISOString()
      : null;

  const link = await db().createShareLink({
    album_id: id,
    expires_at,
    daily_bytes_quota: input.dailyGb ? Math.round(input.dailyGb * 1024 ** 3) : null,
    allow_download: input.allowDownload ?? true,
  });
  return json({ link }, { status: 201 });
});

/** เพิกถอนลิงก์ทันที (US-12) */
export const DELETE = route(async (req: Request, ctx: Ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const album = await db().getAlbum(id);
  if (!album || album.owner_id !== owner.id) return fail(404, 'ไม่พบอัลบั้ม');

  const { linkId } = await body<{ linkId: string }>(req);
  const links = await db().listShareLinks(id);
  if (!links.some((l) => l.id === linkId)) return fail(404, 'ไม่พบลิงก์นี้');
  await db().revokeShareLink(linkId);
  return json({ ok: true });
});
