import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { parseVector, toVectorLiteral } from '@/lib/face/math';
import type { Repo } from './repo';
import type {
  Album,
  ClusterSummary,
  DownloadEvent,
  Face,
  FaceCluster,
  FaceMatch,
  FaceWithPhoto,
  Job,
  JobType,
  NewFace,
  NewPhoto,
  Person,
  Photo,
  PhotoQuery,
  Profile,
  SearchFeedback,
  ShareLink,
} from './types';

/**
 * ที่เก็บข้อมูลจริงตามสเปค — Supabase Postgres + pgvector
 *
 * ใช้ service role key ทั้งหมด เพราะ route handler ต้องข้าม RLS เพื่อรองรับ
 * การเข้าถึงผ่าน share token (§7.1 ย่อหน้าสุดท้าย) การตรวจสิทธิ์จึงทำใน
 * โค้ดชั้น access.ts ไม่ใช่ปล่อยให้ RLS ตัดสินอย่างเดียว
 */

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  if (client) return client;
  client = createClient(env.supabaseUrl!, env.supabaseServiceKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

function unwrap<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

/** แปลงแถวจาก DB — descriptor/centroid กลับมาเป็น string ต้อง parse ก่อน */
function hydrateFace(row: Record<string, unknown>): Face {
  return { ...(row as unknown as Face), descriptor: parseVector(row.descriptor) };
}
function hydrateCluster(row: Record<string, unknown>): FaceCluster {
  return { ...(row as unknown as FaceCluster), centroid: parseVector(row.centroid) };
}

const PHOTO_COLS = '*';

export class SupabaseRepo implements Repo {
  /* ---------- profiles ---------- */
  async getProfile(id: string) {
    const { data } = await sb().from('profiles').select('*').eq('id', id).maybeSingle();
    return (data as Profile) ?? null;
  }
  async getProfileByEmail(email: string) {
    const { data } = await sb()
      .from('profiles')
      .select('*')
      .ilike('email', email)
      .maybeSingle();
    return (data as Profile) ?? null;
  }
  async upsertProfile(input: {
    id: string;
    email: string;
    display_name?: string | null;
    role?: Profile['role'];
  }) {
    const res = await sb()
      .from('profiles')
      .upsert(
        {
          id: input.id,
          email: input.email,
          display_name: input.display_name ?? null,
          ...(input.role ? { role: input.role } : {}),
        },
        { onConflict: 'id' },
      )
      .select()
      .single();
    return unwrap(res) as Profile;
  }

  /* ---------- albums ---------- */
  async listAlbums({ viewerId }: { viewerId?: string | null }) {
    const q = sb().from('albums').select('*').order('created_at', { ascending: false });
    const res = viewerId
      ? await q.or(`visibility.eq.public,owner_id.eq.${viewerId}`)
      : await q.eq('visibility', 'public');
    return (unwrap(res) as Album[]) ?? [];
  }
  async getAlbum(id: string) {
    const { data } = await sb().from('albums').select('*').eq('id', id).maybeSingle();
    return (data as Album) ?? null;
  }
  async createAlbum(input: Partial<Album> & { owner_id: string; title: string }) {
    const res = await sb().from('albums').insert(input).select().single();
    return unwrap(res) as Album;
  }
  async updateAlbum(id: string, patch: Partial<Album>) {
    const res = await sb()
      .from('albums')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    return unwrap(res) as Album;
  }
  async deleteAlbum(id: string) {
    unwrap(await sb().from('albums').delete().eq('id', id));
  }

  /* ---------- share links ---------- */
  async createShareLink(input: {
    album_id: string;
    expires_at?: string | null;
    daily_bytes_quota?: number | null;
    allow_download?: boolean;
  }) {
    const { nanoid } = await import('nanoid');
    const res = await sb()
      .from('share_links')
      .insert({
        album_id: input.album_id,
        token: nanoid(21),
        expires_at: input.expires_at ?? null,
        daily_bytes_quota: input.daily_bytes_quota ?? null,
        allow_download: input.allow_download ?? true,
      })
      .select()
      .single();
    return unwrap(res) as ShareLink;
  }
  async getShareLinkByToken(token: string) {
    const { data } = await sb()
      .from('share_links')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    return (data as ShareLink) ?? null;
  }
  async listShareLinks(albumId: string) {
    const res = await sb()
      .from('share_links')
      .select('*')
      .eq('album_id', albumId)
      .order('created_at', { ascending: false });
    return (unwrap(res) as ShareLink[]) ?? [];
  }
  async revokeShareLink(id: string) {
    unwrap(
      await sb()
        .from('share_links')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', id),
    );
  }
  async bumpShareView(id: string) {
    await sb().rpc('bump_share_view', { p_id: id });
  }

  /* ---------- photos ---------- */
  async listPhotos(q: PhotoQuery) {
    let ids: string[] | undefined = q.ids;
    if (q.personId) {
      const personPhotoIds = await this.photoIdsOfPerson(q.personId);
      ids = ids ? ids.filter((id) => personPhotoIds.includes(id)) : personPhotoIds;
      if (ids.length === 0) return { items: [], total: 0 };
    }

    let builder = sb().from('photos').select(PHOTO_COLS, { count: 'exact' });
    if (q.albumId !== undefined) {
      builder = q.albumId === null ? builder.is('album_id', null) : builder.eq('album_id', q.albumId);
    }
    if (q.albumIds) builder = builder.in('album_id', q.albumIds);
    if (q.ownerId) builder = builder.eq('owner_id', q.ownerId);
    if (q.status) builder = builder.eq('index_status', q.status);
    if (q.camera) builder = builder.eq('camera_model', q.camera);
    if (q.lens) builder = builder.eq('lens_model', q.lens);
    if (q.from) builder = builder.gte('taken_at', q.from);
    if (q.to) builder = builder.lte('taken_at', q.to);
    if (ids) builder = builder.in('id', ids);

    if (q.order === 'created_desc') builder = builder.order('created_at', { ascending: false });
    else
      builder = builder
        .order('taken_at', { ascending: q.order === 'taken_asc', nullsFirst: false })
        .order('created_at', { ascending: q.order === 'taken_asc' });

    const offset = q.offset ?? 0;
    if (q.limit) builder = builder.range(offset, offset + q.limit - 1);

    const { data, error, count } = await builder;
    if (error) throw error;
    return { items: (data ?? []) as Photo[], total: count ?? (data?.length ?? 0) };
  }
  async getPhoto(id: string) {
    const { data } = await sb().from('photos').select('*').eq('id', id).maybeSingle();
    return (data as Photo) ?? null;
  }
  async getPhotosByIds(ids: string[]) {
    if (ids.length === 0) return [];
    const res = await sb().from('photos').select('*').in('id', ids);
    return (unwrap(res) as Photo[]) ?? [];
  }
  async findPhotoByDriveId(driveFileId: string) {
    const { data } = await sb()
      .from('photos')
      .select('*')
      .eq('drive_file_id', driveFileId)
      .maybeSingle();
    return (data as Photo) ?? null;
  }
  async createPhoto(input: NewPhoto) {
    const res = await sb().from('photos').insert(input).select().single();
    return unwrap(res) as Photo;
  }
  async updatePhoto(id: string, patch: Partial<Photo>) {
    const res = await sb().from('photos').update(patch).eq('id', id).select().single();
    return unwrap(res) as Photo;
  }
  async deletePhoto(id: string) {
    unwrap(await sb().from('photos').delete().eq('id', id));
  }
  async photoFacets(albumId?: string | null) {
    let b = sb().from('photos').select('camera_model,lens_model');
    if (albumId) b = b.eq('album_id', albumId);
    const { data } = await b;
    const rows = (data ?? []) as { camera_model: string | null; lens_model: string | null }[];
    return {
      cameras: [...new Set(rows.map((r) => r.camera_model).filter(Boolean))].sort() as string[],
      lenses: [...new Set(rows.map((r) => r.lens_model).filter(Boolean))].sort() as string[],
    };
  }
  async countPhotosByStatus() {
    const { data } = await sb().from('photos').select('index_status');
    return ((data ?? []) as { index_status: string }[]).reduce<Record<string, number>>(
      (acc, r) => {
        acc[r.index_status] = (acc[r.index_status] ?? 0) + 1;
        return acc;
      },
      {},
    );
  }

  /* ---------- faces ---------- */
  async insertFaces(rows: NewFace[]) {
    if (rows.length === 0) return [];
    const payload = rows.map((r) => ({
      ...r,
      descriptor: toVectorLiteral(r.descriptor),
    }));
    const res = await sb().from('faces').insert(payload).select();
    const created = (unwrap(res) as Record<string, unknown>[]).map(hydrateFace);
    // อัปเดต face_count ของรูปที่เกี่ยวข้อง
    for (const photoId of new Set(created.map((f) => f.photo_id))) {
      const { count } = await sb()
        .from('faces')
        .select('id', { count: 'exact', head: true })
        .eq('photo_id', photoId);
      await sb().from('photos').update({ face_count: count ?? 0 }).eq('id', photoId);
    }
    return created;
  }
  async getFace(id: string) {
    const { data } = await sb().from('faces').select('*').eq('id', id).maybeSingle();
    return data ? hydrateFace(data as Record<string, unknown>) : null;
  }
  async updateFace(id: string, patch: Partial<Face>) {
    const payload: Record<string, unknown> = { ...patch };
    if (patch.descriptor) payload.descriptor = toVectorLiteral(patch.descriptor);
    const res = await sb().from('faces').update(payload).eq('id', id).select().single();
    return hydrateFace(unwrap(res) as Record<string, unknown>);
  }
  async listFacesByPhoto(photoId: string) {
    const res = await sb().from('faces').select('*').eq('photo_id', photoId);
    return ((unwrap(res) as Record<string, unknown>[]) ?? []).map(hydrateFace);
  }
  async listFacesByCluster(clusterId: string | null, ownerId: string) {
    let b = sb()
      .from('faces')
      .select('*, photo:photos!inner(*)')
      .eq('photos.owner_id', ownerId)
      .order('cluster_distance', { ascending: false, nullsFirst: false });
    b = clusterId === null ? b.is('cluster_id', null) : b.eq('cluster_id', clusterId);
    const { data, error } = await b;
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const personIds = [
      ...new Set(rows.map((r) => r.person_id).filter(Boolean)),
    ] as string[];
    const names = new Map<string, string>();
    if (personIds.length) {
      const { data: ps } = await sb().from('persons').select('id,name').in('id', personIds);
      for (const p of (ps ?? []) as Person[]) names.set(p.id, p.name);
    }
    return rows.map<FaceWithPhoto>((r) => ({
      ...hydrateFace(r),
      photo: r.photo as Photo,
      person_name: r.person_id ? (names.get(r.person_id as string) ?? null) : null,
    }));
  }
  async countFaces(ownerId: string) {
    const { count: total } = await sb()
      .from('faces')
      .select('id, photos!inner(owner_id)', { count: 'exact', head: true })
      .eq('photos.owner_id', ownerId);
    const { count: unclustered } = await sb()
      .from('faces')
      .select('id, photos!inner(owner_id)', { count: 'exact', head: true })
      .eq('photos.owner_id', ownerId)
      .is('cluster_id', null);
    return { total: total ?? 0, unclustered: unclustered ?? 0 };
  }
  async searchFaces(descriptor: number[], opts: { albumIds: string[]; limit: number }) {
    if (opts.albumIds.length === 0) return [];
    const { data, error } = await sb().rpc('search_faces', {
      query_descriptor: toVectorLiteral(descriptor),
      album_ids: opts.albumIds,
      match_limit: opts.limit,
    });
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map<FaceMatch>((r) => ({
      distance: Number(r.distance),
      face: {
        id: r.face_id as string,
        photo_id: r.photo_id as string,
        cluster_id: null,
        person_id: null,
        descriptor: [],
        bbox_x: Number(r.bbox_x),
        bbox_y: Number(r.bbox_y),
        bbox_w: Number(r.bbox_w),
        bbox_h: Number(r.bbox_h),
        detect_score: null,
        cluster_distance: null,
        assigned_by: 'auto',
        created_at: '',
      },
    }));
  }
  async knnFaces(faceId: string, k: number, ownerId: string) {
    const { data, error } = await sb().rpc('knn_faces', {
      p_face_id: faceId,
      k,
      p_owner_id: ownerId,
    });
    if (error) throw error;
    return ((data ?? []) as { face_id: string; distance: number }[]).map((r) => ({
      id: r.face_id,
      distance: Number(r.distance),
    }));
  }
  async listAllFaceIdsForRebuild(ownerId: string) {
    const { data, error } = await sb()
      .from('faces')
      .select('id, descriptor, cluster:face_clusters(is_locked), photos!inner(owner_id)')
      .eq('photos.owner_id', ownerId);
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[])
      .filter((r) => !(r.cluster as { is_locked?: boolean } | null)?.is_locked)
      .map((r) => ({ id: r.id as string, descriptor: parseVector(r.descriptor) }));
  }
  async deleteFacesOfAlbum(albumId: string) {
    const { data } = await sb().from('photos').select('id').eq('album_id', albumId);
    const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
    if (ids.length === 0) return 0;
    const res = await sb().from('faces').delete().in('photo_id', ids).select('id');
    await sb().from('photos').update({ face_count: 0 }).in('id', ids);
    return ((res.data ?? []) as unknown[]).length;
  }
  async deleteFacesOfPerson(personId: string) {
    const { data: cl } = await sb()
      .from('face_clusters')
      .select('id')
      .eq('person_id', personId);
    const clusterIds = ((cl ?? []) as { id: string }[]).map((r) => r.id);
    let n = 0;
    const byPerson = await sb().from('faces').delete().eq('person_id', personId).select('id');
    n += ((byPerson.data ?? []) as unknown[]).length;
    if (clusterIds.length) {
      const byCluster = await sb()
        .from('faces')
        .delete()
        .in('cluster_id', clusterIds)
        .select('id');
      n += ((byCluster.data ?? []) as unknown[]).length;
      await sb().from('face_clusters').delete().in('id', clusterIds);
    }
    await sb().from('persons').delete().eq('id', personId);
    return n;
  }

  /* ---------- clusters ---------- */
  async listClusters({ ownerId, named }: { ownerId: string; named?: boolean }) {
    let b = sb()
      .from('face_clusters')
      .select('*, person:persons(name)')
      .eq('owner_id', ownerId)
      .order('face_count', { ascending: false });
    if (named === true) b = b.not('person_id', 'is', null);
    if (named === false) b = b.is('person_id', null);
    const { data, error } = await b;
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const coverIds = rows.map((r) => r.cover_face_id).filter(Boolean) as string[];
    const covers = new Map<string, Face>();
    if (coverIds.length) {
      const { data: fs } = await sb().from('faces').select('*').in('id', coverIds);
      for (const f of ((fs ?? []) as Record<string, unknown>[]).map(hydrateFace))
        covers.set(f.id, f);
    }
    return rows.map<ClusterSummary>((r) => {
      const cover = r.cover_face_id ? covers.get(r.cover_face_id as string) : undefined;
      return {
        ...hydrateCluster(r),
        person_name: (r.person as { name?: string } | null)?.name ?? null,
        cover_photo_id: cover?.photo_id ?? null,
        cover_bbox: cover
          ? { x: cover.bbox_x, y: cover.bbox_y, w: cover.bbox_w, h: cover.bbox_h }
          : null,
      };
    });
  }
  async getCluster(id: string) {
    const { data } = await sb().from('face_clusters').select('*').eq('id', id).maybeSingle();
    return data ? hydrateCluster(data as Record<string, unknown>) : null;
  }
  async createCluster(input: {
    owner_id: string;
    centroid: number[];
    face_count?: number;
    cover_face_id?: string | null;
  }) {
    const res = await sb()
      .from('face_clusters')
      .insert({
        owner_id: input.owner_id,
        centroid: toVectorLiteral(input.centroid),
        face_count: input.face_count ?? 0,
        cover_face_id: input.cover_face_id ?? null,
      })
      .select()
      .single();
    return hydrateCluster(unwrap(res) as Record<string, unknown>);
  }
  async updateCluster(id: string, patch: Partial<FaceCluster>) {
    const payload: Record<string, unknown> = {
      ...patch,
      updated_at: new Date().toISOString(),
    };
    if (patch.centroid) payload.centroid = toVectorLiteral(patch.centroid);
    const res = await sb()
      .from('face_clusters')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    return hydrateCluster(unwrap(res) as Record<string, unknown>);
  }
  async deleteCluster(id: string) {
    unwrap(await sb().from('face_clusters').delete().eq('id', id));
  }
  async nearestCluster(descriptor: number[], ownerId: string) {
    const { data, error } = await sb().rpc('nearest_cluster', {
      query_descriptor: toVectorLiteral(descriptor),
      p_owner_id: ownerId,
    });
    if (error) throw error;
    const row = ((data ?? []) as { cluster_id: string; distance: number }[])[0];
    if (!row) return null;
    const cluster = await this.getCluster(row.cluster_id);
    return cluster ? { cluster, distance: Number(row.distance) } : null;
  }
  async reassignFaces(fromClusterId: string, toClusterId: string | null) {
    const res = await sb()
      .from('faces')
      .update({ cluster_id: toClusterId })
      .eq('cluster_id', fromClusterId)
      .select('id');
    return ((res.data ?? []) as unknown[]).length;
  }
  async recountCluster(id: string) {
    await sb().rpc('recount_cluster', { p_id: id });
  }

  /* ---------- persons ---------- */
  async listPersons(ownerId: string) {
    const res = await sb().from('persons').select('*').eq('owner_id', ownerId);
    const persons = (unwrap(res) as Person[]) ?? [];
    return Promise.all(
      persons.map(async (p) => ({
        ...p,
        photo_count: (await this.photoIdsOfPerson(p.id)).length,
      })),
    ).then((rows) => rows.sort((a, b) => b.photo_count - a.photo_count));
  }
  async getPerson(id: string) {
    const { data } = await sb().from('persons').select('*').eq('id', id).maybeSingle();
    return (data as Person) ?? null;
  }
  async createPerson(input: { owner_id: string; name: string }) {
    const res = await sb().from('persons').insert(input).select().single();
    return unwrap(res) as Person;
  }
  async updatePerson(id: string, patch: Partial<Person>) {
    const res = await sb().from('persons').update(patch).eq('id', id).select().single();
    return unwrap(res) as Person;
  }
  async deletePerson(id: string) {
    unwrap(await sb().from('persons').delete().eq('id', id));
  }
  async photoIdsOfPerson(personId: string) {
    const { data: cl } = await sb()
      .from('face_clusters')
      .select('id')
      .eq('person_id', personId);
    const clusterIds = ((cl ?? []) as { id: string }[]).map((r) => r.id);
    const filters = [`person_id.eq.${personId}`];
    if (clusterIds.length) filters.push(`cluster_id.in.(${clusterIds.join(',')})`);
    const { data } = await sb().from('faces').select('photo_id').or(filters.join(','));
    return [...new Set(((data ?? []) as { photo_id: string }[]).map((r) => r.photo_id))];
  }

  /* ---------- jobs ---------- */
  async enqueueJob(type: JobType, payload: Record<string, unknown>) {
    const res = await sb().from('jobs').insert({ type, payload }).select().single();
    return unwrap(res) as Job;
  }
  async claimJobs(limit: number) {
    const { data, error } = await sb().rpc('claim_jobs', { batch: limit });
    if (error) throw error;
    return (data ?? []) as Job[];
  }
  async finishJob(id: string, status: 'done' | 'failed', error?: string) {
    await sb()
      .from('jobs')
      .update({ status, last_error: error ?? null, updated_at: new Date().toISOString() })
      .eq('id', id);
  }
  async listJobs(limit: number) {
    const res = await sb()
      .from('jobs')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(limit);
    return (unwrap(res) as Job[]) ?? [];
  }
  async jobCounts() {
    const { data } = await sb().from('jobs').select('status');
    return ((data ?? []) as { status: string }[]).reduce<Record<string, number>>((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {});
  }

  /* ---------- search feedback ---------- */
  async recordSearchFeedback(input: Omit<SearchFeedback, 'id' | 'created_at'>) {
    unwrap(await sb().from('search_feedback').insert(input));
  }
  async listSearchFeedback(limit: number) {
    const res = await sb()
      .from('search_feedback')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    return (unwrap(res) as SearchFeedback[]) ?? [];
  }

  /* ---------- download events ---------- */
  async recordDownload(input: Omit<DownloadEvent, 'id' | 'created_at'>) {
    unwrap(await sb().from('download_events').insert(input));
  }
  async downloadUsage({
    shareLinkId,
    ipHash,
    sinceISO,
  }: {
    shareLinkId?: string | null;
    ipHash?: string;
    sinceISO: string;
  }) {
    let b = sb().from('download_events').select('bytes_total').gte('created_at', sinceISO);
    if (shareLinkId) b = b.eq('share_link_id', shareLinkId);
    if (ipHash) b = b.eq('ip_hash', ipHash);
    const { data } = await b;
    const rows = (data ?? []) as { bytes_total: number }[];
    return {
      bytes: rows.reduce((s, r) => s + Number(r.bytes_total), 0),
      events: rows.length,
    };
  }
  async monthlyBandwidth(ownerId: string) {
    const { data: al } = await sb().from('albums').select('id').eq('owner_id', ownerId);
    const albumIds = ((al ?? []) as { id: string }[]).map((r) => r.id);
    if (albumIds.length === 0) return [];
    const { data } = await sb()
      .from('download_events')
      .select('bytes_total, created_at')
      .in('album_id', albumIds);
    const byMonth = new Map<string, number>();
    for (const r of (data ?? []) as { bytes_total: number; created_at: string }[]) {
      const m = r.created_at.slice(0, 7);
      byMonth.set(m, (byMonth.get(m) ?? 0) + Number(r.bytes_total));
    }
    return [...byMonth.entries()]
      .map(([month, bytes]) => ({ month, bytes }))
      .sort((a, b) => b.month.localeCompare(a.month));
  }
  async purgeOldDownloadEvents(days: number) {
    const { data } = await sb().rpc('purge_old_download_events', { days });
    return Number(data ?? 0);
  }
}
