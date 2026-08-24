'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

/** §12.2 — "ปุ่มลบใบหน้าของฉันออกจากระบบ" สำหรับผู้ที่ถูก tag */
export function ForgetPersonButton({ personId, name }: { personId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function forget() {
    if (
      !confirm(
        `ลบข้อมูลใบหน้าทั้งหมดของ "${name}" ออกจากระบบ?\n\n` +
          'รูปภาพยังอยู่ครบทุกใบ แต่ระบบจะลืมว่าใบหน้าเหล่านี้เป็นใคร ' +
          'และจะค้นเจอรูปด้วยชื่อนี้ไม่ได้อีก',
      )
    )
      return;
    setBusy(true);
    const res = await fetch('/api/persons', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personId }),
    });
    setBusy(false);
    if (res.ok) router.push('/people');
  }

  return (
    <Button variant="danger" size="sm" disabled={busy} onClick={forget}>
      ลบข้อมูลใบหน้าของคนนี้
    </Button>
  );
}
