import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { PAGE_SIZE } from '@/lib/constants';
import { fail, json, route } from '@/lib/api';

/**
 * รายการรูปสำหรับ infinite scroll + ฟิลเตอร์ (US-06)
 * ตรวจสิทธิ์ทุกครั้งฝั่ง server — รวมถึงเส้นทาง share token (§12.3)
 */
export const GET = route(async (req: Request) => {
  const url = new URL(req.url);
  const albumId = url.searchParams.get('albumId');
  const shareToken = url.searchParams.get('token');
  const viewer = await getSessionUser();

  const access = await resolveAlbumAccess({ albumId, shareToken, viewer });
  if (typeof access === 'string') return fail(403, 'ไม่มีสิทธิ์เข้าถึงอัลบั้มนี้');

  const page = Math.max(0, Number(url.searchParams.get('page') ?? 0));
  const result = await db().listPhotos({
    albumId: access.album.id,
    camera: url.searchParams.get('camera') ?? undefined,
    lens: url.searchParams.get('lens') ?? undefined,
    from: url.searchParams.get('from') ?? undefined,
    to: url.searchParams.get('to') ?? undefined,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    order: 'taken_desc',
  });

  return json({
    items: result.items,
    total: result.total,
    page,
    hasMore: (page + 1) * PAGE_SIZE < result.total,
  });
});
