import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { Notice } from '@/components/ui';
import { IndexRunner } from '@/components/index-runner';

export const dynamic = 'force-dynamic';

/**
 * §11.4 ทางเลือก (ก) — หน้าให้ Owner เปิดทิ้งไว้
 * เบราว์เซอร์จะทยอยดึงรูปที่ sync มาจาก Drive มาตรวจใบหน้าแล้วส่ง descriptor กลับ
 */
export default async function IndexPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.role !== 'owner') redirect('/');

  const { total } = await db().listPhotos({
    ownerId: user.id,
    status: 'awaiting_face',
    limit: 1,
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">ประมวลผลใบหน้า</h1>
        <p className="text-sm text-muted">
          รูปที่อัปผ่านเว็บถูกตรวจใบหน้าไปแล้วตอนอัป — หน้านี้มีไว้สำหรับรูปที่ซิงก์มาจาก Drive
          ซึ่งไม่มีเบราว์เซอร์อยู่ตรงนั้น
        </p>
      </header>

      <Notice tone="info" title="เปิดหน้านี้ทิ้งไว้ระหว่างทำงานอย่างอื่นได้">
        การประมวลผลใช้ CPU ของเครื่องคุณ ไม่ใช่ของเซิร์ฟเวอร์ ยิ่งเครื่องแรงยิ่งเร็ว
        ปิดแท็บได้ตลอด งานที่ทำไปแล้วถูกบันทึกทีละรูป — เปิดใหม่แล้วทำต่อจากเดิมได้
      </Notice>

      <IndexRunner initialRemaining={total} />
    </div>
  );
}
