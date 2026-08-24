'use client';

import { cn } from '@/components/ui';

/**
 * ครอปใบหน้าออกมาจากรูปเต็มด้วย CSS ล้วน
 * ไม่ต้องสร้างไฟล์ครอปเก็บไว้ ประหยัดทั้ง storage และงาน pipeline
 */
export function FaceThumb({
  photoId,
  bbox,
  size = 96,
  className,
  padding = 0.5,
}: {
  photoId: string | null;
  bbox: { x: number; y: number; w: number; h: number } | null;
  size?: number;
  className?: string;
  /** ขยายกรอบออกไปกี่เท่าของขนาดใบหน้า เพื่อให้เห็นบริบทรอบ ๆ */
  padding?: number;
}) {
  if (!photoId || !bbox) {
    return (
      <div
        className={cn('flex items-center justify-center rounded-lg bg-border/60 text-xs text-muted', className)}
        style={{ width: size, height: size }}
      >
        ไม่มีภาพ
      </div>
    );
  }

  // ขยายกรอบแล้ว clamp ให้ยังอยู่ในภาพ
  const grow = Math.max(bbox.w, bbox.h) * padding;
  const w = Math.min(1, bbox.w + grow);
  const h = Math.min(1, bbox.h + grow);
  const x = Math.min(Math.max(0, bbox.x - grow / 2), 1 - w);
  const y = Math.min(Math.max(0, bbox.y - grow / 2), 1 - h);

  // ยืดรูปให้กรอบใบหน้าพอดีกับกล่อง แล้วเลื่อนตำแหน่งด้วย background-position
  const scale = 1 / Math.max(w, h);

  return (
    <div
      className={cn('overflow-hidden rounded-lg bg-border/60', className)}
      style={{
        width: size,
        height: size,
        backgroundImage: `url(/api/img/${photoId})`,
        backgroundSize: `${scale * 100}% auto`,
        backgroundPosition: `${(x / Math.max(1e-6, 1 - w)) * 100}% ${(y / Math.max(1e-6, 1 - h)) * 100}%`,
        backgroundRepeat: 'no-repeat',
      }}
      role="img"
      aria-label="ใบหน้าที่ตรวจพบ"
    />
  );
}
