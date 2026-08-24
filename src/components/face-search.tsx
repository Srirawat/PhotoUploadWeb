'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Card, Notice, Spinner } from '@/components/ui';
import { DownloadBar } from '@/components/download-bar';
import { describeSingleFace, detectBoxes, loadModels } from '@/lib/face/client';
import { blobToImage } from '@/lib/image-client';
import { imgUrl } from '@/components/photo-grid';
import { formatThaiDate } from '@/lib/format';
import type { Photo } from '@/lib/db/types';

interface Hit {
  photo: Photo;
  distance: number;
  confidence: number;
  bucket: 'match' | 'maybe';
}

type Stage = 'intro' | 'loading' | 'camera' | 'searching' | 'results';

/**
 * หน้า Face Search (§10.3)
 *
 * ภาพเซลฟีถูกใช้เฉพาะในหน่วยความจำของเบราว์เซอร์ แล้วทิ้งทันทีหลังสร้าง
 * descriptor — ไม่มีจังหวะไหนที่รูปถูกส่งขึ้น server (US-10, §8.3 ข้อ 5)
 */
export function FaceSearch({
  albumId,
  shareToken,
  scopeTitle,
}: {
  albumId: string | null;
  shareToken: string | null;
  scopeTitle: string;
}) {
  const [stage, setStage] = useState<Stage>('intro');
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<{ matches: Hit[]; maybes: Hit[] } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [faceCount, setFaceCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  async function startCamera() {
    setError(null);
    setStage('loading');
    try {
      await loadModels(setStatus);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setStage('camera');
      // รอให้ React แสดง <video> ก่อนค่อยผูก stream
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.play().then(drawLoop).catch(() => undefined);
      });
    } catch (err) {
      stopCamera();
      setStage('intro');
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'ไม่ได้รับอนุญาตให้ใช้กล้อง — อนุญาตในการตั้งค่าเบราว์เซอร์ หรือใช้วิธีอัปโหลดรูปแทน'
          : err instanceof Error
            ? err.message
            : 'เปิดกล้องไม่สำเร็จ',
      );
    }
  }

  /** วาดกรอบใบหน้าแบบ real-time บน canvas ที่ทับอยู่บน video (§8.3 ข้อ 2) */
  function drawLoop() {
    const video = videoRef.current;
    const canvas = overlayRef.current;
    if (!video || !canvas) return;

    let busy = false;
    const tick = async () => {
      if (!videoRef.current || !overlayRef.current) return;
      if (!busy && video.readyState >= 2) {
        busy = true;
        try {
          const boxes = await detectBoxes(video);
          setFaceCount(boxes.length);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            canvas.width = canvas.clientWidth;
            canvas.height = canvas.clientHeight;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.strokeStyle = boxes.length === 1 ? '#2dd4bf' : '#f59e0b';
            ctx.lineWidth = 3;
            for (const b of boxes) {
              // video ถูก mirror ด้วย CSS จึงต้องพลิกพิกัด x ให้ตรงกับที่ผู้ใช้เห็น
              const x = (1 - b.x - b.w) * canvas.width;
              ctx.strokeRect(x, b.y * canvas.height, b.w * canvas.width, b.h * canvas.height);
            }
          }
        } catch {
          /* เฟรมนี้ตรวจไม่ได้ ข้ามไป */
        } finally {
          busy = false;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  async function capture() {
    const video = videoRef.current;
    if (!video) return;
    setStage('searching');
    setStatus('กำลังอ่านใบหน้า…');

    // วาดเฟรมปัจจุบันลง canvas ชั่วคราว — ตัวแปรนี้อยู่แค่ในฟังก์ชันนี้
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);

    try {
      const result = await describeSingleFace(canvas);
      // ทิ้งภาพทันที ไม่ว่าจะสำเร็จหรือไม่ (§8.3 ข้อ 5)
      canvas.width = 0;
      canvas.height = 0;

      if (!result.ok) {
        setStage('camera');
        setError(
          result.reason === 'none'
            ? 'ไม่เจอใบหน้าในภาพ — ลองขยับเข้าใกล้กล้องแล้วถ่ายใหม่'
            : `เจอ ${result.count} ใบหน้า — ให้เหลือคนเดียวในเฟรมแล้วถ่ายใหม่`,
        );
        return;
      }
      stopCamera();
      await search(result.descriptor);
    } catch (err) {
      setStage('camera');
      setError(err instanceof Error ? err.message : 'อ่านใบหน้าไม่สำเร็จ');
    }
  }

  /** US-08 — อัปโหลดรูปหน้าจากคลังภาพแทนการเปิดกล้อง */
  async function fromFile(file: File) {
    setError(null);
    setStage('searching');
    setStatus('กำลังอ่านใบหน้าจากรูป…');
    try {
      await loadModels(setStatus);
      const img = await blobToImage(file);
      const result = await describeSingleFace(img);
      img.src = '';
      if (!result.ok) {
        setStage('intro');
        setError(
          result.reason === 'none'
            ? 'ไม่เจอใบหน้าในรูปนี้ ลองรูปที่เห็นหน้าชัด ๆ'
            : `รูปนี้มี ${result.count} ใบหน้า — ใช้รูปที่มีคนเดียว`,
        );
        return;
      }
      await search(result.descriptor);
    } catch (err) {
      setStage('intro');
      setError(err instanceof Error ? err.message : 'อ่านรูปไม่สำเร็จ');
    }
  }

  async function search(descriptor: number[]) {
    setStatus('กำลังค้นหาในคลังรูป…');
    try {
      const res = await fetch('/api/face/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ descriptor, albumId, shareToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'ค้นหาไม่สำเร็จ');
      setHits({ matches: data.matches ?? [], maybes: data.maybes ?? [] });
      setStage('results');
      setError(null);
    } catch (err) {
      setStage('intro');
      setError(err instanceof Error ? err.message : 'ค้นหาไม่สำเร็จ');
    }
  }

  /** §10.3 — ส่ง feedback ผลผิดกลับไปเก็บไว้ปรับ threshold */
  async function report(photoId: string, hit: Hit) {
    setReported((prev) => new Set(prev).add(photoId));
    try {
      await fetch('/api/face/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoId,
          distance: hit.distance,
          bucket: hit.bucket,
          shareToken,
        }),
      });
    } catch {
      /* feedback ส่งไม่ถึงก็ไม่ต้องรบกวนผู้ใช้ */
    }
  }

  function reset() {
    stopCamera();
    setHits(null);
    setSelected(new Set());
    setSelecting(false);
    setReported(new Set());
    setStage('intro');
    setError(null);
  }

  const allHits = [...(hits?.matches ?? []), ...(hits?.maybes ?? [])];
  const selectedPhotos = allHits
    .filter((h) => selected.has(h.photo.id))
    .map((h) => h.photo);

  return (
    <div className="flex flex-col gap-5 pb-24">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">หารูปของฉัน</h1>
        <p className="text-sm text-muted">ค้นหาใน: {scopeTitle}</p>
      </header>

      {error && <Notice tone="danger" title="ทำรายการไม่ได้">{error}</Notice>}

      {stage === 'intro' && (
        <Card className="flex flex-col gap-4">
          {/* §10.3 + §12.2 — ต้องอธิบายให้ชัดก่อนเปิดกล้อง */}
          <Notice tone="info" title="รูปที่คุณถ่ายจะไม่ถูกอัปโหลดหรือเก็บไว้">
            การตรวจจับใบหน้าทำงานในเบราว์เซอร์ของคุณทั้งหมด สิ่งที่ส่งขึ้นเซิร์ฟเวอร์มีเพียง
            <strong> ชุดตัวเลข 128 ค่า</strong> ที่ใช้เทียบความคล้าย ซึ่งย้อนกลับเป็นรูปหน้าไม่ได้
            และไม่ถูกเก็บไว้หลังค้นหาเสร็จ ภาพถ่ายจะถูกทิ้งจากหน่วยความจำทันที
            <br />
            <br />
            ข้อมูลใบหน้าถือเป็นข้อมูลชีวมิติตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล
            การกดปุ่มด้านล่างถือว่าคุณยินยอมให้ประมวลผลใบหน้าของคุณเพื่อค้นหารูปในครั้งนี้
          </Notice>

          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={startCamera}>
              📷 เปิดกล้องแล้วถ่ายหน้า
            </Button>
            <Button size="lg" variant="secondary" onClick={() => fileRef.current?.click()}>
              🖼️ อัปโหลดรูปแทน
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) fromFile(file);
              }}
            />
          </div>

          <p className="text-xs text-muted">
            ครั้งแรกจะใช้เวลาโหลดโมเดลราว 12 MB — ครั้งต่อไปเบราว์เซอร์จะแคชไว้ให้
          </p>
        </Card>
      )}

      {(stage === 'loading' || stage === 'searching') && (
        <Card className="flex items-center gap-3">
          <Spinner />
          <span className="text-sm">{status || 'กำลังเตรียมระบบ…'}</span>
        </Card>
      )}

      {stage === 'camera' && (
        <Card className="flex flex-col gap-3">
          <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full -scale-x-100"
            />
            <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge tone={faceCount === 1 ? 'ok' : 'warn'}>
              {faceCount === 0
                ? 'ยังไม่เจอใบหน้า'
                : faceCount === 1
                  ? 'เจอใบหน้าแล้ว พร้อมถ่าย'
                  : `เจอ ${faceCount} ใบหน้า — ให้เหลือคนเดียว`}
            </Badge>
            <Button onClick={capture} disabled={faceCount !== 1}>
              ถ่ายแล้วค้นหา
            </Button>
            <Button variant="ghost" onClick={reset}>
              ยกเลิก
            </Button>
          </div>
        </Card>
      )}

      {stage === 'results' && hits && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm">
              เจอ <strong>{hits.matches.length}</strong> รูปที่ตรงกัน
              {hits.maybes.length > 0 && <> และ {hits.maybes.length} รูปที่อาจจะใช่</>}
            </p>
            <div className="ml-auto flex gap-2">
              {allHits.length > 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    setSelecting(true);
                    setSelected(new Set(hits.matches.map((h) => h.photo.id)));
                  }}
                >
                  เลือกรูปที่ตรงกันทั้งหมด
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={reset}>
                ค้นหาใหม่
              </Button>
            </div>
          </div>

          {allHits.length === 0 && (
            <Notice tone="warn" title="ไม่เจอรูปที่มีคุณอยู่">
              ลองถ่ายใหม่ในที่สว่างกว่านี้ หรือถอดแว่น/หมวกออกแล้วลองอีกครั้ง
              ความแม่นยำของโมเดลกับใบหน้าคนเอเชียยังต่ำกว่าที่โฆษณาไว้พอสมควร
            </Notice>
          )}

          <ResultGroup
            title="ตรงกัน"
            hint="ระบบมั่นใจสูงว่าเป็นคุณ"
            hits={hits.matches}
            shareToken={shareToken}
            selecting={selecting}
            selected={selected}
            reported={reported}
            onToggle={(id) =>
              setSelected((prev) => {
                const next = new Set(prev);
                next.has(id) ? next.delete(id) : next.add(id);
                return next;
              })
            }
            onReport={(id, hit) => report(id, hit)}
          />

          <ResultGroup
            title="อาจจะใช่"
            hint="ความมั่นใจปานกลาง — ตรวจดูเองอีกที"
            hits={hits.maybes}
            shareToken={shareToken}
            selecting={selecting}
            selected={selected}
            reported={reported}
            onToggle={(id) =>
              setSelected((prev) => {
                const next = new Set(prev);
                next.has(id) ? next.delete(id) : next.add(id);
                return next;
              })
            }
            onReport={(id, hit) => report(id, hit)}
          />

          {!selecting && allHits.length > 0 && (
            <div>
              <Button variant="secondary" onClick={() => setSelecting(true)}>
                เลือกรูปเพื่อดาวน์โหลด
              </Button>
            </div>
          )}
        </div>
      )}

      {selecting && selected.size > 0 && (
        <DownloadBar
          selected={selectedPhotos}
          albumTitle={scopeTitle}
          albumId={albumId}
          shareToken={shareToken}
          totalInView={allHits.length}
          onClear={() => setSelected(new Set())}
          onSelectAll={() => setSelected(new Set(allHits.map((h) => h.photo.id)))}
        />
      )}
    </div>
  );
}

function ResultGroup({
  title,
  hint,
  hits,
  shareToken,
  selecting,
  selected,
  reported,
  onToggle,
  onReport,
}: {
  title: string;
  hint: string;
  hits: Hit[];
  shareToken: string | null;
  selecting: boolean;
  selected: Set<string>;
  reported: Set<string>;
  onToggle: (id: string) => void;
  onReport: (id: string, hit: Hit) => void;
}) {
  if (hits.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <h2 className="font-medium">{title}</h2>
        <span className="text-xs text-muted">{hint}</span>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {hits.map((hit) => (
          <li key={hit.photo.id} className="flex flex-col gap-1">
            <div className="relative overflow-hidden rounded-lg bg-border/50">
              <a href={`/p/${hit.photo.id}${shareToken ? `?token=${shareToken}` : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgUrl(hit.photo.id, shareToken)}
                  alt={hit.photo.filename}
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
              </a>
              {selecting && (
                <button
                  type="button"
                  aria-pressed={selected.has(hit.photo.id)}
                  onClick={() => onToggle(hit.photo.id)}
                  className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border-2 text-xs font-bold ${
                    selected.has(hit.photo.id)
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-white/80 bg-black/25 text-transparent'
                  }`}
                >
                  ✓
                </button>
              )}
              <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                {hit.confidence}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-1 text-[11px] text-muted">
              <span className="truncate">{formatThaiDate(hit.photo.taken_at)}</span>
              {/* §10.3 — ปุ่มรายงานผลผิด ช่วยเก็บ feedback ไปปรับ threshold */}
              <button
                type="button"
                onClick={() => onReport(hit.photo.id, hit)}
                className="shrink-0 underline hover:text-fg"
                disabled={reported.has(hit.photo.id)}
              >
                {reported.has(hit.photo.id) ? 'ขอบคุณ' : 'ไม่ใช่ฉัน'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
