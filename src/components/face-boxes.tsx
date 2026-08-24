'use client';

import { useState } from 'react';
import { cn } from '@/components/ui';

export interface FaceBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string | null;
}

/** §10.2 — แสดงกรอบใบหน้าที่ตรวจเจอ + ชื่อคน (ถ้า tag แล้ว) เมื่อ hover */
export function FaceBoxes({ boxes, canSeeNames }: { boxes: FaceBox[]; canSeeNames: boolean }) {
  const [show, setShow] = useState(false);

  if (boxes.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-3 top-3 z-10 rounded-lg bg-black/55 px-2.5 py-1 text-xs text-white"
      >
        {show ? 'ซ่อนกรอบใบหน้า' : `แสดงกรอบใบหน้า (${boxes.length})`}
      </button>

      <div
        className={cn(
          'pointer-events-none absolute inset-0 transition-opacity',
          show ? 'opacity-100' : 'opacity-0',
        )}
        aria-hidden={!show}
      >
        {boxes.map((b) => (
          <div
            key={b.id}
            className="absolute rounded-md border-2 border-accent/90"
            style={{
              left: `${b.x * 100}%`,
              top: `${b.y * 100}%`,
              width: `${b.w * 100}%`,
              height: `${b.h * 100}%`,
            }}
          >
            {canSeeNames && b.name && (
              <span className="absolute -bottom-6 left-0 whitespace-nowrap rounded bg-accent px-1.5 py-0.5 text-[11px] text-accent-fg">
                {b.name}
              </span>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
