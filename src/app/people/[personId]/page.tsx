import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/constants';
import { PhotoGrid } from '@/components/photo-grid';
import { ForgetPersonButton } from '@/components/forget-person-button';

export const dynamic = 'force-dynamic';

export default async function PersonPage({
  params,
}: {
  params: Promise<{ personId: string }>;
}) {
  const { personId } = await params;
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const person = await db().getPerson(personId);
  if (!person || person.owner_id !== user.id) notFound();

  const { items, total } = await db().listPhotos({
    personId,
    ownerId: user.id,
    limit: PAGE_SIZE,
    order: 'taken_desc',
  });
  const facets = await db().photoFacets(null);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/people" className="text-sm text-muted hover:text-fg">
          ← บุคคลทั้งหมด
        </Link>
        <h1 className="text-2xl font-semibold">{person.name}</h1>
        <span className="text-sm text-muted">{total} รูป</span>
        <div className="ml-auto">
          {/* §12.2 — ช่องทางให้ลบข้อมูลใบหน้าของบุคคลนี้ออกจากระบบ */}
          <ForgetPersonButton personId={person.id} name={person.name} />
        </div>
      </div>

      <PhotoGrid
        initialPhotos={items}
        total={total}
        albumTitle={person.name}
        canDownload
        facets={facets}
        showFilters={false}
        showFindMe={false}
      />
    </div>
  );
}
