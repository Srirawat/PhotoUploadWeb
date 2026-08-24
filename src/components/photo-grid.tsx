'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MasonryPhotoAlbum, type Photo as AlbumPhoto } from 'react-photo-album';
import 'react-photo-album/masonry.css';
import Lightbox from 'yet-another-react-lightbox';
import 'yet-another-react-lightbox/styles.css';
import { Badge, Button, Spinner, cn } from '@/components/ui';
import { useBlurhash } from '@/components/use-blurhash';
import { DownloadBar } from '@/components/download-bar';
import { PhotoFilters, EMPTY_FILTERS, type Filters } from '@/components/photo-filters';
import type { Photo } from '@/lib/db/types';

interface Tile extends AlbumPhoto {
  photo: Photo;
}

/**
 * แกลเลอรีหลัก (§10.1 + §10.4)
 *  - masonry + lazy load + blurhash placeholder
 *  - โหมดเลือกรูป: ติ๊กมุมรูป, shift+click เลือกเป็นช่วง
 *  - infinite scroll ด้วย Intersection Observer
 */
export function PhotoGrid({
  initialPhotos,
  total,
  albumId,
  albumTitle,
  shareToken,
  canDownload,
  facets,
  showFilters = true,
  showFindMe = true,
}: {
  initialPhotos: Photo[];
  total: number;
  albumId?: string | null;
  albumTitle: string;
  shareToken?: string | null;
  canDownload: boolean;
  facets: { cameras: string[]; lenses: string[] };
  showFilters?: boolean;
  showFindMe?: boolean;
}) {
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initialPhotos.length < total);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lightboxAt, setLightboxAt] = useState<number | null>(null);
  const lastClicked = useRef<number | null>(null);
  const sentinel = useRef<HTMLDivElement | null>(null);

  const query = useCallback(
    (nextPage: number) => {
      const params = new URLSearchParams({ page: String(nextPage) });
      if (albumId) params.set('albumId', albumId);
      if (shareToken) params.set('token', shareToken);
      if (filters.camera) params.set('camera', filters.camera);
      if (filters.lens) params.set('lens', filters.lens);
      if (filters.from) params.set('from', new Date(filters.from).toISOString());
      if (filters.to) params.set('to', `${filters.to}T23:59:59.999Z`);
      return `/api/photos?${params}`;
    },
    [albumId, shareToken, filters],
  );

  // ฟิลเตอร์เปลี่ยน → โหลดหน้าแรกใหม่
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(query(0))
      .then((r) => r.json())
      .then((d: { items: Photo[]; hasMore: boolean }) => {
        if (!alive) return;
        setPhotos(d.items ?? []);
        setHasMore(Boolean(d.hasMore));
        setPage(0);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [query]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const res = await fetch(query(page + 1));
      const data = (await res.json()) as { items: Photo[]; hasMore: boolean };
      setPhotos((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...(data.items ?? []).filter((p) => !seen.has(p.id))];
      });
      setHasMore(Boolean(data.hasMore));
      setPage((p) => p + 1);
    } finally {
      setLoading(false);
    }
  }, [hasMore, loading, page, query]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => entries[0].isIntersecting && loadMore(),
      { rootMargin: '600px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [loadMore]);

  const tiles = useMemo<Tile[]>(
    () =>
      photos.map((p) => ({
        key: p.id,
        src: imgUrl(p.id, shareToken),
        width: p.width ?? 1600,
        height: p.height ?? 1067,
        alt: p.filename,
        photo: p,
      })),
    [photos, shareToken],
  );

  function toggle(index: number, shiftKey: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      const range =
        shiftKey && lastClicked.current !== null
          ? rangeBetween(lastClicked.current, index)
          : [index];
      const turningOn = !next.has(photos[index].id);
      for (const i of range) {
        const id = photos[i]?.id;
        if (!id) continue;
        if (turningOn) next.add(id);
        else next.delete(id);
      }
      lastClicked.current = index;
      return next;
    });
  }

  const selectedPhotos = photos.filter((p) => selected.has(p.id));

  return (
    <div className={cn('flex flex-col gap-4', selecting && selected.size > 0 && 'pb-40')}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">
          {photos.length} จาก {total} รูป
        </p>
        <div className="ml-auto flex items-center gap-2">
          {showFindMe && (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                router.push(
                  `/find?${new URLSearchParams({
                    ...(albumId ? { albumId } : {}),
                    ...(shareToken ? { token: shareToken } : {}),
                  })}`,
                )
              }
            >
              🔎 หารูปของฉัน
            </Button>
          )}
          {canDownload && (
            <Button
              variant={selecting ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setSelecting((s) => !s);
                setSelected(new Set());
              }}
            >
              {selecting ? 'ออกจากโหมดเลือก' : 'เลือก'}
            </Button>
          )}
        </div>
      </div>

      {showFilters && (
        <PhotoFilters value={filters} onChange={setFilters} facets={facets} />
      )}

      {tiles.length === 0 && !loading ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-16 text-center text-sm text-muted">
          ไม่มีรูปที่ตรงกับเงื่อนไข
        </p>
      ) : (
        <MasonryPhotoAlbum
          photos={tiles}
          columns={(width) => (width < 480 ? 2 : width < 900 ? 3 : width < 1300 ? 4 : 5)}
          spacing={8}
          onClick={({ index, event }) => {
            if (selecting) {
              event?.preventDefault();
              toggle(index, Boolean((event as unknown as MouseEvent)?.shiftKey));
            } else {
              setLightboxAt(index);
            }
          }}
          render={{
            image: (props, { photo }) => (
              <Tile
                src={props.src as string}
                alt={photo.alt ?? ''}
                blurhash={(photo as Tile).photo.blurhash}
              />
            ),
            extras: (_, { photo, index }) => (
              <TileOverlay
                photo={(photo as Tile).photo}
                selecting={selecting}
                selected={selected.has((photo as Tile).photo.id)}
                onToggle={(shift) => toggle(index, shift)}
                shareToken={shareToken}
              />
            ),
          }}
        />
      )}

      <div ref={sentinel} className="flex justify-center py-6">
        {loading && <Spinner className="text-muted" />}
        {!hasMore && photos.length > 0 && (
          <span className="text-xs text-muted">— หมดแล้ว —</span>
        )}
      </div>

      {lightboxAt !== null && (
        <Lightbox
          open
          index={lightboxAt}
          close={() => setLightboxAt(null)}
          slides={tiles.map((t) => ({
            src: t.src,
            alt: t.alt,
            width: t.width,
            height: t.height,
          }))}
        />
      )}

      {selecting && selected.size > 0 && (
        <DownloadBar
          selected={selectedPhotos}
          albumTitle={albumTitle}
          albumId={albumId}
          shareToken={shareToken}
          totalInView={photos.length}
          onClear={() => setSelected(new Set())}
          onSelectAll={() => setSelected(new Set(photos.map((p) => p.id)))}
        />
      )}
    </div>
  );
}

function Tile({
  src,
  alt,
  blurhash,
}: {
  src: string;
  alt: string;
  blurhash: string | null;
}) {
  const placeholder = useBlurhash(blurhash);
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className="photo-tile relative h-full w-full overflow-hidden rounded-lg bg-border/60"
      style={
        placeholder && !loaded
          ? { backgroundImage: `url(${placeholder})`, backgroundSize: 'cover' }
          : undefined
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={cn(
          'h-full w-full object-cover transition-opacity duration-300',
          loaded ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}

function TileOverlay({
  photo,
  selecting,
  selected,
  onToggle,
  shareToken,
}: {
  photo: Photo;
  selecting: boolean;
  selected: boolean;
  onToggle: (shift: boolean) => void;
  shareToken?: string | null;
}) {
  return (
    <>
      {selecting && (
        <button
          type="button"
          aria-label={selected ? 'เอาออกจากรายการที่เลือก' : 'เลือกรูปนี้'}
          aria-pressed={selected}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggle(e.shiftKey);
          }}
          className={cn(
            'absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border-2 text-xs font-bold transition-colors',
            selected
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-white/80 bg-black/25 text-transparent',
          )}
        >
          ✓
        </button>
      )}
      {selected && (
        <span className="pointer-events-none absolute inset-0 rounded-lg ring-4 ring-inset ring-accent" />
      )}
      {!selecting && (
        <a
          href={`/p/${photo.id}${shareToken ? `?token=${shareToken}` : ''}`}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 right-2 rounded-md bg-black/55 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity hover:opacity-100 focus:opacity-100 group-hover:opacity-100"
        >
          รายละเอียด
        </a>
      )}
      {photo.face_count > 0 && !selecting && (
        <span className="pointer-events-none absolute left-2 top-2 opacity-0 transition-opacity">
          <Badge tone="accent">{photo.face_count} หน้า</Badge>
        </span>
      )}
    </>
  );
}

export function imgUrl(photoId: string, shareToken?: string | null, full = false): string {
  const params = new URLSearchParams();
  if (full) params.set('full', '1');
  if (shareToken) params.set('token', shareToken);
  const qs = params.toString();
  return `/api/img/${photoId}${qs ? `?${qs}` : ''}`;
}

function rangeBetween(a: number, b: number): number[] {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}
