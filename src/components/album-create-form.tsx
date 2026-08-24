'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Input, Notice, Select } from '@/components/ui';

/** ฟอร์มสร้างอัลบั้มสำหรับ Owner */
export function AlbumCreateForm({ hasDrive }: { hasDrive: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    visibility: 'private' as 'private' | 'public',
    drive_folder_id: '',
    clustering_enabled: false,
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'สร้างอัลบั้มไม่สำเร็จ');
      setForm({ ...form, title: '', description: '', drive_folder_id: '' });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          + สร้างอัลบั้มใหม่
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            ชื่ออัลบั้ม
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="เช่น ทริปเชียงใหม่ 2569"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            การมองเห็น
            <Select
              value={form.visibility}
              onChange={(e) =>
                setForm({ ...form, visibility: e.target.value as 'private' | 'public' })
              }
            >
              <option value="private">ส่วนตัว — เห็นเฉพาะเจ้าของและคนที่มีลิงก์</option>
              <option value="public">สาธารณะ — แสดงบนหน้าแรก</option>
            </Select>
          </label>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          คำอธิบาย (ไม่บังคับ)
          <Input
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          Drive folder ID สำหรับ sync (ไม่บังคับ)
          <Input
            value={form.drive_folder_id}
            onChange={(e) => setForm({ ...form, drive_folder_id: e.target.value })}
            placeholder="คัดลอกจาก URL ของโฟลเดอร์ใน Google Drive"
            disabled={!hasDrive}
          />
          {!hasDrive && (
            <span className="text-xs text-muted">
              ยังไม่ได้ตั้งค่า Google Drive — ข้ามได้ อัปโหลดผ่านเว็บใช้งานได้ตามปกติ
            </span>
          )}
        </label>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={form.clustering_enabled}
            onChange={(e) => setForm({ ...form, clustering_enabled: e.target.checked })}
          />
          <span>
            เปิดการจัดกลุ่มใบหน้าอัตโนมัติสำหรับอัลบั้มนี้
            <span className="block text-xs text-muted">
              ข้อมูลใบหน้าเป็นข้อมูลชีวมิติตาม PDPA — เปิดเฉพาะอัลบั้มที่ผู้ถูกถ่ายรับรู้และยินยอม
            </span>
          </span>
        </label>

        {error && <Notice tone="danger">{error}</Notice>}

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? 'กำลังสร้าง…' : 'สร้างอัลบั้ม'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            ยกเลิก
          </Button>
        </div>
      </form>
    </Card>
  );
}
