import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { HAS_DRIVE } from '@/lib/env';
import { Badge, Card, Notice } from '@/components/ui';
import { SyncPanel } from '@/components/sync-panel';
import { formatThaiDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  pending: 'รอประมวลผล',
  processing: 'กำลังประมวลผล',
  awaiting_face: 'รอตรวจใบหน้า',
  indexed: 'พร้อมค้นหา',
  failed: 'ไม่สำเร็จ',
};

/** US-02 / US-03 — สั่ง sync และดูสถานะการประมวลผลของแต่ละรูป */
export default async function SyncPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const [albums, statusCounts, jobs, jobCounts] = await Promise.all([
    db().listAlbums({ viewerId: user.id }),
    db().countPhotosByStatus(),
    db().listJobs(25),
    db().jobCounts(),
  ]);
  const mine = albums.filter((a) => a.owner_id === user.id);
  const failedPhotos = await db().listPhotos({
    ownerId: user.id,
    status: 'failed',
    limit: 10,
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">ซิงก์จาก Google Drive</h1>
        <p className="text-sm text-muted">
          โยนไฟล์เข้าโฟลเดอร์ Drive ตามปกติ แล้วกด Sync ให้เว็บเห็นรูปใหม่
        </p>
      </header>

      {!HAS_DRIVE && (
        <Notice tone="warn" title="ยังไม่ได้ตั้งค่า Google Drive">
          การซิงก์จะอ่านไฟล์จาก <code>.data/files</code> แทน — ใช้ทดลองกลไก job queue ได้
          แต่ยังไม่ได้เชื่อม Drive จริง ดู <code>docs/SETUP.md</code>
        </Notice>
      )}

      <SyncPanel albums={mine.map((a) => ({ id: a.id, title: a.title, folder: a.drive_folder_id }))} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">สถานะรูปทั้งหมด</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {Object.entries(STATUS_LABEL).map(([key, label]) => (
              <li key={key} className="rounded-lg border border-border px-3 py-1.5">
                {label}: <strong>{statusCounts[key] ?? 0}</strong>
              </li>
            ))}
          </ul>
          {(statusCounts.awaiting_face ?? 0) > 0 && (
            <Notice tone="info">
              มี {statusCounts.awaiting_face} รูปที่รอตรวจใบหน้า — เปิดหน้า{' '}
              <a href="/admin/index" className="underline">ประมวลผลใบหน้า</a>{' '}
              ทิ้งไว้ให้เบราว์เซอร์ทยอยทำ
            </Notice>
          )}
          {failedPhotos.items.length > 0 && (
            <div className="text-sm">
              <p className="mb-1 font-medium text-danger">รูปที่ประมวลผลไม่สำเร็จ</p>
              <ul className="flex flex-col gap-1 text-xs text-muted">
                {failedPhotos.items.map((p) => (
                  <li key={p.id} className="truncate">
                    {p.filename} — {p.index_error ?? 'ไม่ทราบสาเหตุ'}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-medium">คิวงาน</h2>
            <span className="text-xs text-muted">
              queued {jobCounts.queued ?? 0} · running {jobCounts.running ?? 0} · done{' '}
              {jobCounts.done ?? 0} · failed {jobCounts.failed ?? 0}
            </span>
          </div>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted">ยังไม่มีงานในคิว</p>
          ) : (
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-xs">
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className="flex items-center gap-2 rounded-lg border border-border px-2 py-1"
                >
                  <code>{job.type}</code>
                  <Badge
                    tone={
                      job.status === 'done'
                        ? 'ok'
                        : job.status === 'failed'
                          ? 'danger'
                          : 'neutral'
                    }
                  >
                    {job.status}
                  </Badge>
                  <span className="ml-auto text-muted">{formatThaiDate(job.updated_at, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
