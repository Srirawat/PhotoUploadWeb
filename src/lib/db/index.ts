import 'server-only';
import { IS_DEMO } from '@/lib/env';
import type { Repo } from './repo';
import { LocalRepo } from './local';

let instance: Repo | null = null;

/** repository เดียวที่โค้ดส่วนอื่นเรียกใช้ — เลือก backend ตาม env */
export function db(): Repo {
  if (instance) return instance;
  if (IS_DEMO) {
    instance = new LocalRepo();
  } else {
    // require แบบ dynamic เพื่อไม่ให้ bundle @supabase เข้ามาตอนโหมด demo
    const { SupabaseRepo } = require('./supabase') as typeof import('./supabase');
    instance = new SupabaseRepo();
  }
  return instance;
}

export type { Repo };
