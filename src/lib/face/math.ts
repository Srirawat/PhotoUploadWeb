/** คณิตศาสตร์เวกเตอร์สำหรับ face descriptor (128 มิติ) */

export function euclidean(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function mean(vectors: number[][]): number[] {
  if (vectors.length === 0) return [];
  const out = new Array<number>(vectors[0].length).fill(0);
  for (const v of vectors) for (let i = 0; i < out.length; i++) out[i] += v[i];
  for (let i = 0; i < out.length; i++) out[i] /= vectors.length;
  return out;
}

/** อัปเดต centroid แบบ running average (§8.5 ก.3) */
export function runningAverage(
  centroid: number[],
  n: number,
  descriptor: number[],
): number[] {
  return centroid.map((c, i) => (c * n + descriptor[i]) / (n + 1));
}

/** แปลงระยะเป็นเปอร์เซ็นต์ความมั่นใจแบบหยาบ ๆ สำหรับแสดงผล */
export function distanceToConfidence(distance: number, cutoff = 0.6): number {
  const pct = Math.round((1 - distance / cutoff) * 100);
  return Math.min(99, Math.max(1, pct));
}

/** pgvector รับ/คืนค่าเป็นสตริง '[1,2,3]' */
export function toVectorLiteral(v: number[]): string {
  return `[${v.join(',')}]`;
}

export function parseVector(v: unknown): number[] {
  if (Array.isArray(v)) return v as number[];
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as number[];
    } catch {
      return [];
    }
  }
  return [];
}

export function isValidDescriptor(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length === 128 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}
