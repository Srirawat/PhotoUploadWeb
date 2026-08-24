'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Notice, Spinner } from '@/components/ui';

/**
 * ปุ่มสั่ง sync และปุ่มเดินคิวงาน
 *
 * บน Vercel งานเหล่านี้ถูกเรียกโดย Cron ตาม vercel.json อยู่แล้ว
 * ปุ่มนี้มีไว้ให้สั่งเองระหว่างพัฒนา หรือเมื่ออยากได้ผลทันทีโดยไม่รอ cron
 */
export function SyncPanel({
  albums,
}: {
  albums: { id: string; title: string; folder: string | null }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call(label: string, url: string, payload?: unknown) {
    setBusy(label);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'ทำรายการไม่สำเร็จ');
      setMessage(describe(label, data));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  }

  const withFolder = albums.filter((a) => a.folder);

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-medium">อัลบั้มที่ผูกกับโฟลเดอร์ Drive</h2>

      {withFolder.length === 0 ? (
        <p className="text-sm text-muted">
          ยังไม่มีอัลบั้มไหนผูกโฟลเดอร์ Drive — ใส่ Drive folder ID ตอนสร้างอัลบั้มได้
        </p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {withFolder.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
            >
              <span className="font-medium">{a.title}</span>
              <code className="truncate text-xs text-muted">{a.folder}</code>
              <Button
                className="ml-auto"
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => call(`sync:${a.id}`, '/api/sync/trigger', { albumId: a.id })}
              >
                {busy === `sync:${a.id}` ? <Spinner /> : 'Sync อัลบั้มนี้'}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy !== null || withFolder.length === 0}
          onClick={() => call('sync-all', '/api/sync/trigger')}
        >
          {busy === 'sync-all' ? <Spinner /> : 'Sync ทุกอัลบั้ม'}
        </Button>
        <Button
          variant="secondary"
          disabled={busy !== null}
          onClick={() => call('jobs', '/api/jobs/process')}
        >
          {busy === 'jobs' ? <Spinner /> : 'เดินคิวงานตอนนี้'}
        </Button>
        <Badge tone="neutral">Cron ยิงให้อัตโนมัติตาม vercel.json</Badge>
      </div>

      {message && <Notice tone="info">{message}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
    </Card>
  );
}

function describe(label: string, data: Record<string, unknown>): string {
  if (label === 'jobs') {
    const results = (data.results ?? []) as { ok: boolean }[];
    const ok = results.filter((r) => r.ok).length;
    return `ประมวลผล ${results.length} งาน — สำเร็จ ${ok} ล้มเหลว ${results.length - ok}`;
  }
  return `เพิ่มเข้าคิว ${data.queued ?? 0} ไฟล์ · ข้ามไฟล์ที่มีอยู่แล้ว ${data.skipped ?? 0} ไฟล์`;
}
