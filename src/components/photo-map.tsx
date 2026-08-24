'use client';

import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * แผนที่จากพิกัด GPS ใน EXIF (§10.2)
 * ใช้ MapLibre + tile ฟรีของ Carto จึงไม่ต้องมี Google Maps API key
 */
export function PhotoMap({
  lat,
  lng,
  className,
}: {
  lat: number;
  lng: number;
  className?: string;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: { remove: () => void } | null = null;
    let cancelled = false;

    (async () => {
      try {
        const maplibre = await import('maplibre-gl');
        if (cancelled || !container.current) return;

        const instance = new maplibre.Map({
          container: container.current,
          style: {
            version: 8,
            sources: {
              carto: {
                type: 'raster',
                tiles: [
                  'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
                  'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
                ],
                tileSize: 256,
                attribution: '© OpenStreetMap contributors © CARTO',
              },
            },
            layers: [{ id: 'carto', type: 'raster', source: 'carto' }],
          },
          center: [lng, lat],
          zoom: 13,
          attributionControl: { compact: true },
        });
        instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        new maplibre.Marker({ color: '#0d9488' }).setLngLat([lng, lat]).addTo(instance);
        map = instance;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng]);

  if (failed) {
    return (
      <div className={className}>
        <p className="rounded-xl border border-border p-4 text-sm text-muted">
          โหลดแผนที่ไม่ได้ (อาจไม่มีอินเทอร์เน็ต) — พิกัด {lat.toFixed(5)}, {lng.toFixed(5)}
        </p>
      </div>
    );
  }

  return <div ref={container} className={className} />;
}
