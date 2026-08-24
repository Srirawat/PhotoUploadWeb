import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { resolveAlbumAccess } from '@/lib/access';
import { AlbumView } from '@/components/album-view';
import { EmptyState } from '@/components/ui';

export const dynamic = 'force-dynamic';

const MESSAGES: Record<string, { title: string; hint: string }> = {
  not_found: { title: 'ไม่พบลิงก์นี้', hint: 'ลิงก์อาจพิมพ์ผิด หรือถูกลบไปแล้ว' },
  revoked: {
    title: 'ลิงก์นี้ถูกยกเลิกแล้ว',
    hint: 'เจ้าของอัลบั้มเพิกถอนลิงก์นี้ ลองขอลิงก์ใหม่',
  },
  expired: { title: 'ลิงก์หมดอายุแล้ว', hint: 'ขอลิงก์ใหม่จากเจ้าของอัลบั้มได้เลย' },
  forbidden: { title: 'เข้าถึงไม่ได้', hint: 'ลิงก์นี้ไม่ตรงกับอัลบั้มที่ขอ' },
};

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const viewer = await getSessionUser();
  const access = await resolveAlbumAccess({ shareToken: token, viewer });

  if (typeof access === 'string') {
    const m = MESSAGES[access] ?? MESSAGES.not_found;
    return <EmptyState title={m.title} hint={m.hint} />;
  }

  // นับยอดเข้าชมของลิงก์
  if (access.shareLink) await db().bumpShareView(access.shareLink.id);

  return <AlbumView access={access} />;
}
