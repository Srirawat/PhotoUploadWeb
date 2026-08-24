import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { HAS_DRIVE } from '@/lib/env';
import { Notice } from '@/components/ui';
import { Uploader } from '@/components/uploader';

export const dynamic = 'force-dynamic';

export default async function UploadPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const albums = (await db().listAlbums({ viewerId: user.id })).filter(
    (a) => a.owner_id === user.id,
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">อัปโหลดรูป</h1>
        <p className="text-sm text-muted">
          ไฟล์ต้นฉบับถูกส่งตรงเข้า{HAS_DRIVE ? ' Google Drive' : 'ที่เก็บในเครื่อง'}
          โดยไม่ผ่านเซิร์ฟเวอร์ของเว็บ
        </p>
      </header>

      {!HAS_DRIVE && (
        <Notice tone="warn" title="ยังไม่ได้ต่อ Google Drive">
          ตอนนี้ไฟล์จะถูกเก็บไว้ใน <code>.data/files</code> ของเครื่องที่รันเว็บ
          ซึ่งใช้ได้เฉพาะตอน dev — บน Vercel เส้นทางนี้จะชนเพดาน body 4.5 MB
          ดูวิธีต่อ Drive ได้ที่ <code>docs/SETUP.md</code>
        </Notice>
      )}

      <Uploader albums={albums} />
    </div>
  );
}
