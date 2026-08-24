#!/usr/bin/env node
/**
 * คัดลอกไฟล์โมเดลของ @vladmandic/face-api จาก node_modules ไปไว้ใน public/models
 * เพื่อให้เบราว์เซอร์โหลดได้จาก /models (ไม่ต้องดาวน์โหลดจากอินเทอร์เน็ตตอนรัน)
 *
 * รัน:  npm run setup
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', '@vladmandic', 'face-api', 'model');
const dest = path.join(root, 'public', 'models');

// เส้นทางสร้าง descriptor ใช้ ssd_mobilenetv1 + face_landmark_68 (ตัวเต็ม)
//   — ค่า detect_score ของมันอยู่ในสเกลเดียวกับเกณฑ์ 0.9 ใน §11.7
//     ส่วน tiny detector ให้คะแนนต่ำกว่านั้นเป็นปกติ ใช้กรองด้วยเกณฑ์เดียวกันไม่ได้
// ส่วน tiny_face_detector ใช้เฉพาะวาดกรอบสด ๆ บน preview กล้อง ซึ่งต้องการความเร็วมากกว่าความแม่น
const WANTED = [
  'ssd_mobilenetv1_model',
  'face_landmark_68_model',
  'face_recognition_model',
  'tiny_face_detector_model',
];

const names = await fs.readdir(src).catch(() => null);
if (!names) {
  // ไม่ทำให้ npm install ล้ม แค่เตือน — ผู้ใช้รัน `npm run setup` ซ้ำได้ทีหลัง
  console.warn('ข้ามการคัดลอกโมเดล: หา node_modules/@vladmandic/face-api/model ไม่เจอ');
  console.warn('ถ้าฟีเจอร์ใบหน้าใช้ไม่ได้ ให้รัน `npm run setup` อีกครั้ง');
  process.exit(0);
}

await fs.mkdir(dest, { recursive: true });
let copied = 0;
let bytes = 0;
for (const name of names) {
  if (!WANTED.some((w) => name.startsWith(w))) continue;
  const from = path.join(src, name);
  const to = path.join(dest, name);
  await fs.copyFile(from, to);
  bytes += (await fs.stat(to)).size;
  copied++;
}

console.log(`คัดลอกโมเดล ${copied} ไฟล์ (${(bytes / 1024 / 1024).toFixed(1)} MB) → public/models`);
