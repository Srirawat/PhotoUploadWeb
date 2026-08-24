import 'server-only';
import { cookies } from 'next/headers';
import { IS_DEMO, env } from '@/lib/env';
import { readSignedSession, signSession } from '@/lib/signing';
import { db } from '@/lib/db';
import type { Profile } from '@/lib/db/types';

export const SESSION_COOKIE = 'pv_session';

/**
 * ผู้ใช้ที่ล็อกอินอยู่
 *  - โหมด cloud : อ่านจาก Supabase Auth (Google provider)
 *  - โหมด demo  : อ่านจาก cookie ที่เซ็นไว้ (ปุ่มบนหน้า /login)
 * คืน null ถ้าเป็น Guest
 */
export async function getSessionUser(): Promise<Profile | null> {
  const jar = await cookies();

  if (IS_DEMO) {
    const raw = readSignedSession(jar.get(SESSION_COOKIE)?.value);
    if (!raw) return null;
    const { id } = JSON.parse(raw) as { id: string };
    return db().getProfile(id);
  }

  const { createServerClient } = await import('@supabase/ssr');
  const supabase = createServerClient(env.supabaseUrl!, env.supabaseAnonKey!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: () => {
        /* server component อ่านอย่างเดียว */
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const email = user.email ?? '';
  const role = env.ownerEmails.includes(email.toLowerCase()) ? 'owner' : 'member';
  return db().upsertProfile({
    id: user.id,
    email,
    display_name: (user.user_metadata?.full_name as string) ?? null,
    role,
  });
}

export async function requireUser(): Promise<Profile> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, 'ต้องล็อกอินก่อน');
  return user;
}

export async function requireOwner(): Promise<Profile> {
  const user = await requireUser();
  if (user.role !== 'owner') throw new HttpError(403, 'ต้องเป็น Owner เท่านั้น');
  return user;
}

/** สร้าง cookie สำหรับโหมด demo */
export function demoSessionCookie(profile: Profile): string {
  return signSession(JSON.stringify({ id: profile.id, email: profile.email }));
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
