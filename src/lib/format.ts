/** ฟังก์ชันจัดรูปแบบที่ใช้ร่วมกันทั้ง client และ server */

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

const THAI_MONTHS = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

export function formatThaiDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const base = `${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
  if (!withTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base} ${hh}:${mm} น.`;
}

export function formatAperture(v: number | null): string {
  return v ? `f/${v.toFixed(1).replace(/\.0$/, '')}` : '—';
}

export function formatFocal(v: number | null): string {
  return v ? `${Math.round(v)} มม.` : '—';
}

export function formatShutter(v: string | null): string {
  return v ?? '—';
}

export function formatIso(v: number | null): string {
  return v ? `ISO ${v}` : '—';
}

/** แปลง exposureTime (วินาที) เป็นเศษส่วนแบบที่ช่างภาพอ่านออก */
export function shutterFromSeconds(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  if (seconds >= 1) return `${Number(seconds.toFixed(1))} วิ`;
  return `1/${Math.round(1 / seconds)}`;
}

/** ตั้งชื่อไฟล์ใน ZIP: YYYY-MM-DD_HHmmss_<ชื่อเดิม> (§8.4) */
export function zipEntryName(
  filename: string,
  takenAt: string | null,
  seen: Map<string, number>,
): string {
  const d = takenAt ? new Date(takenAt) : null;
  const stamp =
    d && !Number.isNaN(d.getTime())
      ? [
          d.getFullYear(),
          String(d.getMonth() + 1).padStart(2, '0'),
          String(d.getDate()).padStart(2, '0'),
        ].join('-') +
        '_' +
        [
          String(d.getHours()).padStart(2, '0'),
          String(d.getMinutes()).padStart(2, '0'),
          String(d.getSeconds()).padStart(2, '0'),
        ].join('')
      : 'no-date';

  const safe = filename.replace(/[\\/:*?"<>|]/g, '_');
  let name = `${stamp}_${safe}`;
  const count = seen.get(name) ?? 0;
  seen.set(name, count + 1);
  if (count > 0) {
    const dot = name.lastIndexOf('.');
    name =
      dot > 0
        ? `${name.slice(0, dot)}_${count + 1}${name.slice(dot)}`
        : `${name}_${count + 1}`;
  }
  return name;
}

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}
