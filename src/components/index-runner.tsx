'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Card, Notice, ProgressBar, Spinner } from '@/components/ui';
import { detectFaces, loadModels } from '@/lib/face/client';

interface Pending {
  id: string;
  filename: string;
  url: string;
}

/** ดึงรูปที่ awaiting_face มาทีละชุด รัน face-api.js แล้วส่ง descriptor กลับ (§8.2 ข้อ 5) */
export function IndexRunner({ initialRemaining }: { initialRemaining: number }) {
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [processed, setProcessed] = useState(0);
  const [facesFound, setFacesFound] = useState(0);
  const [current, setCurrent] = useState<string>('');
  const [status, setStatus] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const stopRef = useRef(false);
  const startTotal = useRef(initialRemaining);

  const processOne = useCallback(async (photo: Pending) => {
    setCurrent(photo.filename);
    const img = await loadImage(photo.url);
    try {
      const faces = await detectFaces(img);
      const res = await fetch('/api/index/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoId: photo.id,
          faces: faces.map((f) => ({
            descriptor: f.descriptor,
            bbox: f.bbox,
            score: f.score,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'บันทึกไม่สำเร็จ');
      setFacesFound((n) => n + (data.faces ?? 0));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ไม่สำเร็จ';
      setErrors((prev) => [...prev.slice(-9), `${photo.filename}: ${message}`]);
      await fetch('/api/index/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: photo.id, faces: [], error: message }),
      }).catch(() => undefined);
    } finally {
      img.src = '';
      setProcessed((n) => n + 1);
    }
  }, []);

  const loop = useCallback(async () => {
    setStatus('กำลังโหลดโมเดล…');
    try {
      await loadModels(setStatus);
    } catch (err) {
      setErrors((prev) => [...prev, (err as Error).message]);
      setRunning(false);
      return;
    }

    while (!stopRef.current) {
      const res = await fetch('/api/index/next?limit=5');
      const data = (await res.json()) as { photos: Pending[]; remaining: number };
      setRemaining(data.remaining ?? 0);
      if (!data.photos?.length) {
        setStatus('ไม่มีรูปค้างแล้ว');
        break;
      }
      startTotal.current = Math.max(startTotal.current, data.remaining);
      setStatus('กำลังตรวจใบหน้า…');
      for (const photo of data.photos) {
        if (stopRef.current) break;
        await processOne(photo);
      }
    }

    setRunning(false);
    setCurrent('');
  }, [processOne]);

  useEffect(() => {
    if (!running) return;
    stopRef.current = false;
    loop();
    return () => {
      stopRef.current = true;
    };
  }, [running, loop]);

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={remaining > 0 ? 'warn' : 'ok'}>เหลือ {remaining} รูป</Badge>
        <Badge tone="neutral">ทำไปแล้ว {processed} รูป</Badge>
        <Badge tone="accent">เจอใบหน้า {facesFound} ใบ</Badge>

        <div className="ml-auto flex gap-2">
          {running ? (
            <Button
              variant="secondary"
              onClick={() => {
                stopRef.current = true;
                setRunning(false);
              }}
            >
              หยุด
            </Button>
          ) : (
            <Button disabled={remaining === 0} onClick={() => setRunning(true)}>
              เริ่มประมวลผล
            </Button>
          )}
        </div>
      </div>

      {running && (
        <>
          <ProgressBar value={processed} max={Math.max(1, startTotal.current)} />
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> {status} {current && <span className="truncate">— {current}</span>}
          </p>
        </>
      )}

      {!running && remaining === 0 && processed > 0 && (
        <Notice tone="info" title="ประมวลผลครบแล้ว">
          รูปทั้งหมดพร้อมให้ค้นหาด้วยใบหน้าแล้ว
        </Notice>
      )}

      {errors.length > 0 && (
        <Notice tone="warn" title={`มี ${errors.length} รูปที่มีปัญหา`}>
          <ul className="flex flex-col gap-0.5 text-xs">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
    </Card>
  );
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('โหลดรูปไม่ได้'));
    img.src = url;
  });
}
