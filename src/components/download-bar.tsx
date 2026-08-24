'use client';

import { useMemo, useRef, useState } from 'react';
import { Button, Notice, ProgressBar, Spinner } from '@/components/ui';
import { DOWNLOAD_POLICY } from '@/lib/constants';
import { formatBytes } from '@/lib/format';
import { detectZipCapability, zipAndSave, type ZipFile, type ZipProgress, type ZipResult } from '@/lib/zip';
import type { Photo } from '@/lib/db/types';

/**
 * แถบล่างของโหมดเลือกรูป + ตัวจัดการดาวน์โหลด ZIP (§10.4)
 * ตัวเลขขนาดรวมมาจาก photos.size_bytes ที่มีอยู่แล้ว จึงแสดงได้ทันทีก่อนกดโหลด (US-15)
 */
export function DownloadBar({
  selected,
  albumTitle,
  albumId,
  shareToken,
  onClear,
  onSelectAll,
  totalInView,
}: {
  selected: Photo[];
  albumTitle: string;
  albumId?: string | null;
  shareToken?: string | null;
  onClear: () => void;
  onSelectAll?: () => void;
  totalInView: number;
}) {
  const capability = useMemo(() => detectZipCapability(), []);
  const [progress, setProgress] = useState<ZipProgress | null>(null);
  const [result, setResult] = useState<ZipResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const bytes = selected.reduce((s, p) => s + (p.size_bytes ?? 0), 0);
  const overPhotoCap = selected.length > capability.maxPhotos;
  const overByteCap = bytes > capability.maxBytes;
  const needsWifiWarning = bytes > DOWNLOAD_POLICY.warnBytes;
  const blocked = overPhotoCap || overByteCap;

  async function start() {
    setError(null);
    setResult(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: selected.length, bytesDone: 0, currentName: '' });

    try {
      const res = await fetch('/api/download/manifest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoIds: selected.map((p) => p.id),
          albumId,
          shareToken,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        files?: ZipFile[];
        bytesTotal?: number;
        shareLinkId?: string | null;
        albumId?: string;
      };
      if (!res.ok || !data.files) throw new Error(data.error ?? 'ขอรายการไฟล์ไม่สำเร็จ');

      const zipResult = await zipAndSave({
        files: data.files,
        filename: `${sanitize(albumTitle)}-${new Date().toISOString().slice(0, 10)}.zip`,
        capability,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setResult(zipResult);

      if (!zipResult.cancelled) {
        await fetch('/api/download/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            albumId: data.albumId,
            shareLinkId: data.shareLinkId,
            photoCount: zipResult.written,
            bytesTotal: zipResult.bytes,
          }),
        });
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'ดาวน์โหลดไม่สำเร็จ');
      }
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">
            <strong>เลือกแล้ว {selected.length} รูป</strong>
            <span className="text-muted"> · ประมาณ {formatBytes(bytes)}</span>
          </p>

          {onSelectAll && totalInView > selected.length && (
            <Button variant="ghost" size="sm" onClick={onSelectAll}>
              เลือกทั้งหมดในหน้านี้ ({totalInView})
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClear}>
            ล้างการเลือก
          </Button>

          <div className="ml-auto flex items-center gap-2">
            {progress ? (
              <>
                <span className="text-sm text-muted">
                  กำลังดาวน์โหลด {progress.done}/{progress.total}
                </span>
                <Spinner />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => abortRef.current?.abort()}
                >
                  ยกเลิก
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={blocked || selected.length === 0} onClick={start}>
                ดาวน์โหลด ZIP
              </Button>
            )}
          </div>
        </div>

        {progress && <ProgressBar value={progress.done} max={progress.total} />}

        {blocked && (
          <Notice tone="warn" title="เลือกเกินเพดานของเบราว์เซอร์นี้">
            เลือกได้สูงสุด <strong>{capability.maxPhotos} รูป</strong>
            {Number.isFinite(capability.maxBytes) && <> หรือ <strong>{formatBytes(capability.maxBytes)}</strong></>}{' '}
            — {capability.reason}
          </Notice>
        )}

        {!blocked && needsWifiWarning && !progress && (
          <Notice tone="warn" title={`ขนาดรวม ${formatBytes(bytes)}`}>
            ควรเช็คว่าอยู่บน WiFi ก่อนกดดาวน์โหลด ถ้าใช้เน็ตมือถืออาจกินแพ็กเกจเยอะ
          </Notice>
        )}

        {error && <Notice tone="danger" title="ดาวน์โหลดไม่สำเร็จ">{error}</Notice>}

        {result && !result.cancelled && (
          <Notice tone={result.failed.length ? 'warn' : 'info'} title="ดาวน์โหลดเสร็จแล้ว">
            บันทึกไป {result.written} รูป ({formatBytes(result.bytes)})
            {result.failed.length > 0 && (
              <>
                {' '}— ข้ามไป {result.failed.length} รูปที่โหลดไม่สำเร็จ:{' '}
                {result.failed.slice(0, 5).map((f) => f.name).join(', ')}
                {result.failed.length > 5 && ' …'}
              </>
            )}
          </Notice>
        )}

        {result?.cancelled && <Notice tone="warn">ยกเลิกการดาวน์โหลดแล้ว</Notice>}
      </div>
    </div>
  );
}

function sanitize(s: string): string {
  return s.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) || 'photos';
}
