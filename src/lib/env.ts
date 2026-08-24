/**
 * รวมการอ่าน environment variable ไว้ที่เดียว
 *
 * แอปทำงานได้ 2 โหมด:
 *  - `demo`  : ไม่ตั้งค่า Supabase/Drive เลย → เก็บข้อมูลลงไฟล์ใน .data/ ใช้ลองเล่น/พัฒนา
 *  - `cloud` : ตั้งค่า Supabase (+Google Drive) → ใช้ Postgres + pgvector + Drive จริงตามสเปค
 */

function str(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== '' ? v.trim() : undefined;
}

const supabaseUrl = str('NEXT_PUBLIC_SUPABASE_URL');
const supabaseAnonKey = str('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const supabaseServiceKey = str('SUPABASE_SERVICE_ROLE_KEY');

export const env = {
  appUrl: str('NEXT_PUBLIC_APP_URL') ?? 'http://localhost:3000',
  appSecret: str('APP_SECRET') ?? 'dev-only-insecure-secret-change-me',

  supabaseUrl,
  supabaseAnonKey,
  supabaseServiceKey,
  supabaseBucket: str('SUPABASE_STORAGE_BUCKET') ?? 'thumbnails',

  googleClientId: str('GOOGLE_CLIENT_ID'),
  googleClientSecret: str('GOOGLE_CLIENT_SECRET'),
  googleRefreshToken: str('GOOGLE_REFRESH_TOKEN'),
  driveRootFolderId: str('DRIVE_ROOT_FOLDER_ID'),

  cronSecret: str('CRON_SECRET'),

  /** อีเมลที่ให้สิทธิ์ owner (คั่นด้วย comma) */
  ownerEmails: (str('OWNER_EMAILS') ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
} as const;

/** true = ยังไม่ได้ต่อ Supabase → ใช้ที่เก็บข้อมูลบนไฟล์ */
export const IS_DEMO = !(supabaseUrl && supabaseAnonKey && supabaseServiceKey);

/** true = ต่อ Google Drive ครบแล้ว (ไม่ครบจะ fallback ไปเก็บไฟล์ในเครื่อง) */
export const HAS_DRIVE = Boolean(
  env.googleClientId && env.googleClientSecret && env.googleRefreshToken,
);
