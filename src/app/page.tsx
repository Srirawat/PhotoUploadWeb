import Link from 'next/link';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { IS_DEMO, HAS_DRIVE } from '@/lib/env';
import { Badge, Card, EmptyState, Notice } from '@/components/ui';
import { AlbumCreateForm } from '@/components/album-create-form';
import { formatThaiDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getSessionUser();
  const albums = await db().listAlbums({ viewerId: user?.id ?? null });

  const withCovers = await Promise.all(
    albums.map(async (album) => {
      const { items, total } = await db().listPhotos({
        albumId: album.id,
        limit: 1,
        order: 'taken_desc',
      });
      return { album, cover: items[0] ?? null, count: total };
    }),
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">อัลบั้ม</h1>
        <p className="text-sm text-muted">
          ไฟล์ต้นฉบับอยู่บน Google Drive ของคุณ เว็บนี้เป็นแค่หน้าแสดงผลและดัชนีสำหรับค้นหา
        </p>
      </section>

      {IS_DEMO && (
        <Notice tone="warn" title="กำลังรันในโหมดทดลอง">
          ยังไม่ได้ตั้งค่า Supabase ระบบจึงเก็บข้อมูลลงไฟล์ใน <code>.data/</code> แทน
          {!HAS_DRIVE && ' และเก็บไฟล์รูปไว้ในเครื่องแทน Google Drive'} —
          เหมาะกับการลองใช้งาน ดูวิธีต่อของจริงได้ที่ <code>docs/SETUP.md</code>
        </Notice>
      )}

      {user?.role === 'owner' && <AlbumCreateForm hasDrive={HAS_DRIVE} />}

      {withCovers.length === 0 ? (
        <EmptyState
          title="ยังไม่มีอัลบั้ม"
          hint={
            user?.role === 'owner'
              ? 'สร้างอัลบั้มแรกด้านบน แล้วอัปโหลดรูปหรือผูกโฟลเดอร์ Drive'
              : 'อัลบั้มสาธารณะจะแสดงที่นี่ ถ้าได้รับลิงก์แชร์มาให้เปิดลิงก์นั้นได้เลย'
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {withCovers.map(({ album, cover, count }) => (
            <li key={album.id}>
              <Link href={`/a/${album.id}`} className="block">
                <Card className="overflow-hidden p-0 transition-shadow hover:shadow-md">
                  <div className="aspect-[3/2] w-full bg-border/60">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/img/${cover.id}`}
                        alt={album.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-muted">
                        ยังไม่มีรูป
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 p-4">
                    <div className="flex items-center gap-2">
                      <h2 className="font-medium">{album.title}</h2>
                      <Badge tone={album.visibility === 'public' ? 'ok' : 'neutral'}>
                        {album.visibility === 'public' ? 'สาธารณะ' : 'ส่วนตัว'}
                      </Badge>
                      {album.clustering_enabled && <Badge tone="accent">จัดกลุ่มใบหน้า</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      {count} รูป · อัปเดต {formatThaiDate(album.updated_at)}
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
