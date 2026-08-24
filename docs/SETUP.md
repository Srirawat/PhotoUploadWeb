# การติดตั้งและตั้งค่า

เอกสารนี้พาไปจาก "รันในเครื่อง" → "ขึ้น production จริง"

---

## ขั้นที่ 0 — รันในเครื่องแบบไม่ต้องตั้งค่าอะไรเลย

```bash
npm install     # postinstall จะคัดลอกโมเดลใบหน้าไป public/models ให้เอง
npm run dev
```

เปิด http://localhost:3000 → `/login` → กด **"เข้าใช้เป็น Owner"**

ตอนนี้ระบบอยู่ใน **โหมดทดลอง**:

| ของจริง | โหมดทดลองใช้แทนด้วย |
|---|---|
| Supabase Postgres | `.data/db.json` |
| Supabase Storage | `.data/thumbs/` |
| Google Drive | `.data/files/` |
| Supabase Auth (Google) | cookie ที่เซ็นไว้ + ปุ่มบนหน้า `/login` |
| pgvector HNSW | เทียบเวกเตอร์แบบ brute force ใน JS |

ฟีเจอร์ทำงานครบเหมือนกันทุกอย่าง เหมาะกับการลองใช้และพัฒนา
ข้อจำกัดคือประสิทธิภาพการค้นหาจะตกเมื่อใบหน้าเกินหลักพัน และไม่มีการทำ concurrency จริง

ลบ `.data/` ทิ้งเมื่อไรก็เริ่มใหม่จากศูนย์

---

## ขั้นที่ 1 — ต่อ Supabase

### 1.1 สร้างโปรเจกต์

1. สร้างโปรเจกต์ใหม่ที่ [supabase.com](https://supabase.com)
2. เมนู **SQL Editor** → วางเนื้อหาทั้งไฟล์ `supabase/migrations/0001_init.sql` → Run

   ไฟล์นี้สร้างตารางทั้งหมด, เปิด extension `vector`, สร้างดัชนี HNSW,
   สร้างฟังก์ชัน RPC สำหรับค้นหาเวกเตอร์ และตั้ง Row Level Security

3. เมนู **Storage** → สร้าง bucket ชื่อ `thumbnails` แบบ **private**

### 1.2 เปิดล็อกอินด้วย Google

1. [Google Cloud Console](https://console.cloud.google.com) → **APIs & Services → Credentials**
   → Create Credentials → **OAuth client ID** → Web application
2. ใส่ Authorized redirect URI ตามที่ Supabase บอกไว้ในหน้า
   **Authentication → Providers → Google** (รูปแบบ `https://<project>.supabase.co/auth/v1/callback`)
3. เอา Client ID / Client Secret ไปใส่ในหน้า Providers ของ Supabase แล้วเปิดใช้งาน

> **ใช้กันในกลุ่มเล็ก (< 100 คน)** ตั้ง OAuth consent screen เป็น **Testing mode** ได้เลย
> ไม่ต้องผ่านการรีวิวของ Google แต่ต้องเพิ่มอีเมลผู้ใช้เข้า test user list ทีละคน

### 1.3 ใส่ค่า env

คัดลอก `.env.example` เป็น `.env.local` แล้วเติม:

```bash
APP_SECRET=$(openssl rand -base64 32)

NEXT_PUBLIC_SUPABASE_URL=https://xxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...          # Settings → API → anon public
SUPABASE_SERVICE_ROLE_KEY=eyJ...              # Settings → API → service_role (ห้ามหลุด)
SUPABASE_STORAGE_BUCKET=thumbnails

OWNER_EMAILS=srirawat.pan@gmail.com           # ใครได้สิทธิ์ Owner
```

ครบ 3 ค่าของ Supabase เมื่อไร ระบบจะออกจากโหมดทดลองทันที (ป้ายเหลืองบนแถบบนจะหายไป)

> `SUPABASE_SERVICE_ROLE_KEY` ข้าม RLS ได้ทั้งหมด **ห้ามใส่ในตัวแปรที่ขึ้นต้นด้วย
> `NEXT_PUBLIC_`** และห้าม commit ลง git เด็ดขาด

---

## ขั้นที่ 2 — ต่อ Google Drive

### 2.1 เปิด API และสร้าง credential

1. Google Cloud Console → **APIs & Services → Library** → เปิด **Google Drive API**
2. สร้าง OAuth client ID อีกตัว (หรือใช้ตัวเดิม) แบบ **Web application**
   ใส่ redirect URI เป็น `https://developers.google.com/oauthplayground`

### 2.2 ขอ refresh token

1. เปิด [OAuth 2.0 Playground](https://developers.google.com/oauthplayground)
2. กดรูปเฟือง → ติ๊ก **Use your own OAuth credentials** → ใส่ Client ID / Secret
3. เลือก scope `https://www.googleapis.com/auth/drive` → **Authorize APIs**
4. **Exchange authorization code for tokens** → คัดลอกค่า **Refresh token**

### 2.3 ใส่ค่า env

```bash
GOOGLE_CLIENT_ID=xxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxx
GOOGLE_REFRESH_TOKEN=1//xxxxx
DRIVE_ROOT_FOLDER_ID=1AbCdEf...    # โฟลเดอร์ปลายทางของรูปที่อัปผ่านเว็บ
```

หา folder ID ได้จาก URL ของโฟลเดอร์ใน Drive:
`https://drive.google.com/drive/folders/`**`1AbCdEf...`**

> โค้ดนี้เขียนตามสมมติฐานของสเปคว่าใช้ **Drive ของบัญชีเดียว (Owner)** เก็บทุกรูป
> ถ้าต้องการให้ Member แต่ละคนเก็บใน Drive ตัวเอง ต้องเปลี่ยนจาก refresh token ตัวเดียว
> ไปเป็นเก็บ token รายผู้ใช้แบบเข้ารหัสใน DB ซึ่งเป็นงานเพิ่มพอสมควร

---

## ขั้นที่ 3 — Deploy ขึ้น Vercel

1. push โค้ดขึ้น GitHub แล้ว import repo ใน Vercel
2. ใส่ environment variables ทั้งหมดจาก `.env.local` ในหน้า **Settings → Environment Variables**
   เพิ่ม 2 ตัวนี้ด้วย:
   ```
   NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
   CRON_SECRET=<openssl rand -base64 32>
   ```
3. Deploy — build จะรัน `npm run setup` ให้เองผ่าน `prebuild` จึงมีโมเดลใบหน้าครบ

### Cron

`vercel.json` ตั้งไว้แล้ว 2 งาน วันละครั้ง (ไม่ชนเพดานของ Hobby plan):

| path | เวลา (UTC) | ทำอะไร |
|---|---|---|
| `/api/sync/trigger` | 20:00 (03:00 ไทย) | สแกนโฟลเดอร์ Drive หาไฟล์ใหม่เข้าคิว |
| `/api/jobs/process` | 21:00 (04:00 ไทย) | เดินคิวงาน + ลบ log ดาวน์โหลดที่เกิน 90 วัน |

**อยู่ Pro แล้วอยากยิงถี่ขึ้น** แก้ `schedule` เป็น `0 */2 * * *` ได้เลย
และเพิ่มงาน rebuild รายสัปดาห์:

```json
{ "path": "/api/clusters/rebuild?ownerId=<uuid ของ owner>", "schedule": "0 19 * * 0" }
```

> **การจัดกลุ่มใบหน้าไม่ได้รอ cron** — ระบบเรียก `cluster_assign` ทันทีที่อัปโหลดเสร็จ
> ตามคำแนะนำในข้อ 11.7 ของสเปค cron มีไว้สำหรับ full rebuild เท่านั้น

---

## ขั้นที่ 4 — ตรวจว่าทุกอย่างต่อติด

ไล่ตามนี้ทีละข้อ:

1. เปิดหน้าแรก — **ป้าย "โหมดทดลอง" ต้องหายไป**
2. `/login` → ปุ่มต้องเป็น **"เข้าสู่ระบบด้วย Google"** ไม่ใช่ปุ่มโหมดทดลอง
3. ล็อกอินด้วยอีเมลที่อยู่ใน `OWNER_EMAILS` — ต้องเห็นเมนู "ผู้ดูแล"
4. สร้างอัลบั้ม → อัปโหลดรูป 1 ใบ → ต้องเห็นรูปโผล่ในแกลเลอรี
5. เปิด Google Drive — ต้องเห็นไฟล์นั้นอยู่ในโฟลเดอร์จริง
6. เปิด Supabase → Table Editor → `photos` — ต้องเห็นแถวพร้อม EXIF
7. `/find` → อัปโหลดรูปหน้าตัวเอง → ต้องเจอรูปที่เพิ่งอัป
8. สร้างลิงก์แชร์ → เปิดในหน้าต่างไม่ระบุตัวตน → ต้องดูได้และโหลด ZIP ได้

---

## แก้ปัญหาที่พบบ่อย

| อาการ | สาเหตุที่น่าจะเป็น | ทางแก้ |
|---|---|---|
| "โหลดโมเดลใบหน้าไม่สำเร็จ" | ไม่มีไฟล์ใน `public/models` | `npm run setup` |
| "Drive resumable init failed: 401" | refresh token หมดอายุหรือผิด | ขอใหม่ตามขั้นที่ 2.2 |
| "Drive resumable init failed: 403" | ยังไม่ได้เปิด Google Drive API | เปิดใน API Library |
| อัปโหลดสำเร็จแต่รูปไม่ขึ้น | bucket `thumbnails` ยังไม่ถูกสร้าง | สร้าง bucket แล้วอัปใหม่ |
| `relation "faces" does not exist` | ยังไม่ได้รัน migration | รัน `0001_init.sql` |
| `type "vector" does not exist` | extension ยังไม่เปิด | `create extension vector;` |
| ล็อกอินแล้วไม่ได้สิทธิ์ Owner | อีเมลไม่อยู่ใน `OWNER_EMAILS` | เพิ่มแล้ว redeploy และล็อกอินใหม่ |
| ค้นหาใบหน้าช้ามาก | ดัชนี HNSW ไม่ถูกสร้าง | ตรวจว่า `faces_descriptor_idx` มีอยู่จริง |
| รูปที่ sync มาค้างที่ "รอตรวจใบหน้า" | ยังไม่ได้ประมวลผลใบหน้า | เปิด `/admin/index` แล้วกดเริ่ม |

---

## หมายเหตุด้านความปลอดภัย

- `SUPABASE_SERVICE_ROLE_KEY` และ `GOOGLE_REFRESH_TOKEN` ถูกใช้ฝั่ง server เท่านั้น
  โค้ดที่แตะค่าพวกนี้มี `import 'server-only'` กำกับไว้ทุกไฟล์
- ตาราง `faces` และ `face_clusters` **ไม่มี RLS policy ให้เลย** แปลว่า client
  ที่ถือ anon key อ่านไม่ได้ทั้งตาราง เข้าถึงได้เฉพาะผ่าน RPC ที่คืนแค่ `photo_id`
  กับระยะห่าง ไม่คืนตัวเวกเตอร์ออกไป
- URL ของไฟล์ต้นฉบับใน ZIP manifest ถูกเซ็นด้วย HMAC และหมดอายุใน 30 นาที
- log การดาวน์โหลดเก็บ **hash ของ IP** ไม่เก็บ IP ดิบ และถูกลบอัตโนมัติหลัง 90 วัน
- สเปคระบุให้เก็บ Google refresh token แบบเข้ารหัสใน DB — เวอร์ชันนี้ยังอ่านจาก env
  ตามสมมติฐาน "Drive บัญชีเดียว" ถ้าจะรองรับหลายบัญชีต้องทำส่วนนี้เพิ่ม
