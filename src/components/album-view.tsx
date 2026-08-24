import { db } from '@/lib/db';
import { PAGE_SIZE } from '@/lib/constants';
import { Badge, Notice } from '@/components/ui';
import { PhotoGrid } from '@/components/photo-grid';
import { ShareManager } from '@/components/share-manager';
import { AlbumSettings } from '@/components/album-settings';
import type { AccessContext } from '@/lib/access';

/** เนื้อหาอัลบั้มที่ใช้ร่วมกันทั้งหน้า /a/[albumId] และ /s/[token] */
export async function AlbumView({ access }: { access: AccessContext }) {
  const { album } = access;

  const [{ items, total }, facets, links] = await Promise.all([
    db().listPhotos({ albumId: album.id, limit: PAGE_SIZE, order: 'taken_desc' }),
    db().photoFacets(album.id),
    access.canManage ? db().listShareLinks(album.id) : Promise.resolve([]),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{album.title}</h1>
          <Badge tone={album.visibility === 'public' ? 'ok' : 'neutral'}>
            {album.visibility === 'public' ? 'สาธารณะ' : 'ส่วนตัว'}
          </Badge>
          {access.shareLink && <Badge tone="accent">เปิดผ่านลิงก์แชร์</Badge>}
        </div>
        {album.description && <p className="text-sm text-muted">{album.description}</p>}
      </header>

      {/* §12.2 — อัลบั้มที่เปิด clustering ต้องมีข้อความแจ้งผู้เข้าชม */}
      {album.clustering_enabled && (
        <Notice tone="info" title="อัลบั้มนี้เปิดการจัดกลุ่มใบหน้าอัตโนมัติ">
          ระบบจะวิเคราะห์ใบหน้าในรูปเพื่อจัดกลุ่มคนเดียวกันเข้าด้วยกัน
          หากคุณอยู่ในรูปและต้องการให้ลบข้อมูลใบหน้าของคุณออก
          กรุณาแจ้งเจ้าของอัลบั้มได้ตลอดเวลา
        </Notice>
      )}

      {access.canManage && (
        <div className="grid gap-4 lg:grid-cols-2">
          <AlbumSettings album={album} />
          <ShareManager albumId={album.id} initialLinks={links} />
        </div>
      )}

      <PhotoGrid
        initialPhotos={items}
        total={total}
        albumId={album.id}
        albumTitle={album.title}
        shareToken={access.shareLink?.token ?? null}
        canDownload={access.canDownload}
        facets={facets}
      />
    </div>
  );
}
