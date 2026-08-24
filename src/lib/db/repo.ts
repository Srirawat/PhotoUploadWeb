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
 * สัญญากลางของชั้นข้อมูล — มี 2 implementation:
 *  - `LocalRepo`    (src/lib/db/local.ts)    เก็บลงไฟล์ JSON ใช้ในโหมด demo
 *  - `SupabaseRepo` (src/lib/db/supabase.ts) เก็บลง Postgres + pgvector ตามสเปค §7
 *
 * ทุก method ถูกเรียกจากฝั่ง server เท่านั้น (route handler / server component)
 * — client ไม่เคยแตะ faces/face_clusters โดยตรง ตาม §7.1
 */
export interface Repo {
  /* profiles */
  getProfile(id: string): Promise<Profile | null>;
  getProfileByEmail(email: string): Promise<Profile | null>;
  upsertProfile(input: {
    id: string;
    email: string;
    display_name?: string | null;
    role?: Profile['role'];
  }): Promise<Profile>;

  /* albums */
  listAlbums(opts: { viewerId?: string | null }): Promise<Album[]>;
  getAlbum(id: string): Promise<Album | null>;
  createAlbum(input: Partial<Album> & { owner_id: string; title: string }): Promise<Album>;
  updateAlbum(id: string, patch: Partial<Album>): Promise<Album>;
  deleteAlbum(id: string): Promise<void>;

  /* share links */
  createShareLink(input: {
    album_id: string;
    expires_at?: string | null;
    daily_bytes_quota?: number | null;
    allow_download?: boolean;
  }): Promise<ShareLink>;
  getShareLinkByToken(token: string): Promise<ShareLink | null>;
  listShareLinks(albumId: string): Promise<ShareLink[]>;
  revokeShareLink(id: string): Promise<void>;
  bumpShareView(id: string): Promise<void>;

  /* photos */
  listPhotos(q: PhotoQuery): Promise<{ items: Photo[]; total: number }>;
  getPhoto(id: string): Promise<Photo | null>;
  getPhotosByIds(ids: string[]): Promise<Photo[]>;
  findPhotoByDriveId(driveFileId: string): Promise<Photo | null>;
  createPhoto(input: NewPhoto): Promise<Photo>;
  updatePhoto(id: string, patch: Partial<Photo>): Promise<Photo>;
  deletePhoto(id: string): Promise<void>;
  photoFacets(albumId?: string | null): Promise<{ cameras: string[]; lenses: string[] }>;
  countPhotosByStatus(): Promise<Record<string, number>>;

  /* faces */
  insertFaces(rows: NewFace[]): Promise<Face[]>;
  getFace(id: string): Promise<Face | null>;
  updateFace(id: string, patch: Partial<Face>): Promise<Face>;
  listFacesByPhoto(photoId: string): Promise<Face[]>;
  listFacesByCluster(clusterId: string | null, ownerId: string): Promise<FaceWithPhoto[]>;
  countFaces(ownerId: string): Promise<{ total: number; unclustered: number }>;
  /** ค้นหาใบหน้าที่ใกล้ descriptor ที่สุด จำกัดเฉพาะรูปในอัลบั้มที่ระบุ (§8.3) */
  searchFaces(
    descriptor: number[],
    opts: { albumIds: string[]; limit: number },
  ): Promise<FaceMatch[]>;
  /** kNN ภายในคลังของ owner — ใช้สร้าง sparse graph ตอน full rebuild (§8.5 ข.2) */
  knnFaces(
    faceId: string,
    k: number,
    ownerId: string,
  ): Promise<{ id: string; distance: number }[]>;
  listAllFaceIdsForRebuild(ownerId: string): Promise<{ id: string; descriptor: number[] }[]>;
  deleteFacesOfAlbum(albumId: string): Promise<number>;
  deleteFacesOfPerson(personId: string): Promise<number>;

  /* clusters */
  listClusters(opts: {
    ownerId: string;
    named?: boolean;
  }): Promise<ClusterSummary[]>;
  getCluster(id: string): Promise<FaceCluster | null>;
  createCluster(input: {
    owner_id: string;
    centroid: number[];
    face_count?: number;
    cover_face_id?: string | null;
  }): Promise<FaceCluster>;
  updateCluster(id: string, patch: Partial<FaceCluster>): Promise<FaceCluster>;
  deleteCluster(id: string): Promise<void>;
  nearestCluster(
    descriptor: number[],
    ownerId: string,
  ): Promise<{ cluster: FaceCluster; distance: number } | null>;
  reassignFaces(fromClusterId: string, toClusterId: string | null): Promise<number>;
  recountCluster(id: string): Promise<void>;

  /* persons */
  listPersons(ownerId: string): Promise<(Person & { photo_count: number })[]>;
  getPerson(id: string): Promise<Person | null>;
  createPerson(input: { owner_id: string; name: string }): Promise<Person>;
  updatePerson(id: string, patch: Partial<Person>): Promise<Person>;
  deletePerson(id: string): Promise<void>;
  photoIdsOfPerson(personId: string): Promise<string[]>;

  /* jobs */
  enqueueJob(type: JobType, payload: Record<string, unknown>): Promise<Job>;
  claimJobs(limit: number): Promise<Job[]>;
  finishJob(id: string, status: 'done' | 'failed', error?: string): Promise<void>;
  listJobs(limit: number): Promise<Job[]>;
  jobCounts(): Promise<Record<string, number>>;

  /* feedback จากปุ่ม "ไม่ใช่ฉัน" ในหน้า Face Search — ใช้ปรับ threshold ภายหลัง (§10.3) */
  recordSearchFeedback(
    input: Omit<SearchFeedback, 'id' | 'created_at'>,
  ): Promise<void>;
  listSearchFeedback(limit: number): Promise<SearchFeedback[]>;

  /* download events */
  recordDownload(input: Omit<DownloadEvent, 'id' | 'created_at'>): Promise<void>;
  downloadUsage(opts: {
    shareLinkId?: string | null;
    ipHash?: string;
    sinceISO: string;
  }): Promise<{ bytes: number; events: number }>;
  monthlyBandwidth(ownerId: string): Promise<{ month: string; bytes: number }[]>;
  purgeOldDownloadEvents(days: number): Promise<number>;
}
