import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { DOWNLOAD_POLICY } from '@/lib/constants';
import { Badge, Card, Notice, ProgressBar } from '@/components/ui';
import { formatBytes, formatThaiDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** §11.5 — Dashboard ให้ Owner เห็นยอดใช้ bandwidth สะสมของเดือน */
export default async function BandwidthPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const albums = (await db().listAlbums({ viewerId: user.id })).filter(
    (a) => a.owner_id === user.id,
  );
  const monthly = await db().monthlyBandwidth(user.id);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const usedThisMonth = monthly.find((m) => m.month === thisMonth)?.bytes ?? 0;

  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const linkUsage = await Promise.all(
    albums.map(async (album) => {
      const links = await db().listShareLinks(album.id);
      const rows = await Promise.all(
        links
          .filter((l) => !l.revoked_at)
          .map(async (link) => ({
            link,
            albumTitle: album.title,
            used: (await db().downloadUsage({ shareLinkId: link.id, sinceISO: dayAgo })).bytes,
            quota: link.daily_bytes_quota ?? DOWNLOAD_POLICY.defaultDailyBytesPerLink,
          })),
      );
      return rows;
    }),
  ).then((r) => r.flat());

  const feedback = await db().listSearchFeedback(20);

  // Vercel Hobby ให้ 100 GB/เดือน, Pro ให้ 1 TB (§11.5)
  const HOBBY_LIMIT = 100 * 1024 ** 3;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">แบนด์วิดท์และการดาวน์โหลด</h1>
        <p className="text-sm text-muted">
          ค่า bandwidth คือความเสี่ยงที่ใหญ่ที่สุดของฟีเจอร์ ZIP — หน้านี้ให้ดูตัวเลขก่อนบิลจะมา
        </p>
      </header>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-medium">เดือนนี้ ({thisMonth})</h2>
          <span className="text-2xl font-semibold">{formatBytes(usedThisMonth)}</span>
          <span className="text-sm text-muted">
            จากเพดาน Vercel Hobby {formatBytes(HOBBY_LIMIT)}
          </span>
        </div>
        <ProgressBar value={usedThisMonth} max={HOBBY_LIMIT} />
        {usedThisMonth > HOBBY_LIMIT * 0.7 && (
          <Notice tone="warn" title="ใกล้ชนเพดานของ Hobby plan แล้ว">
            ทางเลือก: อัปเป็น Vercel Pro (1 TB) หรือย้ายไฟล์ต้นฉบับไป Cloudflare R2
            ซึ่งไม่คิดค่า egress — เป็นการเปลี่ยนสถาปัตยกรรมพอสมควร ควรตัดสินใจแต่เนิ่น ๆ
          </Notice>
        )}

        {monthly.length > 1 && (
          <ul className="flex flex-col gap-1 text-sm">
            {monthly.slice(0, 6).map((m) => (
              <li key={m.month} className="flex items-center gap-3">
                <span className="w-20 text-muted">{m.month}</span>
                <div className="flex-1">
                  <ProgressBar value={m.bytes} max={Math.max(...monthly.map((x) => x.bytes))} />
                </div>
                <span className="w-24 text-right">{formatBytes(m.bytes)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-medium">โควตารายลิงก์ (24 ชั่วโมงล่าสุด)</h2>
        {linkUsage.length === 0 ? (
          <p className="text-sm text-muted">ยังไม่มีลิงก์แชร์ที่ใช้งานอยู่</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {linkUsage.map(({ link, albumTitle, used, quota }) => (
              <li key={link.id} className="flex flex-col gap-1 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{albumTitle}</span>
                  <code className="text-xs text-muted">/s/{link.token}</code>
                  <Badge tone={used > quota * 0.8 ? 'warn' : 'neutral'}>
                    {formatBytes(used)} / {formatBytes(quota)}
                  </Badge>
                  <span className="ml-auto text-xs text-muted">
                    เปิดแล้ว {link.view_count} ครั้ง
                  </span>
                </div>
                <ProgressBar value={used} max={quota} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">
          นโยบายปัจจุบัน: สูงสุด {DOWNLOAD_POLICY.maxPhotosPerRequest} รูปต่อครั้ง ·{' '}
          {DOWNLOAD_POLICY.maxDownloadsPerHourPerIp} ครั้ง/ชั่วโมงต่อผู้ใช้ · ค่าเริ่มต้น{' '}
          {formatBytes(DOWNLOAD_POLICY.defaultDailyBytesPerLink)}/วัน/ลิงก์
        </p>
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-medium">รายงาน &ldquo;ไม่ใช่ฉัน&rdquo; จากหน้าค้นหาใบหน้า</h2>
        <p className="text-xs text-muted">
          ใช้ประเมินว่าควรลด threshold ลงหรือไม่ — ถ้ามีรายงานในกลุ่ม &ldquo;ตรงกัน&rdquo;
          ที่ระยะต่ำ ๆ เยอะ แปลว่าค่าปัจจุบันหลวมเกินไปสำหรับคลังรูปชุดนี้
        </p>
        {feedback.length === 0 ? (
          <p className="text-sm text-muted">ยังไม่มีรายงาน</p>
        ) : (
          <ul className="flex flex-col gap-1 text-xs">
            {feedback.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded border border-border px-2 py-1">
                <Badge tone={f.bucket === 'match' ? 'danger' : 'warn'}>{f.bucket}</Badge>
                <span>ระยะ {f.distance.toFixed(3)}</span>
                <span className="ml-auto text-muted">{formatThaiDate(f.created_at, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
