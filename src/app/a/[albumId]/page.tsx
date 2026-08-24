import { notFound } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { AlbumView } from '@/components/album-view';
import { EmptyState } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function AlbumPage({
  params,
}: {
  params: Promise<{ albumId: string }>;
}) {
  const { albumId } = await params;
  const viewer = await getSessionUser();
  const access = await resolveAlbumAccess({ albumId, viewer });

  if (access === 'not_found') notFound();
  if (typeof access === 'string') {
    return (
      <EmptyState
        title="อัลบั้มนี้เป็นแบบส่วนตัว"
        hint="ขอลิงก์แชร์จากเจ้าของอัลบั้ม หรือเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์"
      />
    );
  }

  return <AlbumView access={access} />;
}
