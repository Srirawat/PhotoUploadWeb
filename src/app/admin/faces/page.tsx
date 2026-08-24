import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { CLUSTER_THRESHOLD } from '@/lib/constants';
import { Notice } from '@/components/ui';
import { ClusterBoard } from '@/components/cluster-board';

export const dynamic = 'force-dynamic';

/** §10.5 — หน้ารีวิวกลุ่มใบหน้า */
export default async function FacesPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const [clusters, counts, unassigned] = await Promise.all([
    db().listClusters({ ownerId: user.id }),
    db().countFaces(user.id),
    db().listFacesByCluster(null, user.id),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">กลุ่มใบหน้า</h1>
        <p className="text-sm text-muted">
          ระบบจัดกลุ่มให้อัตโนมัติที่ระยะ {CLUSTER_THRESHOLD} — ตั้งชื่อทีเดียวแทนการ tag ทีละรูป
        </p>
      </header>

      <Notice tone="info" title="สิ่งที่จะเจอแน่ ๆ และวิธีรับมือ">
        <strong>คนเดียวถูกแยกเป็นหลายกลุ่ม</strong> เป็นเรื่องปกติ (มุมหน้า แสง แว่น หน้ากาก)
        — เลือกหลายกลุ่มแล้วกด &ldquo;รวมเป็นคนเดียวกัน&rdquo; ได้เลย ส่วนการรวมคนสองคนเป็นกลุ่มเดียว
        แก้ยากกว่า ระบบจึงตั้ง threshold ไว้เข้มโดยตั้งใจ
      </Notice>

      <ClusterBoard
        clusters={clusters}
        totalFaces={counts.total}
        unassignedCount={unassigned.length}
      />
    </div>
  );
}
