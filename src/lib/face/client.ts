'use client';

/**
 * ห่อ @vladmandic/face-api ไว้ชั้นเดียว (§11.3 — fork ที่ยัง maintain อยู่)
 *
 * ทุกอย่างในไฟล์นี้รันในเบราว์เซอร์เท่านั้น รูปภาพและภาพเซลฟีไม่เคยออกจากเครื่อง
 * ผู้ใช้ — สิ่งที่ส่งขึ้น server มีแค่เวกเตอร์ 128 มิติ (§5.1, US-10)
 *
 * มีโมเดล 2 ชุดที่ใช้คนละงาน:
 *
 *   1. ชุดสร้าง descriptor — ssdMobilenetv1 + faceLandmark68 + faceRecognition
 *      ใช้ทั้งตอน index และตอนค้นหา ต้องเป็นชุดเดียวกันเสมอ ไม่งั้น descriptor
 *      เทียบกันไม่ได้ ค่า detect_score ของ ssd อยู่ในสเกลเดียวกับเกณฑ์ 0.9 ใน §11.7
 *
 *   2. ชุดวาดกรอบสดบน preview กล้อง — tinyFaceDetector อย่างเดียว
 *      เลือกเพราะเร็วพอจะรันทุกเฟรมบนมือถือ ผลของมันใช้แค่วาดกรอบให้ผู้ใช้เล็ง
 *      ไม่เคยถูกบันทึกลงฐานข้อมูล
 */

export interface DetectedFace {
  /** เวกเตอร์ 128 มิติ */
  descriptor: number[];
  /** พิกัดกรอบใบหน้าแบบ normalized 0-1 */
  bbox: { x: number; y: number; w: number; h: number };
  score: number;
}

type FaceApi = typeof import('@vladmandic/face-api');

let apiPromise: Promise<FaceApi> | null = null;
let recognitionReady: Promise<void> | null = null;
let previewReady: Promise<void> | null = null;

/** โหลดไลบรารีแบบ dynamic เพื่อไม่ให้ tfjs ถูก bundle เข้าหน้าอื่น */
async function getApi(): Promise<FaceApi> {
  apiPromise ??= import('@vladmandic/face-api');
  return apiPromise;
}

export type ModelProgress = (stage: string) => void;

function wrapLoadError(err: unknown): Error {
  return new Error(
    'โหลดโมเดลใบหน้าไม่สำเร็จ — ตรวจว่ารัน `npm run setup` แล้วมีไฟล์ใน public/models หรือยัง ' +
      `(${err instanceof Error ? err.message : String(err)})`,
  );
}

/** ชุดโมเดลสำหรับสร้าง descriptor — ใช้ทั้งตอน index และตอนค้นหา */
export async function loadModels(onProgress?: ModelProgress): Promise<void> {
  recognitionReady ??= (async () => {
    const faceapi = await getApi();
    onProgress?.('กำลังเตรียมตัวตรวจจับใบหน้า');
    await faceapi.nets.ssdMobilenetv1.loadFromUri('/models');
    onProgress?.('กำลังโหลดจุดสังเกตบนใบหน้า');
    await faceapi.nets.faceLandmark68Net.loadFromUri('/models');
    onProgress?.('กำลังโหลดโมเดลจดจำใบหน้า');
    await faceapi.nets.faceRecognitionNet.loadFromUri('/models');
    onProgress?.('พร้อมแล้ว');
  })().catch((err) => {
    recognitionReady = null;
    throw wrapLoadError(err);
  });
  return recognitionReady;
}

/** ชุดโมเดลเบาสำหรับวาดกรอบสดบน preview กล้อง */
async function loadPreviewModel(): Promise<void> {
  previewReady ??= (async () => {
    const faceapi = await getApi();
    await faceapi.nets.tinyFaceDetector.loadFromUri('/models');
  })().catch((err) => {
    previewReady = null;
    throw wrapLoadError(err);
  });
  return previewReady;
}

export function modelsAreLoaded(): boolean {
  return recognitionReady !== null;
}

type Input = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

function inputSize(el: Input): { w: number; h: number } {
  if (el instanceof HTMLVideoElement) return { w: el.videoWidth, h: el.videoHeight };
  if (el instanceof HTMLCanvasElement) return { w: el.width, h: el.height };
  return { w: el.naturalWidth || el.width, h: el.naturalHeight || el.height };
}

/** ตรวจจับทุกใบหน้าในภาพ พร้อมสร้าง descriptor */
export async function detectFaces(
  el: Input,
  opts: { minConfidence?: number } = {},
): Promise<DetectedFace[]> {
  const faceapi = await getApi();
  await loadModels();

  const results = await faceapi
    .detectAllFaces(
      el,
      new faceapi.SsdMobilenetv1Options({
        minConfidence: opts.minConfidence ?? 0.5,
        maxResults: 50,
      }),
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  const { w, h } = inputSize(el);
  if (!w || !h) return [];

  return results.map((r) => ({
    descriptor: Array.from(r.descriptor),
    bbox: {
      x: r.detection.box.x / w,
      y: r.detection.box.y / h,
      w: r.detection.box.width / w,
      h: r.detection.box.height / h,
    },
    score: r.detection.score,
  }));
}

/** ตรวจกรอบใบหน้าอย่างเดียวสำหรับ overlay กล้อง — ผลไม่ถูกบันทึกที่ไหน */
export async function detectBoxes(
  el: Input,
): Promise<{ x: number; y: number; w: number; h: number }[]> {
  const faceapi = await getApi();
  await loadPreviewModel();
  const results = await faceapi.detectAllFaces(
    el,
    new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 }),
  );
  const { w, h } = inputSize(el);
  if (!w || !h) return [];
  return results.map((r) => ({
    x: r.box.x / w,
    y: r.box.y / h,
    w: r.box.width / w,
    h: r.box.height / h,
  }));
}

export type SingleFaceResult =
  | { ok: true; descriptor: number[]; score: number }
  | { ok: false; reason: 'none' | 'many'; count: number };

/**
 * §8.3 ข้อ 3 — ตอนกดถ่ายต้องมีใบหน้าชัดเจน "หนึ่งหน้า"
 * ไม่เจอ หรือเจอหลายหน้า ให้ถ่ายใหม่
 */
export async function describeSingleFace(el: Input): Promise<SingleFaceResult> {
  const faces = await detectFaces(el, { minConfidence: 0.5 });
  if (faces.length === 0) return { ok: false, reason: 'none', count: 0 };
  if (faces.length > 1) return { ok: false, reason: 'many', count: faces.length };
  return { ok: true, descriptor: faces[0].descriptor, score: faces[0].score };
}
