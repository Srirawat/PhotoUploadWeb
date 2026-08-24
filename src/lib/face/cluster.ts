import 'server-only';
import { CLUSTER_KNN, CLUSTER_MIN_SIZE, CLUSTER_THRESHOLD } from '@/lib/constants';
import { euclidean, mean, runningAverage } from '@/lib/face/math';
import type { Repo } from '@/lib/db/repo';

/**
 * Face clustering ตาม §8.5 — สองกลไกทำงานคู่กัน
 *   (ก) incremental assignment : ทุกครั้งที่มีใบหน้าใหม่ ต้นทุนคือ query เดียว
 *   (ข) full rebuild           : สัปดาห์ละครั้ง แก้อาการ drift ของ centroid
 */

/* ───────────────────────── (ก) incremental ───────────────────────── */

export async function assignFace(
  repo: Repo,
  ownerId: string,
  faceId: string,
): Promise<{ clusterId: string | null; distance: number | null; created: boolean }> {
  const face = await repo.getFace(faceId);
  if (!face) return { clusterId: null, distance: null, created: false };

  const nearest = await repo.nearestCluster(face.descriptor, ownerId);

  if (nearest && nearest.distance <= CLUSTER_THRESHOLD) {
    const { cluster, distance } = nearest;
    await repo.updateFace(faceId, {
      cluster_id: cluster.id,
      cluster_distance: distance,
      assigned_by: 'auto',
    });
    // ไม่แตะ centroid ที่ Owner ยืนยันแล้ว (§8.5 ก.3)
    if (!cluster.is_locked) {
      await repo.updateCluster(cluster.id, {
        centroid: runningAverage(cluster.centroid, cluster.face_count, face.descriptor),
      });
    }
    await repo.recountCluster(cluster.id);
    return { clusterId: cluster.id, distance, created: false };
  }

  // ยังไม่มีกลุ่มที่ใกล้พอ → พักไว้ใน "ยังไม่จัดกลุ่ม" แล้วดูว่าพอตั้งกลุ่มใหม่ได้ยัง
  await repo.updateFace(faceId, { cluster_id: null, cluster_distance: null });
  const created = await tryFormClusterFromUnassigned(repo, ownerId, faceId);
  return {
    clusterId: created,
    distance: nearest?.distance ?? null,
    created: created !== null,
  };
}

/**
 * §8.5 ก.5 — เมื่อใบหน้าที่ยังไม่จัดกลุ่มสะสมครบ CLUSTER_MIN_SIZE ใบที่ใกล้กันเอง
 * ให้ตั้งเป็นกลุ่มใหม่
 */
async function tryFormClusterFromUnassigned(
  repo: Repo,
  ownerId: string,
  seedFaceId: string,
): Promise<string | null> {
  const pool = await repo.listFacesByCluster(null, ownerId);
  const seed = pool.find((f) => f.id === seedFaceId);
  if (!seed) return null;

  const near = pool.filter(
    (f) => f.id !== seed.id && euclidean(seed.descriptor, f.descriptor) <= CLUSTER_THRESHOLD,
  );
  if (near.length + 1 < CLUSTER_MIN_SIZE) return null;

  const members = [seed, ...near];
  const centroid = mean(members.map((f) => f.descriptor));
  const cluster = await repo.createCluster({
    owner_id: ownerId,
    centroid,
    face_count: members.length,
    cover_face_id: seed.id,
  });
  for (const m of members) {
    await repo.updateFace(m.id, {
      cluster_id: cluster.id,
      cluster_distance: euclidean(centroid, m.descriptor),
      assigned_by: 'auto',
    });
  }
  await repo.recountCluster(cluster.id);
  return cluster.id;
}

/* ───────────────────────── (ข) full rebuild ───────────────────────── */

export interface RebuildResult {
  faces: number;
  clustersBefore: number;
  clustersAfter: number;
  unclustered: number;
  keptNamed: number;
  ms: number;
}

/**
 * สร้างกราฟเบาบางด้วย kNN แล้วหา connected components (§8.5 ข)
 *
 * เหตุผลที่ไม่เทียบทุกคู่: 25,000 เวกเตอร์ = ~312 ล้านครั้ง รันไม่ไหวใน serverless
 * kNN 20 ตัวลดเหลือ ~500,000 การเปรียบเทียบ ซึ่ง HNSW ทำได้ในไม่กี่วินาที
 */
export async function rebuildClusters(repo: Repo, ownerId: string): Promise<RebuildResult> {
  const t0 = Date.now();
  const before = await repo.listClusters({ ownerId });
  const faces = await repo.listAllFaceIdsForRebuild(ownerId);

  // 2. sparse graph
  const index = new Map(faces.map((f, i) => [f.id, i]));
  const parent = faces.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (const face of faces) {
    const neighbours = await repo.knnFaces(face.id, CLUSTER_KNN, ownerId);
    for (const n of neighbours) {
      if (n.distance > CLUSTER_THRESHOLD) continue;
      const a = index.get(face.id);
      const b = index.get(n.id);
      if (a !== undefined && b !== undefined) union(a, b);
    }
  }

  // 3. connected components = กลุ่มใหม่
  const groups = new Map<number, string[]>();
  for (const [id, i] of index) {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(id);
    groups.set(root, list);
  }

  // 5. จับคู่กลุ่มใหม่กับกลุ่มเดิมด้วยสมาชิกที่ทับกันมากที่สุด เพื่อรักษาชื่อที่ Owner ตั้งไว้
  const oldClusterOfFace = new Map<string, string>();
  for (const c of before) {
    for (const f of await repo.listFacesByCluster(c.id, ownerId)) {
      oldClusterOfFace.set(f.id, c.id);
    }
  }
  const personOfOldCluster = new Map(before.map((c) => [c.id, c.person_id]));
  const lockedOld = new Set(before.filter((c) => c.is_locked).map((c) => c.id));

  const descriptorOf = new Map(faces.map((f) => [f.id, f.descriptor]));
  let unclustered = 0;
  let keptNamed = 0;
  const newClusterIds: string[] = [];
  const claimedOld = new Set<string>();

  for (const members of groups.values()) {
    // 4. กลุ่มที่มีสมาชิกน้อยกว่าเกณฑ์ → โยนเข้า "ยังไม่จัดกลุ่ม"
    if (members.length < CLUSTER_MIN_SIZE) {
      for (const id of members) {
        await repo.updateFace(id, { cluster_id: null, cluster_distance: null });
        unclustered++;
      }
      continue;
    }

    // 6. centroid ใหม่
    const centroid = mean(members.map((id) => descriptorOf.get(id)!));

    const tally = new Map<string, number>();
    for (const id of members) {
      const old = oldClusterOfFace.get(id);
      if (old && !lockedOld.has(old) && !claimedOld.has(old))
        tally.set(old, (tally.get(old) ?? 0) + 1);
    }
    const bestOld = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    let clusterId: string;
    if (bestOld) {
      claimedOld.add(bestOld);
      await repo.updateCluster(bestOld, { centroid, face_count: members.length });
      clusterId = bestOld;
      if (personOfOldCluster.get(bestOld)) keptNamed++;
    } else {
      const created = await repo.createCluster({
        owner_id: ownerId,
        centroid,
        face_count: members.length,
        cover_face_id: members[0],
      });
      clusterId = created.id;
    }
    newClusterIds.push(clusterId);

    for (const id of members) {
      await repo.updateFace(id, {
        cluster_id: clusterId,
        cluster_distance: euclidean(centroid, descriptorOf.get(id)!),
        assigned_by: 'auto',
      });
    }
    await repo.recountCluster(clusterId);
  }

  // เก็บกวาดกลุ่มเดิมที่ไม่มีสมาชิกเหลือแล้ว (ยกเว้นกลุ่มที่ Owner ล็อกไว้)
  for (const c of before) {
    if (newClusterIds.includes(c.id) || c.is_locked) continue;
    const remaining = await repo.listFacesByCluster(c.id, ownerId);
    if (remaining.length === 0) await repo.deleteCluster(c.id);
  }

  const after = await repo.listClusters({ ownerId });
  return {
    faces: faces.length,
    clustersBefore: before.length,
    clustersAfter: after.length,
    unclustered,
    keptNamed,
    ms: Date.now() - t0,
  };
}
