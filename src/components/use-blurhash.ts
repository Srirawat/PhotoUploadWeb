'use client';

import { useEffect, useState } from 'react';
import { blurhashToDataUrl } from '@/lib/image-client';

const cache = new Map<string, string>();

/** ถอด blurhash เป็น data URL ครั้งเดียวต่อ hash แล้วแคชไว้ (§10.1) */
export function useBlurhash(hash: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(hash ? (cache.get(hash) ?? null) : null);

  useEffect(() => {
    if (!hash || cache.has(hash)) {
      setUrl(hash ? (cache.get(hash) ?? null) : null);
      return;
    }
    let alive = true;
    blurhashToDataUrl(hash).then((result) => {
      if (!result) return;
      cache.set(hash, result);
      if (alive) setUrl(result);
    });
    return () => {
      alive = false;
    };
  }, [hash]);

  return url;
}
