import { NextResponse, type NextRequest } from 'next/server';
import { env, IS_DEMO } from '@/lib/env';

/** แลก OAuth code เป็น session ของ Supabase Auth แล้วเด้งกลับหน้าแรก */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/';

  if (IS_DEMO || !code) return NextResponse.redirect(new URL('/login', url.origin));

  const response = NextResponse.redirect(new URL(next, url.origin));
  const { createServerClient } = await import('@supabase/ssr');
  const supabase = createServerClient(env.supabaseUrl!, env.supabaseAnonKey!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL('/login?error=oauth', url.origin));
  return response;
}
