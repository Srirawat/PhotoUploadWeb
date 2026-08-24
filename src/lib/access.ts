import 'server-only';
import { db } from '@/lib/db';
import type { Album, Profile, ShareLink } from '@/lib/db/types';

export interface AccessContext {
  album: Album;
  shareLink: ShareLink | null;
  /** ดูรูปในอัลบั้มนี้ได้ */
  canView: boolean;
  /** ดาวน์โหลดไฟล์ต้นฉบับ / ZIP ได้ */
  canDownload: boolean;
  /** แก้ไข/ลบ/ตั้งค่าอัลบั้ม */
  canManage: boolean;
  /** เห็นชื่อคนที่ tag ไว้ (§12.2) */
  canSeeNames: boolean;
}

export type ShareFailure =
  | 'not_found'
  | 'revoked'
  | 'expired'
  | 'forbidden';

/**
 * จุดเดียวที่ตัดสินสิทธิ์การเข้าถึงอัลบั้ม — ทั้งเส้นทาง login และ share token
 * §12.3: token ต้องตรวจฝั่ง server ทุกครั้ง ห้ามเช็คฝั่ง client
 */
export async function resolveAlbumAccess(opts: {
  albumId?: string | null;
  shareToken?: string | null;
  viewer?: Profile | null;
}): Promise<AccessContext | ShareFailure> {
  const { shareToken, viewer } = opts;

  if (shareToken) {
    const link = await db().getShareLinkByToken(shareToken);
    if (!link) return 'not_found';
    if (link.revoked_at) return 'revoked';
    if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) return 'expired';
    const album = await db().getAlbum(link.album_id);
    if (!album) return 'not_found';
    if (opts.albumId && opts.albumId !== album.id) return 'forbidden';
    const isOwner = viewer?.id === album.owner_id;
    return {
      album,
      shareLink: link,
      canView: true,
      canDownload: link.allow_download,
      canManage: isOwner,
      canSeeNames: album.show_names_to_guests || isOwner,
    };
  }

  if (!opts.albumId) return 'not_found';
  const album = await db().getAlbum(opts.albumId);
  if (!album) return 'not_found';

  const isOwner = viewer?.id === album.owner_id;
  const isPublic = album.visibility === 'public';
  if (!isOwner && !isPublic) return 'forbidden';

  return {
    album,
    shareLink: null,
    canView: true,
    canDownload: true,
    canManage: isOwner,
    canSeeNames: isOwner || album.show_names_to_guests,
  };
}

/** อัลบั้มทั้งหมดที่ผู้ชมคนนี้ค้นหาใบหน้าได้ (ใช้จำกัดขอบเขต face search) */
export async function searchableAlbumIds(opts: {
  albumId?: string | null;
  shareToken?: string | null;
  viewer?: Profile | null;
}): Promise<string[]> {
  const access = await resolveAlbumAccess(opts);
  if (typeof access === 'string') {
    // ไม่ระบุอัลบั้ม → ค้นได้ในทุกอัลบั้มที่ผู้ใช้เห็น
    if (!opts.albumId && !opts.shareToken) {
      const albums = await db().listAlbums({ viewerId: opts.viewer?.id ?? null });
      return albums.map((a) => a.id);
    }
    return [];
  }
  return [access.album.id];
}
