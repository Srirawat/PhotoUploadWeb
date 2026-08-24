'use client';

import { useState } from 'react';
import { Badge, Button, Card, Input, Notice, Select } from '@/components/ui';
import { formatBytes, formatThaiDate } from '@/lib/format';
import { DOWNLOAD_POLICY } from '@/lib/constants';
import type { ShareLink } from '@/lib/db/types';

/** US-11 / US-12 — สร้างลิงก์แชร์พร้อมวันหมดอายุ และเพิกถอนได้ทันที */
export function ShareManager({
  albumId,
  initialLinks,
}: {
  albumId: string;
  initialLinks: ShareLink[];
}) {
  const [links, setLinks] = useState(initialLinks);
  const [expiresInDays, setExpiresInDays] = useState('7');
  const [dailyGb, setDailyGb] = useState('5');
  const [allowDownload, setAllowDownload] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/albums/${albumId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expiresInDays: expiresInDays === '0' ? null : Number(expiresInDays),
          dailyGb: Number(dailyGb) || null,
          allowDownload,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'สร้างลิงก์ไม่สำเร็จ');
      setLinks((prev) => [data.link, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(linkId: string) {
    if (!confirm('เพิกถอนลิงก์นี้? คนที่ถือลิงก์อยู่จะเปิดไม่ได้ทันที')) return;
    const res = await fetch(`/api/albums/${albumId}/share`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkId }),
    });
    if (res.ok) {
      setLinks((prev) =>
        prev.map((l) =>
          l.id === linkId ? { ...l, revoked_at: new Date().toISOString() } : l,
        ),
      );
    }
  }

  async function copy(token: string) {
    const url = `${window.location.origin}/s/${token}`;
    await navigator.clipboard.writeText(url);
    setCopied(token);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-medium">ลิงก์แชร์</h2>

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          หมดอายุใน
          <Select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
            <option value="1">1 วัน</option>
            <option value="7">7 วัน</option>
            <option value="30">30 วัน</option>
            <option value="0">ไม่หมดอายุ</option>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          โควตาดาวน์โหลด (GB/วัน)
          <Input
            type="number"
            min="0"
            step="1"
            value={dailyGb}
            onChange={(e) => setDailyGb(e.target.value)}
          />
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            checked={allowDownload}
            onChange={(e) => setAllowDownload(e.target.checked)}
          />
          อนุญาตให้ดาวน์โหลด
        </label>
      </div>

      <div>
        <Button size="sm" onClick={create} disabled={busy}>
          {busy ? 'กำลังสร้าง…' : 'สร้างลิงก์'}
        </Button>
      </div>

      {error && <Notice tone="danger">{error}</Notice>}

      {links.length === 0 ? (
        <p className="text-sm text-muted">ยังไม่มีลิงก์แชร์</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {links.map((link) => {
            const expired =
              link.expires_at && new Date(link.expires_at).getTime() < Date.now();
            const dead = Boolean(link.revoked_at || expired);
            return (
              <li
                key={link.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"
              >
                <code className={dead ? 'text-muted line-through' : ''}>/s/{link.token}</code>
                {link.revoked_at ? (
                  <Badge tone="danger">เพิกถอนแล้ว</Badge>
                ) : expired ? (
                  <Badge tone="warn">หมดอายุ</Badge>
                ) : (
                  <Badge tone="ok">ใช้งานได้</Badge>
                )}
                {!link.allow_download && <Badge tone="neutral">ดูอย่างเดียว</Badge>}
                <span className="text-xs text-muted">
                  เปิดแล้ว {link.view_count} ครั้ง ·{' '}
                  {link.expires_at ? `หมดอายุ ${formatThaiDate(link.expires_at)}` : 'ไม่หมดอายุ'} ·
                  โควตา{' '}
                  {formatBytes(
                    link.daily_bytes_quota ?? DOWNLOAD_POLICY.defaultDailyBytesPerLink,
                  )}
                  /วัน
                </span>
                <div className="ml-auto flex gap-1">
                  {!dead && (
                    <Button variant="ghost" size="sm" onClick={() => copy(link.token)}>
                      {copied === link.token ? 'คัดลอกแล้ว ✓' : 'คัดลอกลิงก์'}
                    </Button>
                  )}
                  {!link.revoked_at && (
                    <Button variant="ghost" size="sm" onClick={() => revoke(link.id)}>
                      เพิกถอน
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
