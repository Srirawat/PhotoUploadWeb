# Photo Vault

เว็บแกลเลอรีรูปภาพที่ใช้ **Google Drive เป็นที่เก็บไฟล์จริง** และใช้เว็บเป็นหน้าแสดงผล
พร้อม EXIF, แผนที่ GPS, ลิงก์แชร์, ดาวน์โหลด ZIP และ **ค้นหารูปตัวเองด้วยใบหน้า**

สร้างตามสเปค `20260816_photogalleryfacesearchspec.md` v0.2

---

## เริ่มใช้ใน 3 คำสั่ง

```bash
npm install      # คัดลอกโมเดลใบหน้าไปที่ public/models ให้อัตโนมัติ
npm run dev
# เปิด http://localhost:3000 → /login → "เข้าใช้เป็น Owner"
```

ยังไม่ต้องมี Supabase หรือ Google Drive — ระบบจะรันใน **โหมดทดลอง** โดยเก็บ
ข้อมูลลง `.data/db.json` และเก็บไฟล์รูปลง `.data/files/` ให้ลองใช้ได้ครบทุกฟีเจอร์

พร้อมใช้ของจริงเมื่อไร ทำตาม [`docs/SETUP.md`](docs/SETUP.md) — ใส่ค่า env ครบแล้ว
ระบบจะสลับไปใช้ Supabase + pgvector + Drive เองโดยไม่ต้องแก้โค้ด

📖 **วิธีใช้งานทีละหน้าจอ อยู่ที่ [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md)**

---

## สิ่งที่มีในนี้

| ความสามารถ | สถานะ |
|---|---|
| อัปโหลดผ่านเว็บ → Drive (resumable, ไม่ผ่าน Vercel) | ✅ |
| Sync จากโฟลเดอร์ Drive ผ่าน job queue | ✅ |
| สกัด EXIF ครบทุก field + แผนที่ GPS | ✅ |
| แกลเลอรี masonry + blurhash + infinite scroll | ✅ |
| ฟิลเตอร์ตามวันที่ / กล้อง / เลนส์ | ✅ |
| ลิงก์แชร์ (หมดอายุ / เพิกถอน / โควตา) | ✅ |
| Face indexing ในเบราว์เซอร์ (รูปหน้าไม่ออกจากเครื่อง) | ✅ |
| Face Search ด้วยกล้องหรืออัปโหลดรูป | ✅ |
| Face clustering อัตโนมัติ + หน้ารีวิว/merge/split | ✅ |
| People tag + หน้ารายบุคคล | ✅ |
| ดาวน์โหลด ZIP แบบ streaming + เพดานตามเบราว์เซอร์ | ✅ |
| โควตา / rate limit / dashboard แบนด์วิดท์ | ✅ |
| เครื่องมือ PDPA (ยินยอม, ลบใบหน้า, ซ่อนชื่อจาก Guest) | ✅ |

รายละเอียดว่าข้อไหนในสเปคไปอยู่ตรงไหนในโค้ด และจุดที่ทำต่างจากสเปค
ดูที่ [`docs/SPEC-COVERAGE.md`](docs/SPEC-COVERAGE.md)

---

## โครงสร้างโค้ด

```
src/
├── app/
│   ├── page.tsx                 หน้าแรก — รายการอัลบั้ม
│   ├── a/[albumId]/             อัลบั้ม (เข้าด้วยสิทธิ์)
│   ├── s/[token]/               อัลบั้ม (เข้าด้วยลิงก์แชร์)
│   ├── p/[photoId]/             รายละเอียดรูป + EXIF + แผนที่
│   ├── find/                    Face Search
│   ├── people/                  บุคคลที่ tag ไว้
│   ├── admin/                   upload · sync · index · faces · bandwidth
│   └── api/                     route handlers ทั้งหมด
├── components/                  UI ทั้งหมด (client components)
└── lib/
    ├── db/                      ชั้นข้อมูล — repo.ts คือสัญญากลาง
    │   ├── local.ts             เก็บลงไฟล์ (โหมดทดลอง)
    │   └── supabase.ts          Postgres + pgvector (ของจริง)
    ├── storage/                 Drive + Supabase Storage + ที่เก็บในเครื่อง
    ├── face/                    client.ts (เบราว์เซอร์) · cluster.ts (server) · math.ts
    ├── access.ts                จุดเดียวที่ตัดสินสิทธิ์เข้าถึงอัลบั้ม
    ├── quota.ts                 โควตาดาวน์โหลด + rate limit
    ├── signing.ts               ลายเซ็น URL, hash IP, cookie
    └── constants.ts             ค่า threshold/เพดาน/นโยบายทั้งหมด
supabase/migrations/0001_init.sql   schema + RPC + RLS
```

**หลักการที่ยึดตลอดทั้งโค้ด**

- **Drive = ที่เก็บไฟล์ / Postgres = ดัชนี** — Drive query เงื่อนไขซับซ้อนไม่ได้ metadata จึง mirror ลง Postgres
- **Detect ที่เบราว์เซอร์ / Search ที่ฐานข้อมูล** — รูปหน้าไม่เคยออกจากเครื่องผู้ใช้ ส่งขึ้น server แค่เวกเตอร์ 128 มิติ
- **สิทธิ์ตัดสินฝั่ง server เสมอ** — share token ตรวจใน route handler ทุกครั้ง ไม่เคยเชื่อ client
- **`faces` / `face_clusters` อ่านตรงจาก client ไม่ได้** — ไม่มี RLS policy ให้เลย เข้าถึงผ่าน RPC/route handler เท่านั้น

---

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | รัน dev server |
| `npm run build` | build production (คัดลอกโมเดลให้อัตโนมัติ) |
| `npm run setup` | คัดลอกโมเดลใบหน้าไป `public/models` ใหม่ |
| `npm run typecheck` | ตรวจ TypeScript |

---

## ข้อจำกัดที่ต้องรู้ก่อนใช้จริง

สเปคข้อ 11 เขียนไว้ครบแล้ว และโค้ดนี้ทำตามทุกข้อ สรุปสั้น ๆ:

- **thumbnail 10,000 รูป ≈ 3 GB** เกิน free tier ของ Supabase Storage (1 GB) — ลดขนาดเหลือ 1200px หรือขึ้น Pro
- **Vercel Hobby จำกัด cron วันละ 2 ครั้ง** — `vercel.json` ตั้งไว้แบบไม่ชนเพดานแล้ว ถ้าขึ้น Pro ค่อยยิงถี่ขึ้น
- **bandwidth คือค่าใช้จ่ายที่บานที่สุด** — งานอีเวนต์เดียวทะลุ 100 GB ของ Hobby ได้ ดู `/admin/bandwidth` ก่อนแจกลิงก์
- **ความแม่นยำกับใบหน้าคนเอเชียต่ำกว่าที่โฆษณา** — ต้องทดสอบและปรับ threshold ใน `src/lib/constants.ts` กับคลังรูปจริง อย่าคาดหวังระดับ Google Photos
- **ข้อมูลใบหน้าเป็นข้อมูลชีวมิติตาม PDPA** — ต้องมีความยินยอมโดยชัดแจ้ง ถ้าใช้นอกกลุ่มเพื่อนควรปรึกษาผู้รู้
