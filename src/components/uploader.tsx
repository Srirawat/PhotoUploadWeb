'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Notice, ProgressBar, Select, Spinner, cn } from '@/components/ui';
import { extractExif } from '@/lib/exif';
import { prepareImage } from '@/lib/image-client';
import { detectFaces, loadModels } from '@/lib/face/client';
import { formatBytes } from '@/lib/format';
import type { Album } from '@/lib/db/types';

type ItemStatus = 'queued' | 'reading' | 'faces' | 'uploading' | 'saving' | 'done' | 'failed';

interface Item {
  id: string;
  file: File;
  status: ItemStatus;
  faces: number;
  error?: string;
}

const LABEL: Record<ItemStatus, string> = {
  queued: 'รอคิว',
  reading: 'อ่าน EXIF + ย่อรูป',
  faces: 'ตรวจใบหน้า',
  uploading: 'อัปโหลด',
  saving: 'บันทึกข้อมูล',
  done: 'เสร็จ',
  failed: 'ไม่สำเร็จ',
};

/**
 * US-01 — ลากไฟล์วางแล้วอัปขึ้น Drive อัตโนมัติ
 *
 * ทำ EXIF / thumbnail / face detection ที่เบราว์เซอร์ทั้งหมดตาม §8.1
 * ข้อดี: ไม่ต้องมี worker ฝั่ง server สำหรับเส้นทางนี้เลย
 * และรูปหน้าคนไม่เคยถูกส่งขึ้นเซิร์ฟเวอร์ในรูปแบบภาพ
 */
export function Uploader({ albums }: { albums: Album[] }) {
  const router = useRouter();
  const [albumId, setAlbumId] = useState(albums[0]?.id ?? '');
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [detectFacesEnabled, setDetectFacesEnabled] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const update = useCallback((id: string, patch: Partial<Item>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  function addFiles(files: FileList | File[]) {
    const accepted = Array.from(files).filter((f) => f.type.startsWith('image/'));
    setItems((prev) => [
      ...prev,
      ...accepted.map((file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: 'queued' as ItemStatus,
        faces: 0,
      })),
    ]);
  }

  async function uploadOne(item: Item): Promise<void> {
    const { file } = item;

    update(item.id, { status: 'reading' });
    const [exif, prepared] = await Promise.all([extractExif(file), prepareImage(file)]);

    let faces: Awaited<ReturnType<typeof detectFaces>> = [];
    if (detectFacesEnabled) {
      update(item.id, { status: 'faces' });
      const canvas = document.createElement('canvas');
      canvas.width = prepared.bitmap.width;
      canvas.height = prepared.bitmap.height;
      canvas.getContext('2d')?.drawImage(prepared.bitmap, 0, 0);
      faces = await detectFaces(canvas);
      canvas.width = 0;
      canvas.height = 0;
    }
    prepared.bitmap.close?.();

    update(item.id, { status: 'uploading', faces: faces.length });

    // 5. ขอ resumable upload URL
    const initRes = await fetch('/api/upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, mimeType: file.type, albumId }),
    });
    const init = (await initRes.json()) as {
      uploadUrl: string;
      kind: 'drive' | 'local';
      fileId?: string;
      error?: string;
    };
    if (!initRes.ok) throw new Error(init.error ?? 'ขอที่อัปโหลดไม่สำเร็จ');

    // 6. อัปไฟล์ต้นฉบับตรงเข้าปลายทาง (ไม่ผ่าน API ของเราเมื่อใช้ Drive)
    const putRes = await fetch(init.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (!putRes.ok) throw new Error(`อัปโหลดไฟล์ไม่สำเร็จ (HTTP ${putRes.status})`);

    let driveFileId = init.fileId ?? '';
    if (init.kind === 'drive') {
      const uploaded = (await putRes.json()) as { id?: string };
      if (!uploaded.id) throw new Error('Drive ไม่ได้คืน file id');
      driveFileId = uploaded.id;
    }

    // 7. อัป thumbnail
    const thumbPath = `${albumId}/${driveFileId}.jpg`;
    const thumbRes = await fetch(`/api/upload/thumb?key=${encodeURIComponent(thumbPath)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: prepared.thumbnail,
    });
    if (!thumbRes.ok) throw new Error('อัป thumbnail ไม่สำเร็จ');

    // 8-9. บันทึก metadata + descriptors
    update(item.id, { status: 'saving' });
    const completeRes = await fetch('/api/upload/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        albumId,
        driveFileId,
        filename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        thumbPath,
        blurhash: prepared.blurhash,
        exif: {
          ...exif,
          width: exif.width ?? prepared.width,
          height: exif.height ?? prepared.height,
        },
        faces: faces.map((f) => ({
          descriptor: f.descriptor,
          bbox: f.bbox,
          score: f.score,
        })),
      }),
    });
    const done = await completeRes.json();
    if (!completeRes.ok) throw new Error(done.error ?? 'บันทึกข้อมูลไม่สำเร็จ');

    update(item.id, { status: 'done', faces: done.facesSaved ?? faces.length });
  }

  async function runAll() {
    if (!albumId) return;
    setRunning(true);
    if (detectFacesEnabled) {
      try {
        await loadModels();
      } catch (err) {
        setRunning(false);
        setItems((prev) =>
          prev.map((it) =>
            it.status === 'queued'
              ? { ...it, status: 'failed', error: (err as Error).message }
              : it,
          ),
        );
        return;
      }
    }

    // ทำทีละไฟล์: face detection กิน CPU มาก ทำขนานแล้วเครื่องอืด
    for (const item of items) {
      if (item.status !== 'queued' && item.status !== 'failed') continue;
      try {
        await uploadOne(item);
      } catch (err) {
        update(item.id, {
          status: 'failed',
          error: err instanceof Error ? err.message : 'ไม่สำเร็จ',
        });
      }
    }
    setRunning(false);
    router.refresh();
  }

  const done = items.filter((i) => i.status === 'done').length;
  const failed = items.filter((i) => i.status === 'failed');
  const pending = items.filter((i) => i.status === 'queued' || i.status === 'failed').length;
  const totalBytes = items.reduce((s, i) => s + i.file.size, 0);

  return (
    <div className="flex flex-col gap-4">
      {albums.length === 0 ? (
        <Notice tone="warn" title="ยังไม่มีอัลบั้ม">
          สร้างอัลบั้มที่หน้าแรกก่อน แล้วค่อยกลับมาอัปโหลด
        </Notice>
      ) : (
        <label className="flex max-w-sm flex-col gap-1 text-sm">
          อัปเข้าอัลบั้ม
          <Select value={albumId} onChange={(e) => setAlbumId(e.target.value)}>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors',
          dragging ? 'border-accent bg-accent/5' : 'border-border',
        )}
      >
        <p className="text-base font-medium">ลากไฟล์รูปมาวางที่นี่</p>
        <p className="text-sm text-muted">หรือคลิกเพื่อเลือกไฟล์ · รองรับหลายไฟล์พร้อมกัน</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={detectFacesEnabled}
          onChange={(e) => setDetectFacesEnabled(e.target.checked)}
        />
        <span>
          ตรวจจับใบหน้าตอนอัปโหลด
          <span className="block text-xs text-muted">
            ทำในเบราว์เซอร์ ใช้เวลาเพิ่มราว 1-3 วินาทีต่อรูป ปิดได้ถ้าต้องการอัปเร็ว ๆ
            แล้วค่อยมาประมวลผลทีหลังที่หน้า &ldquo;ประมวลผลใบหน้า&rdquo;
          </span>
        </span>
      </label>

      {items.length > 0 && (
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">
              {items.length} ไฟล์ · {formatBytes(totalBytes)} · เสร็จแล้ว {done}
            </p>
            <div className="ml-auto flex gap-2">
              <Button disabled={running || !albumId || pending === 0} onClick={runAll}>
                {running ? (
                  <>
                    <Spinner /> กำลังอัปโหลด…
                  </>
                ) : (
                  `เริ่มอัปโหลด (${pending})`
                )}
              </Button>
              <Button
                variant="ghost"
                disabled={running}
                onClick={() => setItems((prev) => prev.filter((i) => i.status !== 'done'))}
              >
                ล้างรายการที่เสร็จแล้ว
              </Button>
            </div>
          </div>

          <ProgressBar value={done} max={items.length} />

          <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5"
              >
                <span className="truncate">{item.file.name}</span>
                <span className="shrink-0 text-xs text-muted">
                  {formatBytes(item.file.size)}
                </span>
                <span className="ml-auto shrink-0">
                  <Badge
                    tone={
                      item.status === 'done'
                        ? 'ok'
                        : item.status === 'failed'
                          ? 'danger'
                          : 'neutral'
                    }
                  >
                    {LABEL[item.status]}
                    {item.status === 'done' && item.faces > 0 && ` · ${item.faces} หน้า`}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>

          {failed.length > 0 && (
            <Notice tone="danger" title={`${failed.length} ไฟล์ไม่สำเร็จ`}>
              {failed.slice(0, 3).map((f) => (
                <p key={f.id}>
                  {f.file.name} — {f.error}
                </p>
              ))}
              กดปุ่มเริ่มอัปโหลดอีกครั้งเพื่อลองใหม่เฉพาะไฟล์ที่ค้าง
            </Notice>
          )}
        </Card>
      )}
    </div>
  );
}
