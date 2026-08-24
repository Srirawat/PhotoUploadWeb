import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { Card, EmptyState } from '@/components/ui';
import { FaceThumb } from '@/components/face-thumb';

export const dynamic = 'force-dynamic';

/** รายชื่อบุคคลที่ tag ไว้ (US-09) */
export default async function PeoplePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const persons = await db().listPersons(user.id);
  const clusters = await db().listClusters({ ownerId: user.id, named: true });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">บุคคล</h1>
        <p className="text-sm text-muted">
          ตั้งชื่อให้กลุ่มใบหน้าได้ที่หน้า <Link href="/admin/faces" className="underline">กลุ่มใบหน้า</Link>
        </p>
      </header>

      {persons.length === 0 ? (
        <EmptyState
          title="ยังไม่มีใครถูกตั้งชื่อ"
          hint="ไปที่หน้ากลุ่มใบหน้า แล้วตั้งชื่อให้กลุ่มที่โผล่บ่อยที่สุดก่อน"
        />
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {persons.map((person) => {
            const cluster = clusters.find((c) => c.person_id === person.id);
            return (
              <li key={person.id}>
                <Link href={`/people/${person.id}`}>
                  <Card className="flex flex-col items-center gap-2 p-3 transition-shadow hover:shadow-md">
                    <FaceThumb
                      photoId={cluster?.cover_photo_id ?? null}
                      bbox={cluster?.cover_bbox ?? null}
                      size={112}
                      className="rounded-full"
                    />
                    <p className="truncate text-sm font-medium">{person.name}</p>
                    <p className="text-xs text-muted">{person.photo_count} รูป</p>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
