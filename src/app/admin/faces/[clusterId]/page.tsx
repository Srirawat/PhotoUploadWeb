import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { Notice } from '@/components/ui';
import { ClusterMembers } from '@/components/cluster-members';

export const dynamic = 'force-dynamic';

/**
 * §10.5 — ดูสมาชิกในกลุ่ม เรียงตาม cluster_distance มากไปน้อย
 * ใบที่ระบบมั่นใจน้อยสุดอยู่บนสุด เพราะคนผิดมักโผล่ตรงนั้น ตรวจง่าย
 *
 * clusterId พิเศษ "unassigned" = ถังใบหน้าที่ยังไม่ได้จัดกลุ่ม
 */
export default async function ClusterPage({
  params,
}: {
  params: Promise<{ clusterId: string }>;
}) {
  const { clusterId } = await params;
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const isUnassigned = clusterId === 'unassigned';
  const cluster = isUnassigned ? null : await db().getCluster(clusterId);
  if (!isUnassigned && (!cluster || cluster.owner_id !== user.id)) notFound();

  const [members, allClusters] = await Promise.all([
    db().listFacesByCluster(isUnassigned ? null : clusterId, user.id),
    db().listClusters({ ownerId: user.id }),
  ]);

  const summary = allClusters.find((c) => c.id === clusterId);
  const title = isUnassigned
    ? 'ยังไม่จัดกลุ่ม'
    : (summary?.person_name ?? 'กลุ่มที่ยังไม่มีชื่อ');

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/faces" className="text-sm text-muted hover:text-fg">
          ← กลุ่มทั้งหมด
        </Link>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <span className="text-sm text-muted">{members.length} ใบหน้า</span>
      </div>

      {isUnassigned ? (
        <Notice tone="info" title="ใบหน้าที่ระบบยังไม่มั่นใจพอจะจัดกลุ่ม">
          ส่วนใหญ่เป็นหน้าเบลอ หน้าคนแบ็คกราวด์ หรือหน้าที่เล็กเกินไป
          ถ้าเห็นหน้าที่รู้จัก ให้เลือกกลุ่มปลายทางจากเมนูใต้รูปเพื่อย้ายเข้ากลุ่มด้วยมือ
        </Notice>
      ) : (
        <Notice tone="info" title="เรียงจากใบที่ระบบมั่นใจน้อยที่สุดก่อน">
          ตัวเลขใต้รูปคือระยะจากจุดกึ่งกลางของกลุ่ม ยิ่งมากยิ่งน่าสงสัย
          เจอคนผิดให้กด &ldquo;ไม่ใช่คนนี้&rdquo; เพื่อดึงออกไปยังถังยังไม่จัดกลุ่ม
        </Notice>
      )}

      <ClusterMembers
        members={members.map((m) => ({
          id: m.id,
          photoId: m.photo_id,
          filename: m.photo.filename,
          bbox: { x: m.bbox_x, y: m.bbox_y, w: m.bbox_w, h: m.bbox_h },
          distance: m.cluster_distance,
          score: m.detect_score,
          assignedBy: m.assigned_by,
        }))}
        currentClusterId={isUnassigned ? null : clusterId}
        targets={allClusters
          .filter((c) => c.id !== clusterId)
          .map((c) => ({
            id: c.id,
            label: `${c.person_name ?? 'ไม่มีชื่อ'} · ${c.face_count} รูป`,
          }))}
      />
    </div>
  );
}
