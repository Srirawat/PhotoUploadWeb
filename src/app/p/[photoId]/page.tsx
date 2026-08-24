import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { Badge, Card, EmptyState } from '@/components/ui';
import { PhotoMap } from '@/components/photo-map';
import { FaceBoxes, type FaceBox } from '@/components/face-boxes';
import {
  formatAperture,
  formatBytes,
  formatFocal,
  formatIso,
  formatShutter,
  formatThaiDate,
} from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function PhotoPage({
  params,
  searchParams,
}: {
  params: Promise<{ photoId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { photoId } = await params;
  const { token } = await searchParams;

  const photo = await db().getPhoto(photoId);
  if (!photo) notFound();

  const viewer = await getSessionUser();
  const access = await resolveAlbumAccess({
    albumId: photo.album_id,
    shareToken: token ?? null,
    viewer,
  });
  if (typeof access === 'string') {
    return <EmptyState title="ไม่มีสิทธิ์ดูรูปนี้" hint="ขอลิงก์แชร์จากเจ้าของอัลบั้ม" />;
  }

  const faces = await db().listFacesByPhoto(photo.id);
  const persons = access.canSeeNames ? await db().listPersons(photo.owner_id) : [];
  const clusters = access.canSeeNames
    ? await db().listClusters({ ownerId: photo.owner_id })
    : [];

  const boxes: FaceBox[] = faces.map((f) => {
    const personId =
      f.person_id ?? clusters.find((c) => c.id === f.cluster_id)?.person_id ?? null;
    return {
      id: f.id,
      x: f.bbox_x,
      y: f.bbox_y,
      w: f.bbox_w,
      h: f.bbox_h,
      name: persons.find((p) => p.id === personId)?.name ?? null,
    };
  });

  const backHref = token ? `/s/${token}` : `/a/${photo.album_id}`;
  const query = token ? `?token=${token}` : '';

  const specs: [string, string][] = [
    ['ชื่อไฟล์', photo.filename],
    ['ขนาดไฟล์', formatBytes(photo.size_bytes)],
    ['ขนาดภาพ', photo.width && photo.height ? `${photo.width} × ${photo.height} px` : '—'],
    ['วันเวลาที่ถ่าย', formatThaiDate(photo.taken_at, true)],
    ['กล้อง', [photo.camera_make, photo.camera_model].filter(Boolean).join(' ') || '—'],
    ['เลนส์', photo.lens_model ?? '—'],
    ['รูรับแสง', formatAperture(photo.aperture)],
    ['ความเร็วชัตเตอร์', formatShutter(photo.shutter_speed)],
    ['ความไวแสง', formatIso(photo.iso)],
    ['ทางยาวโฟกัส', formatFocal(photo.focal_length)],
  ];

  const hasExif = Boolean(photo.taken_at || photo.camera_model);

  return (
    <div className="flex flex-col gap-5">
      <Link href={backHref} className="text-sm text-muted hover:text-fg">
        ← กลับไปที่อัลบั้ม
      </Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-xl bg-border/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/img/${photo.id}${query}`}
            alt={photo.filename}
            className="w-full object-contain"
          />
          <FaceBoxes boxes={boxes} canSeeNames={access.canSeeNames} />
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-medium">{photo.filename}</h1>
              <Badge tone={photo.index_status === 'indexed' ? 'ok' : 'warn'}>
                {STATUS_LABEL[photo.index_status] ?? photo.index_status}
              </Badge>
            </div>

            {!hasExif && (
              <p className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
                รูปนี้ไม่มีข้อมูล EXIF — มักเกิดกับรูปที่ส่งผ่าน LINE หรือ Facebook
                ซึ่งลบ metadata ทิ้ง
              </p>
            )}

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {specs.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="truncate text-right">{value}</dd>
                </div>
              ))}
            </dl>

            {access.canDownload && (
              <a
                href={`/api/img/${photo.id}?full=1${token ? `&token=${token}` : ''}`}
                download={photo.filename}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90"
              >
                ดาวน์โหลดต้นฉบับ
              </a>
            )}
          </Card>

          {photo.gps_lat !== null && photo.gps_lng !== null && (
            <Card className="flex flex-col gap-2 p-3">
              <p className="px-1 text-sm font-medium">ตำแหน่งที่ถ่าย</p>
              <PhotoMap lat={photo.gps_lat} lng={photo.gps_lng} className="h-56 w-full rounded-xl" />
              <p className="px-1 text-xs text-muted">
                {photo.gps_lat.toFixed(5)}, {photo.gps_lng.toFixed(5)}
                {photo.gps_altitude ? ` · สูง ${Math.round(photo.gps_altitude)} ม.` : ''}
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'รอประมวลผล',
  processing: 'กำลังประมวลผล',
  awaiting_face: 'รอตรวจใบหน้า',
  indexed: 'พร้อมค้นหา',
  failed: 'ประมวลผลไม่สำเร็จ',
};
