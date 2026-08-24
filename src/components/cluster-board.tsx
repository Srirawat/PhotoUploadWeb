'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Input, Notice, Spinner, cn } from '@/components/ui';
import { FaceThumb } from '@/components/face-thumb';
import type { ClusterSummary } from '@/lib/db/types';

type Tab = 'unnamed' | 'named';

/** §10.5 — grid ของกลุ่ม เรียงตามจำนวนสมาชิก + ตั้งชื่อ inline + merge หลายกลุ่ม */
export function ClusterBoard({
  clusters,
  totalFaces,
  unassignedCount,
}: {
  clusters: ClusterSummary[];
  totalFaces: number;
  unassignedCount: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('unnamed');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(
    () => clusters.filter((c) => (tab === 'named' ? c.person_id : !c.person_id)),
    [clusters, tab],
  );

  async function rename(clusterId: string, name: string) {
    setError(null);
    const res = await fetch(`/api/clusters/${clusterId}/name`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? 'ตั้งชื่อไม่สำเร็จ');
      return;
    }
    router.refresh();
  }

  async function merge() {
    if (picked.size < 2) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/clusters/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clusterIds: [...picked] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'รวมกลุ่มไม่สำเร็จ');
      setMessage(`รวม ${data.merged + 1} กลุ่มเป็นกลุ่มเดียว รวม ${data.faces} ใบหน้า`);
      setPicked(new Set());
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  async function rebuild() {
    if (
      !confirm(
        'จัดกลุ่มใหม่ทั้งหมด?\n\nกลุ่มที่คุณตั้งชื่อไว้แล้วจะไม่ถูกแตะ ส่วนกลุ่มที่ยังไม่มีชื่อจะถูกจัดใหม่ตามข้อมูลล่าสุด',
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/clusters/rebuild', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'จัดกลุ่มใหม่ไม่สำเร็จ');
      setMessage(
        `จัดกลุ่มใหม่จาก ${data.faces} ใบหน้า: ${data.clustersBefore} → ${data.clustersAfter} กลุ่ม ` +
          `(ยังไม่จัดกลุ่ม ${data.unclustered} ใบ, ใช้เวลา ${(data.ms / 1000).toFixed(1)} วิ)`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-border p-0.5">
          {(['unnamed', 'named'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setPicked(new Set());
              }}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm transition-colors',
                tab === t ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg',
              )}
            >
              {t === 'unnamed' ? 'ยังไม่มีชื่อ' : 'ตั้งชื่อแล้ว'} (
              {clusters.filter((c) => (t === 'named' ? c.person_id : !c.person_id)).length})
            </button>
          ))}
        </div>

        <Link href="/admin/faces/unassigned">
          <Button variant="secondary" size="sm">
            ถังยังไม่จัดกลุ่ม ({unassignedCount})
          </Button>
        </Link>

        <span className="text-xs text-muted">ใบหน้าทั้งหมด {totalFaces} ใบ</span>

        <div className="ml-auto flex gap-2">
          {picked.size >= 2 && (
            <Button size="sm" disabled={busy} onClick={merge}>
              รวม {picked.size} กลุ่มเป็นคนเดียวกัน
            </Button>
          )}
          <Button variant="secondary" size="sm" disabled={busy} onClick={rebuild}>
            {busy ? <Spinner /> : 'จัดกลุ่มใหม่ทั้งหมด'}
          </Button>
        </div>
      </div>

      {message && <Notice tone="info">{message}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-14 text-center text-sm text-muted">
          {tab === 'unnamed'
            ? 'ไม่มีกลุ่มที่รอตั้งชื่อ — อัปโหลดรูปเพิ่มหรือกดจัดกลุ่มใหม่'
            : 'ยังไม่มีกลุ่มไหนถูกตั้งชื่อ'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((cluster) => (
            <li key={cluster.id}>
              <ClusterCard
                cluster={cluster}
                picked={picked.has(cluster.id)}
                onPick={() =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    next.has(cluster.id) ? next.delete(cluster.id) : next.add(cluster.id);
                    return next;
                  })
                }
                onRename={(name) => rename(cluster.id, name)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClusterCard({
  cluster,
  picked,
  onPick,
  onRename,
}: {
  cluster: ClusterSummary;
  picked: boolean;
  onPick: () => void;
  onRename: (name: string) => void;
}) {
  const [name, setName] = useState(cluster.person_name ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (name === (cluster.person_name ?? '')) return;
    setSaving(true);
    await onRename(name);
    setSaving(false);
  }

  return (
    <Card className={cn('flex flex-col gap-2 p-3', picked && 'ring-2 ring-accent')}>
      <button type="button" onClick={onPick} className="relative mx-auto">
        <FaceThumb
          photoId={cluster.cover_photo_id}
          bbox={cluster.cover_bbox}
          size={124}
          className="rounded-lg"
        />
        {picked && (
          <span className="absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-accent text-xs font-bold text-accent-fg">
            ✓
          </span>
        )}
      </button>

      <div className="flex items-center justify-center gap-1">
        <Badge tone="neutral">{cluster.face_count} รูป</Badge>
        {cluster.is_locked && <Badge tone="ok">ยืนยันแล้ว</Badge>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input
          value={name}
          placeholder="ใส่ชื่อ…"
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          disabled={saving}
          className="h-8 text-center text-sm"
        />
      </form>

      <Link
        href={`/admin/faces/${cluster.id}`}
        className="text-center text-xs text-muted underline hover:text-fg"
      >
        ดูใบหน้าทั้งหมดในกลุ่ม
      </Link>
    </Card>
  );
}
