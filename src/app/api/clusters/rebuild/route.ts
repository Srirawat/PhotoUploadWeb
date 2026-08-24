import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { env } from '@/lib/env';
import { rebuildClusters } from '@/lib/face/cluster';
import { fail, json, route } from '@/lib/api';

/**
 * §8.5 (ข) full rebuild — เรียกได้จาก Owner หรือ Vercel Cron
 * Cron ต้องส่ง Authorization: Bearer <CRON_SECRET>
 */
export const POST = route(async (req: Request) => {
  const auth = req.headers.get('authorization');
  const isCron = env.cronSecret && auth === `Bearer ${env.cronSecret}`;

  let ownerId: string | null = null;
  if (isCron) {
    ownerId = new URL(req.url).searchParams.get('ownerId');
    if (!ownerId) return fail(400, 'cron ต้องระบุ ?ownerId=');
  } else {
    const user = await getSessionUser();
    if (!user || user.role !== 'owner') return fail(403, 'ต้องเป็น Owner เท่านั้น');
    ownerId = user.id;
  }

  const result = await rebuildClusters(db(), ownerId);
  return json(result);
});

export const GET = POST;
