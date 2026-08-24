'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Notice, Select } from '@/components/ui';
import type { Album } from '@/lib/db/types';

/** ตั้งค่าอัลบั้มสำหรับ Owner รวมสวิตช์ที่เกี่ยวกับ PDPA (§12.2) */
export function AlbumSettings({ album }: { album: Album }) {
  const router = useRouter();
  const [state, setState] = useState(album);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function patch(next: Partial<Album>) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/albums/${album.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'บันทึกไม่สำเร็จ');
      setState(data.album);
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  async function forgetFaces() {
    if (
      !confirm(
        'ลบข้อมูลใบหน้าทั้งหมดของอัลบั้มนี้?\nรูปภาพยังอยู่ครบ แต่จะค้นหาด้วยใบหน้าในอัลบั้มนี้ไม่ได้อีก',
      )
    )
      return;
    setBusy(true);
    const res = await fetch(`/api/albums/${album.id}/faces`, { method: 'DELETE' });
    const data = await res.json();
    setBusy(false);
    setMessage(res.ok ? `ลบข้อมูลใบหน้าไป ${data.deleted} รายการแล้ว` : data.error);
    setState((s) => ({ ...s, clustering_enabled: false }));
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-medium">ตั้งค่าอัลบั้ม</h2>

      <label className="flex flex-col gap-1 text-xs text-muted">
        การมองเห็น
        <Select
          value={state.visibility}
          disabled={busy}
          onChange={(e) => patch({ visibility: e.target.value as Album['visibility'] })}
        >
          <option value="private">ส่วนตัว</option>
          <option value="public">สาธารณะ</option>
        </Select>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={state.clustering_enabled}
          disabled={busy}
          onChange={(e) => patch({ clustering_enabled: e.target.checked })}
        />
        <span>
          จัดกลุ่มใบหน้าอัตโนมัติ
          <span className="block text-xs text-muted">
            เปิดเป็นรายอัลบั้มตามข้อกำหนด PDPA — หน้าอัลบั้มจะแสดงข้อความแจ้งผู้เข้าชมโดยอัตโนมัติ
          </span>
        </span>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={state.show_names_to_guests}
          disabled={busy}
          onChange={(e) => patch({ show_names_to_guests: e.target.checked })}
        />
        <span>
          ให้ผู้เข้าชมผ่านลิงก์เห็นชื่อคนที่ tag ไว้
          <span className="block text-xs text-muted">
            ปิดไว้เป็นค่าเริ่มต้น เพราะชื่อบุคคลเป็นข้อมูลส่วนบุคคล
          </span>
        </span>
      </label>

      <div>
        <Button variant="danger" size="sm" disabled={busy} onClick={forgetFaces}>
          ลบข้อมูลใบหน้าทั้งอัลบั้ม
        </Button>
      </div>

      {message && <Notice tone="info">{message}</Notice>}
    </Card>
  );
}
