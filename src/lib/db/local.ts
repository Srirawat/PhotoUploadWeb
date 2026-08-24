import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { euclidean } from '@/lib/face/math';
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
 * ที่เก็บข้อมูลสำหรับโหมด demo — JSON ไฟล์เดียวใน .data/db.json
 *
 * จงใจไม่ทำให้ฉลาด: จุดประสงค์คือให้ `npm run dev` ใช้งานได้ทันทีโดยไม่ต้องมี
 * Supabase และให้เห็นพฤติกรรมของระบบครบทุกฟีเจอร์ การค้นหาเวกเตอร์ทำแบบ
 * brute force ใน JS ซึ่งพอไหวที่ระดับไม่กี่พันใบหน้า ถ้าเกินกว่านั้นให้ใช้
 * Supabase + pgvector ตามสเปค
 */

export const DATA_DIR = path.join(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

interface Snapshot {
  profiles: Profile[];
  albums: Album[];
  share_links: ShareLink[];
  photos: Photo[];
  persons: Person[];
  face_clusters: FaceCluster[];
  faces: Face[];
  download_events: DownloadEvent[];
  search_feedback: SearchFeedback[];
  jobs: Job[];
}

const EMPTY: Snapshot = {
  profiles: [],
  albums: [],
  share_links: [],
  photos: [],
  persons: [],
  face_clusters: [],
  faces: [],
  download_events: [],
  search_feedback: [],
  jobs: [],
};

let cache: Snapshot | null = null;
let writeChain: Promise<unknown> = Promise.resolve();

async function load(): Promise<Snapshot> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    cache = { ...EMPTY, ...(JSON.parse(raw) as Partial<Snapshot>) };
  } catch {
    cache = structuredClone(EMPTY);
  }
  return cache!;
}

/** ทุกการเขียนต่อคิวกันเพื่อไม่ให้ไฟล์พัง เมื่อมีหลาย request พร้อมกัน */
function mutate<T>(fn: (db: Snapshot) => T | Promise<T>): Promise<T> {
  const next = writeChain.then(async () => {
    const db = await load();
    const result = await fn(db);
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
    return result;
  });
  writeChain = next.catch(() => undefined);
  return next;
}

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function matchPhoto(p: Photo, q: PhotoQuery): boolean {
  if (q.ids && !q.ids.includes(p.id)) return false;
  if (q.albumId !== undefined && p.album_id !== q.albumId) return false;
  if (q.albumIds && (!p.album_id || !q.albumIds.includes(p.album_id))) return false;
  if (q.ownerId && p.owner_id !== q.ownerId) return false;
  if (q.status && p.index_status !== q.status) return false;
  if (q.camera && p.camera_model !== q.camera) return false;
  if (q.lens && p.lens_model !== q.lens) return false;
  if (q.from && (!p.taken_at || p.taken_at < q.from)) return false;
  if (q.to && (!p.taken_at || p.taken_at > q.to)) return false;
  return true;
}

function sortPhotos(items: Photo[], order: PhotoQuery['order']): Photo[] {
  const key = (p: Photo) => p.taken_at ?? p.created_at;
  if (order === 'taken_asc') return items.sort((a, b) => key(a).localeCompare(key(b)));
  if (order === 'created_desc')
    return items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return items.sort((a, b) => key(b).localeCompare(key(a)));
}

export class LocalRepo implements Repo {
  /* ---------- profiles ---------- */
  async getProfile(id: string) {
    return (await load()).profiles.find((p) => p.id === id) ?? null;
  }
  async getProfileByEmail(email: string) {
    const e = email.toLowerCase();
    return (await load()).profiles.find((p) => p.email.toLowerCase() === e) ?? null;
  }
  async upsertProfile(input: {
    id: string;
    email: string;
    display_name?: string | null;
    role?: Profile['role'];
  }) {
    return mutate((db) => {
      const existing = db.profiles.find((p) => p.id === input.id);
      if (existing) {
        Object.assign(existing, {
          email: input.email,
          display_name: input.display_name ?? existing.display_name,
          role: input.role ?? existing.role,
        });
        return existing;
      }
      const row: Profile = {
        id: input.id,
        email: input.email,
        display_name: input.display_name ?? null,
        role: input.role ?? 'member',
        created_at: now(),
      };
      db.profiles.push(row);
      return row;
    });
  }

  /* ---------- albums ---------- */
  async listAlbums({ viewerId }: { viewerId?: string | null }) {
    const db = await load();
    return db.albums
      .filter((a) => a.visibility === 'public' || (viewerId && a.owner_id === viewerId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getAlbum(id: string) {
    return (await load()).albums.find((a) => a.id === id) ?? null;
  }
  async createAlbum(input: Partial<Album> & { owner_id: string; title: string }) {
    return mutate((db) => {
      const row: Album = {
        id: input.id ?? uid(),
        owner_id: input.owner_id,
        title: input.title,
        description: input.description ?? null,
        visibility: input.visibility ?? 'private',
        drive_folder_id: input.drive_folder_id ?? null,
        cover_photo_id: null,
        clustering_enabled: input.clustering_enabled ?? false,
        show_names_to_guests: input.show_names_to_guests ?? false,
        created_at: now(),
        updated_at: now(),
      };
      db.albums.push(row);
      return row;
    });
  }
  async updateAlbum(id: string, patch: Partial<Album>) {
    return mutate((db) => {
      const a = db.albums.find((x) => x.id === id);
      if (!a) throw new Error('album not found');
      Object.assign(a, patch, { updated_at: now() });
      return a;
    });
  }
  async deleteAlbum(id: string) {
    await mutate((db) => {
      db.albums = db.albums.filter((a) => a.id !== id);
      const photoIds = db.photos.filter((p) => p.album_id === id).map((p) => p.id);
      db.photos = db.photos.filter((p) => p.album_id !== id);
      db.faces = db.faces.filter((f) => !photoIds.includes(f.photo_id));
      db.share_links = db.share_links.filter((s) => s.album_id !== id);
    });
  }

  /* ---------- share links ---------- */
  async createShareLink(input: {
    album_id: string;
    expires_at?: string | null;
    daily_bytes_quota?: number | null;
    allow_download?: boolean;
  }) {
    return mutate((db) => {
      const row: ShareLink = {
        id: uid(),
        album_id: input.album_id,
        token: crypto.randomBytes(16).toString('base64url').slice(0, 21),
        expires_at: input.expires_at ?? null,
        revoked_at: null,
        view_count: 0,
        daily_bytes_quota: input.daily_bytes_quota ?? null,
        allow_download: input.allow_download ?? true,
        created_at: now(),
      };
      db.share_links.push(row);
      return row;
    });
  }
  async getShareLinkByToken(token: string) {
    return (await load()).share_links.find((s) => s.token === token) ?? null;
  }
  async listShareLinks(albumId: string) {
    return (await load()).share_links
      .filter((s) => s.album_id === albumId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async revokeShareLink(id: string) {
    await mutate((db) => {
      const s = db.share_links.find((x) => x.id === id);
      if (s) s.revoked_at = now();
    });
  }
  async bumpShareView(id: string) {
    await mutate((db) => {
      const s = db.share_links.find((x) => x.id === id);
      if (s) s.view_count += 1;
    });
  }

  /* ---------- photos ---------- */
  async listPhotos(q: PhotoQuery) {
    const db = await load();
    let items = db.photos.filter((p) => matchPhoto(p, q));
    if (q.personId) {
      const ids = new Set(
        db.faces
          .filter((f) => f.person_id === q.personId || this.clusterPerson(db, f) === q.personId)
          .map((f) => f.photo_id),
      );
      items = items.filter((p) => ids.has(p.id));
    }
    const total = items.length;
    items = sortPhotos([...items], q.order);
    const offset = q.offset ?? 0;
    const limit = q.limit ?? items.length;
    return { items: items.slice(offset, offset + limit), total };
  }
  private clusterPerson(db: Snapshot, f: Face): string | null {
    if (!f.cluster_id) return null;
    return db.face_clusters.find((c) => c.id === f.cluster_id)?.person_id ?? null;
  }
  async getPhoto(id: string) {
    return (await load()).photos.find((p) => p.id === id) ?? null;
  }
  async getPhotosByIds(ids: string[]) {
    const set = new Set(ids);
    return (await load()).photos.filter((p) => set.has(p.id));
  }
  async findPhotoByDriveId(driveFileId: string) {
    return (await load()).photos.find((p) => p.drive_file_id === driveFileId) ?? null;
  }
  async createPhoto(input: NewPhoto) {
    return mutate((db) => {
      const row: Photo = {
        ...(input as Photo),
        id: input.id ?? uid(),
        face_count: input.face_count ?? 0,
        created_at: now(),
      };
      db.photos.push(row);
      return row;
    });
  }
  async updatePhoto(id: string, patch: Partial<Photo>) {
    return mutate((db) => {
      const p = db.photos.find((x) => x.id === id);
      if (!p) throw new Error('photo not found');
      Object.assign(p, patch);
      return p;
    });
  }
  async deletePhoto(id: string) {
    await mutate((db) => {
      db.photos = db.photos.filter((p) => p.id !== id);
      db.faces = db.faces.filter((f) => f.photo_id !== id);
    });
  }
  async photoFacets(albumId?: string | null) {
    const db = await load();
    const pool = albumId ? db.photos.filter((p) => p.album_id === albumId) : db.photos;
    const cameras = [...new Set(pool.map((p) => p.camera_model).filter(Boolean))] as string[];
    const lenses = [...new Set(pool.map((p) => p.lens_model).filter(Boolean))] as string[];
    return { cameras: cameras.sort(), lenses: lenses.sort() };
  }
  async countPhotosByStatus() {
    const db = await load();
    return db.photos.reduce<Record<string, number>>((acc, p) => {
      acc[p.index_status] = (acc[p.index_status] ?? 0) + 1;
      return acc;
    }, {});
  }

  /* ---------- faces ---------- */
  async insertFaces(rows: NewFace[]) {
    return mutate((db) => {
      const created = rows.map<Face>((r) => ({
        ...(r as Face),
        id: uid(),
        cluster_id: r.cluster_id ?? null,
        person_id: r.person_id ?? null,
        cluster_distance: r.cluster_distance ?? null,
        assigned_by: r.assigned_by ?? 'auto',
        created_at: now(),
      }));
      db.faces.push(...created);
      for (const photoId of new Set(created.map((f) => f.photo_id))) {
        const p = db.photos.find((x) => x.id === photoId);
        if (p) p.face_count = db.faces.filter((f) => f.photo_id === photoId).length;
      }
      return created;
    });
  }
  async getFace(id: string) {
    return (await load()).faces.find((f) => f.id === id) ?? null;
  }
  async updateFace(id: string, patch: Partial<Face>) {
    return mutate((db) => {
      const f = db.faces.find((x) => x.id === id);
      if (!f) throw new Error('face not found');
      Object.assign(f, patch);
      return f;
    });
  }
  async listFacesByPhoto(photoId: string) {
    return (await load()).faces.filter((f) => f.photo_id === photoId);
  }
  async listFacesByCluster(clusterId: string | null, ownerId: string) {
    const db = await load();
    const photoById = new Map(db.photos.map((p) => [p.id, p]));
    return db.faces
      .filter((f) => f.cluster_id === clusterId)
      .map<FaceWithPhoto | null>((f) => {
        const photo = photoById.get(f.photo_id);
        if (!photo || photo.owner_id !== ownerId) return null;
        const personId = f.person_id ?? this.clusterPerson(db, f);
        return {
          ...f,
          photo,
          person_name: db.persons.find((p) => p.id === personId)?.name ?? null,
        };
      })
      .filter((x): x is FaceWithPhoto => x !== null)
      .sort((a, b) => (b.cluster_distance ?? 0) - (a.cluster_distance ?? 0));
  }
  async countFaces(ownerId: string) {
    const db = await load();
    const mine = new Set(db.photos.filter((p) => p.owner_id === ownerId).map((p) => p.id));
    const faces = db.faces.filter((f) => mine.has(f.photo_id));
    return {
      total: faces.length,
      unclustered: faces.filter((f) => !f.cluster_id).length,
    };
  }
  async searchFaces(descriptor: number[], opts: { albumIds: string[]; limit: number }) {
    const db = await load();
    const allowed = new Set(
      db.photos.filter((p) => p.album_id && opts.albumIds.includes(p.album_id)).map((p) => p.id),
    );
    const matches: FaceMatch[] = [];
    for (const face of db.faces) {
      if (!allowed.has(face.photo_id)) continue;
      matches.push({ face, distance: euclidean(descriptor, face.descriptor) });
    }
    matches.sort((a, b) => a.distance - b.distance);
    return matches.slice(0, opts.limit);
  }
  async knnFaces(faceId: string, k: number, ownerId: string) {
    const db = await load();
    const target = db.faces.find((f) => f.id === faceId);
    if (!target) return [];
    const mine = new Set(db.photos.filter((p) => p.owner_id === ownerId).map((p) => p.id));
    return db.faces
      .filter((f) => f.id !== faceId && mine.has(f.photo_id))
      .map((f) => ({ id: f.id, distance: euclidean(target.descriptor, f.descriptor) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, k);
  }
  async listAllFaceIdsForRebuild(ownerId: string) {
    const db = await load();
    const mine = new Set(db.photos.filter((p) => p.owner_id === ownerId).map((p) => p.id));
    const locked = new Set(
      db.face_clusters.filter((c) => c.is_locked).map((c) => c.id),
    );
    return db.faces
      .filter((f) => mine.has(f.photo_id) && !(f.cluster_id && locked.has(f.cluster_id)))
      .map((f) => ({ id: f.id, descriptor: f.descriptor }));
  }
  async deleteFacesOfAlbum(albumId: string) {
    return mutate((db) => {
      const ids = new Set(db.photos.filter((p) => p.album_id === albumId).map((p) => p.id));
      const before = db.faces.length;
      db.faces = db.faces.filter((f) => !ids.has(f.photo_id));
      for (const p of db.photos) if (ids.has(p.id)) p.face_count = 0;
      return before - db.faces.length;
    });
  }
  async deleteFacesOfPerson(personId: string) {
    return mutate((db) => {
      const clusterIds = db.face_clusters
        .filter((c) => c.person_id === personId)
        .map((c) => c.id);
      const before = db.faces.length;
      db.faces = db.faces.filter(
        (f) => f.person_id !== personId && !(f.cluster_id && clusterIds.includes(f.cluster_id)),
      );
      db.face_clusters = db.face_clusters.filter((c) => c.person_id !== personId);
      db.persons = db.persons.filter((p) => p.id !== personId);
      return before - db.faces.length;
    });
  }

  /* ---------- clusters ---------- */
  async listClusters({ ownerId, named }: { ownerId: string; named?: boolean }) {
    const db = await load();
    const photoById = new Map(db.photos.map((p) => [p.id, p]));
    return db.face_clusters
      .filter((c) => c.owner_id === ownerId)
      .filter((c) => (named === undefined ? true : named ? !!c.person_id : !c.person_id))
      .map<ClusterSummary>((c) => {
        const cover =
          db.faces.find((f) => f.id === c.cover_face_id) ??
          db.faces.find((f) => f.cluster_id === c.id) ??
          null;
        return {
          ...c,
          face_count: db.faces.filter((f) => f.cluster_id === c.id).length,
          person_name: db.persons.find((p) => p.id === c.person_id)?.name ?? null,
          cover_photo_id: cover ? (photoById.get(cover.photo_id)?.id ?? null) : null,
          cover_bbox: cover
            ? { x: cover.bbox_x, y: cover.bbox_y, w: cover.bbox_w, h: cover.bbox_h }
            : null,
        };
      })
      .sort((a, b) => b.face_count - a.face_count);
  }
  async getCluster(id: string) {
    return (await load()).face_clusters.find((c) => c.id === id) ?? null;
  }
  async createCluster(input: {
    owner_id: string;
    centroid: number[];
    face_count?: number;
    cover_face_id?: string | null;
  }) {
    return mutate((db) => {
      const row: FaceCluster = {
        id: uid(),
        owner_id: input.owner_id,
        person_id: null,
        centroid: input.centroid,
        face_count: input.face_count ?? 0,
        cover_face_id: input.cover_face_id ?? null,
        is_locked: false,
        created_at: now(),
        updated_at: now(),
      };
      db.face_clusters.push(row);
      return row;
    });
  }
  async updateCluster(id: string, patch: Partial<FaceCluster>) {
    return mutate((db) => {
      const c = db.face_clusters.find((x) => x.id === id);
      if (!c) throw new Error('cluster not found');
      Object.assign(c, patch, { updated_at: now() });
      return c;
    });
  }
  async deleteCluster(id: string) {
    await mutate((db) => {
      db.face_clusters = db.face_clusters.filter((c) => c.id !== id);
      for (const f of db.faces) if (f.cluster_id === id) f.cluster_id = null;
    });
  }
  async nearestCluster(descriptor: number[], ownerId: string) {
    const db = await load();
    let best: { cluster: FaceCluster; distance: number } | null = null;
    for (const c of db.face_clusters) {
      if (c.owner_id !== ownerId) continue;
      const d = euclidean(descriptor, c.centroid);
      if (!best || d < best.distance) best = { cluster: c, distance: d };
    }
    return best;
  }
  async reassignFaces(fromClusterId: string, toClusterId: string | null) {
    return mutate((db) => {
      let n = 0;
      for (const f of db.faces) {
        if (f.cluster_id === fromClusterId) {
          f.cluster_id = toClusterId;
          n++;
        }
      }
      return n;
    });
  }
  async recountCluster(id: string) {
    await mutate((db) => {
      const c = db.face_clusters.find((x) => x.id === id);
      if (!c) return;
      const members = db.faces.filter((f) => f.cluster_id === id);
      c.face_count = members.length;
      if (!members.some((f) => f.id === c.cover_face_id)) {
        c.cover_face_id = members[0]?.id ?? null;
      }
      c.updated_at = now();
    });
  }

  /* ---------- persons ---------- */
  async listPersons(ownerId: string) {
    const db = await load();
    return db.persons
      .filter((p) => p.owner_id === ownerId)
      .map((p) => {
        const clusterIds = db.face_clusters
          .filter((c) => c.person_id === p.id)
          .map((c) => c.id);
        const photoIds = new Set(
          db.faces
            .filter(
              (f) => f.person_id === p.id || (f.cluster_id && clusterIds.includes(f.cluster_id)),
            )
            .map((f) => f.photo_id),
        );
        return { ...p, photo_count: photoIds.size };
      })
      .sort((a, b) => b.photo_count - a.photo_count);
  }
  async getPerson(id: string) {
    return (await load()).persons.find((p) => p.id === id) ?? null;
  }
  async createPerson(input: { owner_id: string; name: string }) {
    return mutate((db) => {
      const row: Person = {
        id: uid(),
        owner_id: input.owner_id,
        name: input.name,
        cover_face_id: null,
        created_at: now(),
      };
      db.persons.push(row);
      return row;
    });
  }
  async updatePerson(id: string, patch: Partial<Person>) {
    return mutate((db) => {
      const p = db.persons.find((x) => x.id === id);
      if (!p) throw new Error('person not found');
      Object.assign(p, patch);
      return p;
    });
  }
  async deletePerson(id: string) {
    await mutate((db) => {
      db.persons = db.persons.filter((p) => p.id !== id);
      for (const c of db.face_clusters) if (c.person_id === id) c.person_id = null;
      for (const f of db.faces) if (f.person_id === id) f.person_id = null;
    });
  }
  async photoIdsOfPerson(personId: string) {
    const db = await load();
    const clusterIds = db.face_clusters
      .filter((c) => c.person_id === personId)
      .map((c) => c.id);
    return [
      ...new Set(
        db.faces
          .filter(
            (f) => f.person_id === personId || (f.cluster_id && clusterIds.includes(f.cluster_id)),
          )
          .map((f) => f.photo_id),
      ),
    ];
  }

  /* ---------- jobs ---------- */
  async enqueueJob(type: JobType, payload: Record<string, unknown>) {
    return mutate((db) => {
      const row: Job = {
        id: uid(),
        type,
        payload,
        status: 'queued',
        attempts: 0,
        last_error: null,
        created_at: now(),
        updated_at: now(),
      };
      db.jobs.push(row);
      return row;
    });
  }
  async claimJobs(limit: number) {
    return mutate((db) => {
      const picked = db.jobs.filter((j) => j.status === 'queued').slice(0, limit);
      for (const j of picked) {
        j.status = 'running';
        j.attempts += 1;
        j.updated_at = now();
      }
      return picked.map((j) => ({ ...j }));
    });
  }
  async finishJob(id: string, status: 'done' | 'failed', error?: string) {
    await mutate((db) => {
      const j = db.jobs.find((x) => x.id === id);
      if (!j) return;
      j.status = status;
      j.last_error = error ?? null;
      j.updated_at = now();
    });
  }
  async listJobs(limit: number) {
    return (await load()).jobs
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, limit);
  }
  async jobCounts() {
    const db = await load();
    return db.jobs.reduce<Record<string, number>>((acc, j) => {
      acc[j.status] = (acc[j.status] ?? 0) + 1;
      return acc;
    }, {});
  }

  /* ---------- search feedback ---------- */
  async recordSearchFeedback(input: Omit<SearchFeedback, 'id' | 'created_at'>) {
    await mutate((db) => {
      db.search_feedback ??= [];
      db.search_feedback.push({ ...input, id: uid(), created_at: now() });
    });
  }
  async listSearchFeedback(limit: number) {
    return ((await load()).search_feedback ?? [])
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  /* ---------- download events ---------- */
  async recordDownload(input: Omit<DownloadEvent, 'id' | 'created_at'>) {
    await mutate((db) => {
      db.download_events.push({ ...input, id: uid(), created_at: now() });
    });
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
    const db = await load();
    const rows = db.download_events.filter(
      (e) =>
        e.created_at >= sinceISO &&
        (shareLinkId ? e.share_link_id === shareLinkId : true) &&
        (ipHash ? e.ip_hash === ipHash : true),
    );
    return {
      bytes: rows.reduce((s, r) => s + r.bytes_total, 0),
      events: rows.length,
    };
  }
  async monthlyBandwidth(ownerId: string) {
    const db = await load();
    const myAlbums = new Set(
      db.albums.filter((a) => a.owner_id === ownerId).map((a) => a.id),
    );
    const byMonth = new Map<string, number>();
    for (const e of db.download_events) {
      if (e.album_id && !myAlbums.has(e.album_id)) continue;
      const month = e.created_at.slice(0, 7);
      byMonth.set(month, (byMonth.get(month) ?? 0) + e.bytes_total);
    }
    return [...byMonth.entries()]
      .map(([month, bytes]) => ({ month, bytes }))
      .sort((a, b) => b.month.localeCompare(a.month));
  }
  async purgeOldDownloadEvents(days: number) {
    const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
    return mutate((db) => {
      const before = db.download_events.length;
      db.download_events = db.download_events.filter((e) => e.created_at >= cutoff);
      return before - db.download_events.length;
    });
  }
}
