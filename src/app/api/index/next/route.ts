import { db } from '@/lib/db';
import { requireOwner } from '@/lib/auth';
import { json, route } from '@/lib/api';

/**
 * §11.4 ทางเลือก (ก) — Owner เปิดหน้า /admin/index ทิ้งไว้
 * หน้านั้นดึงรูปที่ยัง awaiting_face มาทีละชุด แล้วรัน face-api.js ในเบราว์เซอร์
 */
export const GET = route(async (req: Request) => {
  const owner = await requireOwner();
  const limit = Math.min(20, Number(new URL(req.url).searchParams.get('limit') ?? 5));

  const { items, total } = await db().listPhotos({
    ownerId: owner.id,
    status: 'awaiting_face',
    limit,
    order: 'created_desc',
  });

  return json({
    photos: items.map((p) => ({
      id: p.id,
      filename: p.filename,
      albumId: p.album_id,
      url: `/api/img/${p.id}`,
    })),
    remaining: total,
  });
});
