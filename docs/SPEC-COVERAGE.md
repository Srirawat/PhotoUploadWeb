# สเปคข้อไหน อยู่ตรงไหนในโค้ด

ตารางนี้ไล่ตามหัวข้อในสเปค `20260816_photogalleryfacesearchspec.md` v0.2
เพื่อให้ตรวจสอบได้ว่าอะไรทำแล้ว อยู่ไฟล์ไหน และ**อะไรที่ทำต่างจากสเปค**

---

## 3.1 ขอบเขต v1

| ข้อกำหนด | สถานะ | อยู่ที่ไหน |
|---|---|---|
| ล็อกอินด้วย Google (OAuth) | ✅ | `src/lib/auth.ts`, `src/app/auth/callback/route.ts` |
| อัปโหลดรูปผ่านเว็บเข้า Drive | ✅ | `src/components/uploader.tsx`, `api/upload/*` |
| Sync รูปจากโฟลเดอร์ Drive | ✅ | `api/sync/trigger`, `api/jobs/process` |
| สกัด EXIF และเก็บลง Postgres | ✅ | `src/lib/exif.ts` |
| จัดการอัลบั้ม | ✅ | `api/albums/*`, `src/components/album-settings.tsx` |
| แชร์ลิงก์อัลบั้มและลิงก์รูปเดี่ยว | ✅ | `api/albums/[id]/share`, `app/s/[token]`, `app/p/[photoId]` |
| หน้ารายละเอียดรูป + แผนที่ | ✅ | `app/p/[photoId]/page.tsx`, `components/photo-map.tsx` |
| ฟิลเตอร์ตามวันที่ / กล้อง / เลนส์ | ✅ | `components/photo-filters.tsx`, `api/photos` |
| Face indexing ตอนนำรูปเข้า | ✅ | `src/lib/face/client.ts` + `api/upload/complete` |
| Face Search ด้วยกล้อง | ✅ | `components/face-search.tsx`, `api/face/search` |
| People tag + ค้นด้วยชื่อ | ✅ | `api/clusters/[id]/name`, `app/people/*` |
| Face clustering อัตโนมัติ | ✅ | `src/lib/face/cluster.ts` |
| ดาวน์โหลดหลายรูปเป็น ZIP | ✅ | `src/lib/zip.ts`, `components/download-bar.tsx` |

## 3.2 นอกขอบเขต v1 — ไม่ได้ทำ ตามที่ระบุไว้

แก้ไข/รีทัชรูป · วิดีโอ · คอมเมนต์/ไลก์ · แอป native · multi-tenant · ZIP แบบ resume ได้

---

## 4.2 User Stories

| # | เรื่อง | สถานะ | หมายเหตุ |
|---|---|---|---|
| US-01 | ลากไฟล์วางแล้วอัปขึ้น Drive | ✅ | `uploader.tsx` |
| US-02 | โยนไฟล์เข้า Drive แล้วกด Sync | ✅ | `/admin/sync` |
| US-03 | เห็นสถานะประมวลผลรายรูป | ✅ | `/admin/sync` แสดง 5 สถานะ + รายชื่อรูปที่ล้มเหลว |
| US-04 | แกลเลอรีโหลดลื่นบนเน็ตมือถือ | ✅ | thumbnail 1600px + blurhash + lazy load + infinite scroll |
| US-05 | กดรูปแล้วเห็นข้อมูลกล้อง/แผนที่ | ✅ | `/p/[photoId]` |
| US-06 | กรองตามวันที่หรือรุ่นกล้อง | ✅ | แถบฟิลเตอร์ |
| US-07 | เปิดกล้องถ่ายหน้าแล้วเห็นรูปตัวเอง | ✅ | `/find` |
| US-08 | อัปโหลดรูปหน้าแทนการเปิดกล้อง | ✅ | ปุ่ม "อัปโหลดรูปแทน" |
| US-09 | ตั้งชื่อใบหน้าที่เจอบ่อย | ✅ | `/admin/faces` inline edit |
| US-10 | มั่นใจว่ารูปหน้าไม่ถูกเก็บ | ✅ | ประมวลผลใน browser ทั้งหมด + ข้อความยินยอมก่อนเปิดกล้อง |
| US-11 | สร้างลิงก์แชร์ + ตั้งวันหมดอายุ | ✅ | `share-manager.tsx` |
| US-12 | ปิดลิงก์ที่แชร์ไปแล้วได้ทันที | ✅ | ปุ่ม "เพิกถอน" |
| US-13 | ติ๊กหลายรูปแล้วโหลดเป็น ZIP | ✅ | โหมดเลือก + `client-zip` |
| US-14 | "เลือกทั้งหมด" จากผล Face Search | ✅ | ปุ่ม "เลือกรูปที่ตรงกันทั้งหมด" |
| US-15 | เห็นขนาดรวมก่อนกดโหลด | ✅ | แถบล่าง "เลือกแล้ว 42 รูป · ประมาณ 340 MB" |
| US-16 | เห็นแถบความคืบหน้าระหว่างซิป | ✅ | progress bar + ปุ่มยกเลิก |
| US-17 | ระบบจับคนเดียวกันมารวมกลุ่มเอง | ✅ | incremental assignment |
| US-18 | กลุ่มที่ยังไม่มีชื่อเรียงตามจำนวนรูป | ✅ | แท็บ "ยังไม่มีชื่อ" เป็นหน้าหลัก |
| US-19 | รวมสองกลุ่ม / แยกใบหน้าที่ผิดออก | ✅ | merge + "ไม่ใช่คนนี้" |
| US-20 | รูปใหม่ถูกจัดเข้ากลุ่มเดิมอัตโนมัติ | ✅ | เรียก `assignFace` ตอนอัปโหลดเสร็จ |

---

## 7. Data Model

`supabase/migrations/0001_init.sql` มีตารางครบตามสเปค: `profiles` `albums`
`share_links` `photos` `persons` `face_clusters` `faces` `download_events` `jobs`
พร้อมดัชนีทุกตัวที่ระบุ รวมถึง HNSW บน `faces.descriptor` และ `face_clusters.centroid`

**คอลัมน์ที่เพิ่มจากสเปค** — เพิ่มเพื่อรองรับข้อกำหนดในหัวข้ออื่นที่สเปคเขียนไว้แต่ไม่ได้ใส่ในตาราง:

| ตาราง | คอลัมน์ | เหตุผล |
|---|---|---|
| `albums` | `clustering_enabled` | §12.2 "Owner ต้องเปิด clustering เป็นรายอัลบั้ม" |
| `albums` | `show_names_to_guests` | §12.2 "ชื่อที่ Owner ตั้ง ไม่แสดงต่อ Guest เว้นแต่เลือกเปิด" |
| `share_links` | `daily_bytes_quota` | §11.5 "โควตาต่อ share link ที่ Owner ตั้งได้" |
| `share_links` | `allow_download` | รองรับลิงก์แบบดูอย่างเดียว |

**ตารางที่เพิ่ม**

| ตาราง | เหตุผล |
|---|---|
| `search_feedback` | §10.3 "ปุ่มรายงานผลผิด (ช่วยเก็บ feedback ไปปรับ threshold)" — ต้องมีที่เก็บ |

**สถานะที่เพิ่ม** — `index_status` มีค่า `awaiting_face` เพิ่มมา ตามที่ §8.2 ข้อ 4 ระบุไว้

### 7.1 Row Level Security

ทำครบตามที่เขียนไว้ รวมถึงข้อสำคัญที่สุด:
**`faces` และ `face_clusters` ไม่มี policy ให้เลย** — client อ่านตรงไม่ได้ทั้งตาราง
เข้าถึงได้เฉพาะผ่าน RPC `security definer` ที่คืนแค่ `photo_id` + `distance`
ไม่คืนตัวเวกเตอร์ออกไป (`search_faces`, `nearest_cluster`, `knn_faces`)

---

## 8. Flow หลัก

| Flow | สถานะ | หมายเหตุ |
|---|---|---|
| 8.1 อัปโหลดผ่านเว็บ (9 ขั้นตอน) | ✅ ครบทุกขั้น | EXIF/thumbnail/blurhash/face ทำที่ browser, ต้นฉบับอัปตรงเข้า Drive ผ่าน resumable URL |
| 8.2 Sync จากโฟลเดอร์ Drive | ✅ | job queue + worker + `/admin/index` สำหรับ face indexing |
| 8.3 Face Search (9 ขั้นตอน) | ✅ ครบทุกขั้น | threshold 0.4 / 0.55 / 0.6 ตามสเปค |
| 8.4 ดาวน์โหลด ZIP (8 ขั้นตอน) | ✅ ครบทุกขั้น | STORE, streaming, ลายเซ็น 30 นาที, ตั้งชื่อ `YYYY-MM-DD_HHmmss_ชื่อเดิม` |
| 8.5(ก) Incremental assignment | ✅ | running average centroid, ข้ามถ้า `is_locked`, ตั้งกลุ่มใหม่เมื่อครบ 3 ใบ |
| 8.5(ข) Full rebuild | ✅ | kNN 20 + connected components + จับคู่กลุ่มเดิมด้วยสมาชิกที่ทับกันมากที่สุด |

---

## 9. Routes

หน้าเว็บและ API ครบทุก path ในตารางของสเปค **บวกที่เพิ่มมา**:

| เพิ่ม | เหตุผล |
|---|---|
| `/admin/index` | สเปคอ้างถึงใน §8.2 และ §11.4 แต่ไม่ได้ใส่ในตาราง §9 |
| `/admin/bandwidth` | §11.5 "Dashboard ให้ Owner เห็นยอดใช้ bandwidth สะสมของเดือน" |
| `/admin/faces/unassigned` | §10.5 "มีถัง 'ยังไม่จัดกลุ่ม' แยก" |
| `/api/photos` | ต้องมีสำหรับ infinite scroll + ฟิลเตอร์ |
| `/api/persons` | §12.2 "ปุ่มลบใบหน้าของฉันออกจากระบบ" |
| `/api/index/next`, `/api/index/submit` | รองรับ `/admin/index` |
| `/api/face/report` | §10.3 ปุ่มรายงานผลผิด |
| `/api/upload/thumb` | รับ thumbnail ที่ browser ย่อแล้วส่งต่อเข้า Storage |
| `/api/upload/blob` | เส้นทางสำรองสำหรับโหมดทดลองที่ยังไม่ได้ต่อ Drive |
| `/api/auth/demo-login`, `/api/auth/logout` | รองรับโหมดทดลอง |

---

## 10. UI Requirement

| ข้อ | สถานะ |
|---|---|
| 10.1 masonry, lazy load, blurhash, ฟิลเตอร์, ปุ่ม "หารูปของฉัน" | ✅ |
| 10.1 virtualize เมื่อเกิน 500 ใบ | ⚠️ ดู "ส่วนที่ทำต่างจากสเปค" ข้อ 2 |
| 10.2 รายละเอียดรูป + แผนที่ + กรอบใบหน้าพร้อมชื่อ | ✅ |
| 10.3 ข้อความยินยอม, ปุ่มอัปโหลดแทน, แยก 2 กลุ่ม, ปุ่มรายงานผิด, ปุ่มโหลดทั้งหมด | ✅ |
| 10.4 ปุ่มเลือก, shift+click, แถบล่าง, เตือนเกิน 500 MB, progress, ข้ามไฟล์ที่พัง | ✅ |
| 10.5 grid กลุ่ม, inline edit, แท็บ, merge, เรียงตาม cluster_distance, "ไม่ใช่คนนี้", ถังยังไม่จัดกลุ่ม | ✅ |

---

## 11. ข้อจำกัดทางเทคนิค — จัดการยังไง

| ข้อ | วิธีรับมือในโค้ด |
|---|---|
| 11.1 Drive hotlink ไม่ได้ | thumbnail อยู่ Supabase Storage, ต้นฉบับผ่าน `/api/img/[photoId]` ที่ทำ auth check |
| 11.2 body 4.5 MB | ต้นฉบับอัปตรงเข้า Drive ไม่ผ่าน Vercel |
| 11.2 timeout | job queue หยิบครั้งละ 8 งาน (`JOB_BATCH`) |
| 11.2 ไม่มี background worker | Vercel Cron ตาม `vercel.json` |
| 11.3 face-api.js ตายแล้ว | ใช้ `@vladmandic/face-api` ตามที่แนะนำ |
| 11.4 รูป sync ไม่มีเบราว์เซอร์ | ทางเลือก (ก) — หน้า `/admin/index` |
| 11.5 bandwidth | โควตา/ลิงก์/วัน, rate limit/IP, เพดาน 300 รูป/ครั้ง, dashboard |
| 11.6 File System Access API | `detectZipCapability()` ตรวจแล้วปรับเพดานอัตโนมัติ + อธิบายเหตุผลให้ผู้ใช้ |
| 11.7 กลุ่มขยะ | กรอง `detect_score >= 0.9` และ bbox กว้าง ≥ 5% ที่ต้นทาง |
| 11.7 over/under-merge | threshold 0.42 + ปุ่ม merge/split |
| 11.7 Cron Hobby วันละ 2 ครั้ง | เรียก `cluster_assign` ตอนอัปโหลดเสร็จโดยตรง ไม่รอ cron |

---

## 12. Non-Functional

### 12.2 PDPA — ทำครบทุกข้อ

| ข้อกำหนด | อยู่ที่ไหน |
|---|---|
| ข้อความยินยอมก่อนเปิดกล้อง | `components/face-search.tsx` |
| ไม่เก็บภาพเซลฟี | ทิ้ง canvas ทันทีหลังสร้าง descriptor |
| Owner ลบใบหน้าทั้งอัลบั้มได้ในคลิกเดียว | `album-settings.tsx` → `api/albums/[id]/faces` |
| ปุ่ม "ลบใบหน้าของฉัน" | `forget-person-button.tsx` → `api/persons` |
| descriptor ไม่ expose ตรงจาก client | ไม่มี RLS policy บน `faces` |
| log ดาวน์โหลดเก็บ hash IP + ลบหลัง 90 วัน | `signing.ts:hashIp`, `purgeOldDownloadEvents` |
| clustering เปิดเป็นรายอัลบั้ม | `albums.clustering_enabled` |
| หน้าอัลบั้มที่เปิด clustering แจ้งผู้เข้าชม | `album-view.tsx` |
| ช่องทางขอให้ลบกลุ่มของตน | ข้อความบนหน้าอัลบั้ม + ปุ่มของ Owner |
| ชื่อไม่แสดงต่อ Guest เว้นแต่เปิด | `albums.show_names_to_guests` → `access.canSeeNames` |

### 12.3 ความปลอดภัย

| ข้อกำหนด | สถานะ |
|---|---|
| Share token 21 ตัวอักษร | ✅ nanoid(21) |
| ตรวจ token ฝั่ง server ทุกครั้ง | ✅ `src/lib/access.ts` เป็นจุดเดียวที่ตัดสิน |
| Rate limit `/api/face/search` | ✅ 20 ครั้ง/นาที/IP — ⚠️ ดูข้อ 6 ด้านล่าง |
| Service role key ฝั่ง server เท่านั้น | ✅ ทุกไฟล์ที่แตะมี `import 'server-only'` |
| Google refresh token เข้ารหัสใน DB | ⚠️ ดูข้อ 5 ด้านล่าง |

---

## ส่วนที่ทำต่างจากสเปค

เขียนไว้ตรง ๆ เพื่อให้รู้ว่าต้องตัดสินใจอะไรต่อ

**1. shadcn/ui → เขียน UI primitive เอง**
`src/components/ui/index.tsx` มี Button/Input/Select/Card/Badge/Notice/ProgressBar
ที่หน้าตาและ API เหมือนกัน แต่ไม่ต้องพึ่ง Radix + CLI scaffolding
ถ้าอยากใช้ shadcn จริงในภายหลัง แทนที่ไฟล์นี้ไฟล์เดียวจบ

**2. ยังไม่ได้ทำ virtualization เมื่อเกิน 500 ใบ**
ตอนนี้ใช้ infinite scroll ครั้งละ 60 ใบ + `loading="lazy"` ซึ่งได้ผลด้าน bandwidth
และเวลาโหลดตามเป้าหมาย แต่ถ้าผู้ใช้เลื่อนลงไปเรื่อย ๆ จนสะสมเกิน ~1,000 ใบ
จำนวน DOM node จะเริ่มหน่วงบนมือถือรุ่นเก่า
วิธีแก้เมื่อถึงจุดนั้นคือใส่ `react-photo-album/scroll` หรือ windowing ทับบน masonry

**3. ถังยังไม่จัดกลุ่มใช้ dropdown แทนการลาก**
สเปคเขียนว่า "ให้ลากเข้ากลุ่มด้วยมือได้" — โค้ดนี้ใช้เมนู "ย้ายไปกลุ่ม…" ใต้รูปแทน
ทำงานเหมือนกันแต่ใช้บนมือถือได้และเข้าถึงด้วยคีย์บอร์ดได้ ซึ่ง drag-and-drop ทำไม่ได้

**4. Full rebuild ใช้ connected components อย่างเดียว**
สเปคเขียนไว้ว่าถ้าเจอปัญหา over-merge ให้เปลี่ยนไป Chinese Whispers หรือ HDBSCAN
ยังไม่ได้ทำเพราะยังไม่มีข้อมูลจริงมาวัดว่าจำเป็นไหม
โครงสร้างใน `rebuildClusters()` แยกขั้นตอนสร้างกราฟกับขั้นตอนแบ่งกลุ่มออกจากกันแล้ว
จึงเปลี่ยนเฉพาะส่วนหลังได้โดยไม่ต้องรื้อ

**5. Google refresh token อ่านจาก env ไม่ได้เข้ารหัสเก็บใน DB**
เป็นไปตามสมมติฐานของสเปคเองว่าใช้ **Drive บัญชีเดียว** (คำถามค้างข้อ 1 ใน §14)
ถ้าตัดสินใจให้ Member เก็บใน Drive ตัวเอง ต้องเพิ่มตารางเก็บ token รายผู้ใช้แบบเข้ารหัส

**6. Rate limit ของ `/api/face/search` เก็บในหน่วยความจำ**
`src/lib/quota.ts` ใช้ Map ในโปรเซส บน Vercel ที่มีหลาย instance ผู้ใช้คนเดียว
อาจได้โควตาเกิน 20 ครั้ง/นาทีถ้า request กระจายไปคนละ instance
ส่วน **rate limit และโควตาของการดาวน์โหลดนับจากตาราง `download_events` ใน DB**
จึงแม่นยำข้ามทุก instance — ซึ่งเป็นด้านที่มีต้นทุนเป็นเงินจริง
ถ้าต้องการความเข้มงวดกับ face search ด้วย ให้ย้ายไป Upstash Redis หรือเก็บลง Postgres

**7. โหมดทดลอง (เพิ่มจากสเปค)**
สเปคไม่ได้พูดถึง แต่เพิ่มเข้ามาเพื่อให้ `npm run dev` ใช้งานได้ทันทีโดยไม่ต้องมี
Supabase/Drive — `src/lib/db/local.ts` และ fallback ใน `src/lib/storage/index.ts`
ทั้งสองไฟล์ implement interface เดียวกับตัวจริง (`src/lib/db/repo.ts`)
จึงสลับได้ด้วย env ไม่ต้องแก้โค้ดที่เรียกใช้

**8. โมเดลตรวจจับใบหน้า: ใช้ SSD MobileNet ไม่ใช่ Tiny**
เกณฑ์ `detect_score >= 0.9` ใน §11.7 อยู่ในสเกลของ SSD MobileNet
ส่วน TinyFaceDetector ให้คะแนนต่ำกว่านั้นเป็นปกติ ใช้เกณฑ์เดียวกันจะกรองใบหน้าทิ้งหมด
โค้ดจึงใช้ `ssdMobilenetv1` + `faceLandmark68Net` สำหรับสร้าง descriptor ทุกที่
และใช้ `tinyFaceDetector` เฉพาะวาดกรอบสด ๆ บน preview กล้อง ซึ่งต้องการความเร็ว
และผลของมันไม่เคยถูกบันทึกลงฐานข้อมูล

---

## เทียบกับ Roadmap ในสเปค

| Phase | สถานะ |
|---|---|
| Phase 1 — โครงหลัก | ✅ ครบ |
| Phase 2 — Metadata & Sharing (รวม ZIP + โควตา) | ✅ ครบ |
| Phase 3 — Face Search | ✅ ครบ |
| Phase 4 — Clustering & People | ✅ ครบเรื่องโค้ด |
| Phase 5 — ขัดเกลา | ✅ dashboard + เอกสาร · ⚠️ deploy production ต้องทำเอง |

**สิ่งที่ Roadmap ระบุแต่โค้ดทำแทนไม่ได้** — ต้องใช้รูปจริงของคุณ:

- Phase 4 ข้อแรก: *สร้าง labeled test set ~300 รูป เพื่อวัดผลก่อนเขียนโค้ดจริง*
- เกณฑ์ผ่าน Phase 3: recall ≥ 80%
- เกณฑ์ผ่าน Phase 4: precision ≥ 90%

ค่า threshold ทุกตัวอยู่ใน `src/lib/constants.ts` ไฟล์เดียว
วิธีวัดและปรับอยู่ในหัวข้อ 3.3 ของ [`USER-GUIDE.md`](USER-GUIDE.md)

---

## คำถามค้างใน §14 ที่ยังต้องตัดสินใจ

โค้ดนี้เลือกทางไว้ให้แล้วบางข้อ ที่เหลือยังเปิดอยู่:

| # | คำถาม | โค้ดนี้เลือกอะไรไว้ |
|---|---|---|
| 1 | Drive บัญชีเดียวหรือรายคน | **บัญชีเดียว** ตามสมมติฐานของสเปค |
| 2 | โควตา Drive เหลือเท่าไร | ยังไม่รู้ — ต้องเช็คเอง |
| 3 | OAuth verification | รองรับทั้ง Testing mode และ production (ดู `SETUP.md`) |
| 4 | ค่าใช้จ่ายรับได้แค่ไหน | มี dashboard ให้ดูก่อนบิลมา ที่ `/admin/bandwidth` |
| 5 | Timeline | — |
| 6 | รูปที่ไม่มี EXIF | **แสดงว่า "ไม่มีข้อมูล"** พร้อมอธิบายสาเหตุ ยังไม่มีให้กรอกเอง |
| 7 | คนโหลด ZIP พร้อมกันกี่คน | มีโควตาต่อลิงก์คุมไว้ แต่ถ้าเป็นงาน 50-100 คน ควรคุยเรื่อง R2 ก่อน |
| 8 | ขนาดไฟล์ต้นฉบับเฉลี่ย | ระบบใช้ `size_bytes` จริงคำนวณ ไม่ได้เดา |
| 9 | Guest เห็นชื่อคนที่ tag ไหม | **ปิดไว้เป็นค่าเริ่มต้น** เปิดได้รายอัลบั้ม |
