'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Notice } from '@/components/ui';

export function LoginForm({ demoMode }: { demoMode: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('owner@demo.local');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function demoLogin(role: 'owner' | 'member') {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'เข้าสู่ระบบไม่สำเร็จ');
      router.refresh();
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  }

  async function googleLogin() {
    setBusy(true);
    setError(null);
    try {
      const { createBrowserClient } = await import('@supabase/ssr');
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      );
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          scopes: 'email profile',
        },
      });
      if (authError) throw authError;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เชื่อมต่อ Google ไม่สำเร็จ');
      setBusy(false);
    }
  }

  if (!demoMode) {
    return (
      <div className="flex flex-col gap-3">
        <Button size="lg" disabled={busy} onClick={googleLogin}>
          เข้าสู่ระบบด้วย Google
        </Button>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        อีเมล
        <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
      </label>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={() => demoLogin('owner')}>
          เข้าใช้เป็น Owner
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => demoLogin('member')}>
          เข้าใช้เป็น Member
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}
