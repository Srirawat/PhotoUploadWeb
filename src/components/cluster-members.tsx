'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Notice, Select } from '@/components/ui';
import { FaceThumb } from '@/components/face-thumb';

interface Member {
  id: string;
  photoId: string;
  filename: string;
  bbox: { x: number; y: number; w: number; h: number };
  distance: number | null;
  score: number | null;
  assignedBy: 'auto' | 'manual';
}

/** US-19 — ดึงใบหน้าที่ระบบจัดผิดออกจากกลุ่ม หรือย้ายเข้ากลุ่มอื่นด้วยมือ */
export function ClusterMembers({
  members,
  currentClusterId,
  targets,
}: {
  members: Member[];
  currentClusterId: string | null;
  targets: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function assign(faceId: string, clusterId: string | null) {
    setBusy(faceId);
    setError(null);
    try {
      const res = await fetch(`/api/face/${faceId}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clusterId }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'ย้ายไม่สำเร็จ');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  }

  if (members.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-6 py-14 text-center text-sm text-muted">
        ไม่มีใบหน้าในกลุ่มนี้
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="danger">{error}</Notice>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
        {members.map((m) => (
          <li key={m.id}>
            <Card className="flex flex-col gap-2 p-2">
              <Link href={`/p/${m.photoId}`} className="mx-auto">
                <FaceThumb photoId={m.photoId} bbox={m.bbox} size={116} />
              </Link>

              <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
                {m.distance !== null && (
                  <Badge tone={m.distance > 0.38 ? 'warn' : 'neutral'}>
                    ระยะ {m.distance.toFixed(3)}
                  </Badge>
                )}
                {m.assignedBy === 'manual' && <Badge tone="accent">แก้ด้วยมือ</Badge>}
              </div>

              {currentClusterId ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy === m.id}
                  onClick={() => assign(m.id, null)}
                >
                  ไม่ใช่คนนี้
                </Button>
              ) : (
                <Select
                  className="h-8 text-xs"
                  defaultValue=""
                  disabled={busy === m.id || targets.length === 0}
                  onChange={(e) => e.target.value && assign(m.id, e.target.value)}
                >
                  <option value="">ย้ายไปกลุ่ม…</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
