import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/site-header';
import { getSessionUser } from '@/lib/auth';
import { IS_DEMO } from '@/lib/env';

export const metadata: Metadata = {
  title: 'Photo Vault — แกลเลอรีรูปภาพบน Google Drive',
  description:
    'เก็บรูปไว้บน Google Drive แล้วดูผ่านเว็บ พร้อม EXIF, แผนที่ GPS, แชร์ลิงก์, ดาวน์โหลด ZIP และค้นหารูปตัวเองด้วยใบหน้า',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafaf9' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0c0e' },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <SiteHeader
          user={user ? { email: user.email, role: user.role } : null}
          demoMode={IS_DEMO}
        />
        <main className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
