import { IS_DEMO } from '@/lib/env';
import { Card, Notice } from '@/components/ui';
import { LoginForm } from '@/components/login-form';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-10">
      <h1 className="text-2xl font-semibold">เข้าสู่ระบบ</h1>
      <Card>
        <LoginForm demoMode={IS_DEMO} />
      </Card>
      {IS_DEMO && (
        <Notice tone="warn" title="โหมดทดลอง">
          ยังไม่ได้ตั้งค่า Supabase Auth จึงยังไม่มีการล็อกอินด้วย Google จริง
          ปุ่มด้านบนสร้างบัญชีจำลองไว้ในเครื่องเพื่อให้ลองใช้ฟีเจอร์ของ Owner ได้
        </Notice>
      )}
      <p className="text-xs text-muted">
        ผู้ที่ได้รับลิงก์แชร์ไม่ต้องล็อกอิน — เปิดลิงก์แล้วดูรูปและใช้ &ldquo;หารูปของฉัน&rdquo; ได้ทันที
      </p>
    </div>
  );
}
