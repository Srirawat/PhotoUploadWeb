import { NextResponse } from 'next/server';
import { IS_DEMO } from '@/lib/env';
import { db } from '@/lib/db';
import { SESSION_COOKIE, demoSessionCookie } from '@/lib/auth';
import { body, fail, route } from '@/lib/api';

/** ล็อกอินโหมด demo — มีเฉพาะตอนที่ยังไม่ได้ต่อ Supabase Auth */
export const POST = route(async (req: Request) => {
  if (!IS_DEMO) return fail(404, 'โหมดนี้ใช้ได้เฉพาะตอนยังไม่ได้ตั้งค่า Supabase');
  const { email, role } = await body<{ email?: string; role?: 'owner' | 'member' }>(req);
  const addr = (email ?? 'owner@demo.local').toLowerCase();

  const existing = await db().getProfileByEmail(addr);
  const profile =
    existing ??
    (await db().upsertProfile({
      id: crypto.randomUUID(),
      email: addr,
      display_name: addr.split('@')[0],
      role: role ?? 'owner',
    }));

  const res = NextResponse.json({ profile });
  res.cookies.set(SESSION_COOKIE, demoSessionCookie(profile), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
});
