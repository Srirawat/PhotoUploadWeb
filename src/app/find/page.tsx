import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { FaceSearch } from '@/components/face-search';
import { EmptyState } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function FindPage({
  searchParams,
}: {
  searchParams: Promise<{ albumId?: string; token?: string }>;
}) {
  const { albumId, token } = await searchParams;
  const viewer = await getSessionUser();

  let scopeTitle = 'ทุกอัลบั้มที่คุณเข้าถึงได้';
  if (albumId || token) {
    const access = await resolveAlbumAccess({
      albumId: albumId ?? null,
      shareToken: token ?? null,
      viewer,
    });
    if (typeof access === 'string') {
      return (
        <EmptyState
          title="เข้าถึงอัลบั้มนี้ไม่ได้"
          hint="ลิงก์อาจหมดอายุหรือถูกเพิกถอน ลองขอลิงก์ใหม่จากเจ้าของอัลบั้ม"
        />
      );
    }
    scopeTitle = access.album.title;
  } else if (!viewer) {
    const albums = await db().listAlbums({ viewerId: null });
    if (albums.length === 0) {
      return (
        <EmptyState
          title="ยังไม่มีอัลบั้มสาธารณะให้ค้นหา"
          hint="ถ้าคุณได้รับลิงก์แชร์มา ให้เปิดลิงก์นั้นแล้วกดปุ่ม “หารูปของฉัน” จากในอัลบั้ม"
        />
      );
    }
  }

  return (
    <FaceSearch
      albumId={albumId ?? null}
      shareToken={token ?? null}
      scopeTitle={scopeTitle}
    />
  );
}
