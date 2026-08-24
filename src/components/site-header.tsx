'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Badge, Button, cn } from '@/components/ui';

interface Props {
  user: { email: string; role: string } | null;
  demoMode: boolean;
}

const NAV = [
  { href: '/', label: 'อัลบั้ม' },
  { href: '/find', label: 'หารูปของฉัน' },
  { href: '/people', label: 'บุคคล', ownerOnly: true },
];

const ADMIN = [
  { href: '/admin/upload', label: 'อัปโหลด' },
  { href: '/admin/sync', label: 'ซิงก์' },
  { href: '/admin/index', label: 'ประมวลผลใบหน้า' },
  { href: '/admin/faces', label: 'กลุ่มใบหน้า' },
  { href: '/admin/bandwidth', label: 'แบนด์วิดท์' },
];

export function SiteHeader({ user, demoMode }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const isOwner = user?.role === 'owner';

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.refresh();
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span aria-hidden className="text-lg">🗄️</span>
          Photo Vault
        </Link>

        <nav className="flex items-center gap-1 text-sm">
          {NAV.filter((n) => !n.ownerOnly || isOwner).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                'rounded-lg px-3 py-1.5 transition-colors hover:bg-border/50',
                pathname === n.href && 'bg-border/60 font-medium',
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        {isOwner && (
          <nav className="flex flex-wrap items-center gap-1 text-sm text-muted">
            <span className="px-1 text-xs uppercase tracking-wide">ผู้ดูแล</span>
            {ADMIN.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 transition-colors hover:bg-border/50',
                  pathname.startsWith(n.href) && 'bg-border/60 font-medium text-fg',
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2 text-sm">
          {demoMode && <Badge tone="warn">โหมดทดลอง</Badge>}
          {user ? (
            <>
              <span className="hidden text-muted sm:inline">{user.email}</span>
              <Button variant="ghost" size="sm" onClick={logout}>
                ออกจากระบบ
              </Button>
            </>
          ) : (
            <Link href="/login">
              <Button size="sm">เข้าสู่ระบบ</Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
