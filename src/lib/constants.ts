/**
 * ค่าคงที่เชิงนโยบายทั้งหมดของระบบ — รวมไว้ที่เดียวเพื่อให้ปรับจูนได้ง่าย
 * ตัวเลขอ้างอิงจากสเปค §8.3 / §8.5 / §11.5 / §11.6 / §11.7
 */

/** ระยะ Euclidean ที่ใช้ตัดผลการค้นหาใบหน้า (§8.3) */
export const SEARCH_THRESHOLD = {
  /** ต่ำกว่านี้ = "ตรงกัน" */
  strong: 0.4,
  /** ต่ำกว่านี้ = "อาจจะใช่" */
  maybe: 0.55,
  /** เกินนี้ = ตัดทิ้ง */
  cutoff: 0.6,
} as const;

/**
 * threshold ของ clustering ตั้งเข้มกว่า search โดยตั้งใจ (§8.5)
 * over-merge แก้ยากกว่า under-merge มาก
 */
export const CLUSTER_THRESHOLD = 0.42;

/** จำนวนใบหน้าขั้นต่ำที่จะยอมตั้งเป็นกลุ่มใหม่ */
export const CLUSTER_MIN_SIZE = 3;

/** จำนวนเพื่อนบ้านที่ดึงมาตอนสร้าง sparse graph ใน full rebuild */
export const CLUSTER_KNN = 20;

/** กรองใบหน้าขยะตั้งแต่ต้นทาง (§11.7) */
export const FACE_QUALITY = {
  minDetectScore: 0.9,
  /** ความกว้าง bbox ต้อง >= 5% ของภาพ */
  minBoxRatio: 0.05,
} as const;

/** โควตาดาวน์โหลด (§11.5) */
export const DOWNLOAD_POLICY = {
  /** เพดานจำนวนรูปต่อการกดหนึ่งครั้ง */
  maxPhotosPerRequest: 300,
  /** โควตาต่อลิงก์แชร์ต่อวัน */
  defaultDailyBytesPerLink: 5 * 1024 ** 3,
  /** rate limit ต่อ ip hash */
  maxDownloadsPerHourPerIp: 3,
  /** เตือนผู้ใช้เมื่อขนาดรวมเกินค่านี้ */
  warnBytes: 500 * 1024 ** 2,
  /** อายุของ URL ที่เซ็นแล้ว */
  signedUrlTtlSeconds: 30 * 60,
} as const;

/** เพดานตามความสามารถของเบราว์เซอร์ (§11.6) — ตัวเลขเริ่มต้น ปรับได้หลังทดสอบจริง */
export const ZIP_CAPS = {
  streaming: { photos: 300, bytes: Number.POSITIVE_INFINITY },
  desktopBlob: { photos: 150, bytes: 1.5 * 1024 ** 3 },
  mobileBlob: { photos: 60, bytes: 600 * 1024 ** 2 },
} as const;

/** rate limit ของ /api/face/search (§12.3) */
export const FACE_SEARCH_RATE = { perMinute: 20 } as const;

/** ขนาดด้านยาวของ thumbnail ที่เก็บไว้เสิร์ฟ (§11.1) */
export const THUMB_LONG_EDGE = 1600;

/** จำนวนรูปต่อหน้าในแกลเลอรี (§12.1) */
export const PAGE_SIZE = 60;

/** จำนวนไฟล์ที่ worker หยิบต่อรอบ (§11.2 — timeout ของ Vercel) */
export const JOB_BATCH = 8;

/** จำนวนวันที่เก็บ download log ก่อนลบอัตโนมัติ (§12.2) */
export const DOWNLOAD_LOG_RETENTION_DAYS = 90;
