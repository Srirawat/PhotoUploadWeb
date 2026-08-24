'use client';

import { Button, Input, Select } from '@/components/ui';

export interface Filters {
  from: string;
  to: string;
  camera: string;
  lens: string;
}

export const EMPTY_FILTERS: Filters = { from: '', to: '', camera: '', lens: '' };

/** US-06 — กรองรูปตามช่วงวันที่ / รุ่นกล้อง / เลนส์ (§10.1) */
export function PhotoFilters({
  value,
  onChange,
  facets,
}: {
  value: Filters;
  onChange: (f: Filters) => void;
  facets: { cameras: string[]; lenses: string[] };
}) {
  const active = Object.values(value).some(Boolean);

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3">
      <label className="flex flex-col gap-1 text-xs text-muted">
        ตั้งแต่วันที่
        <Input
          type="date"
          className="w-40"
          value={value.from}
          onChange={(e) => onChange({ ...value, from: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        ถึงวันที่
        <Input
          type="date"
          className="w-40"
          value={value.to}
          onChange={(e) => onChange({ ...value, to: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        กล้อง
        <Select
          className="w-52"
          value={value.camera}
          onChange={(e) => onChange({ ...value, camera: e.target.value })}
        >
          <option value="">ทุกรุ่น</option>
          {facets.cameras.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        เลนส์
        <Select
          className="w-52"
          value={value.lens}
          onChange={(e) => onChange({ ...value, lens: e.target.value })}
        >
          <option value="">ทุกตัว</option>
          {facets.lenses.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>
      </label>
      {active && (
        <Button variant="ghost" size="sm" onClick={() => onChange(EMPTY_FILTERS)}>
          ล้างฟิลเตอร์
        </Button>
      )}
    </div>
  );
}
