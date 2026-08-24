/** ชนิดข้อมูลกลาง — ตรงกับ schema ใน supabase/migrations/0001_init.sql (§7 ของสเปค) */

export type Role = 'owner' | 'member';
export type Visibility = 'private' | 'public';
export type IndexStatus =
  | 'pending'
  | 'processing'
  | 'awaiting_face'
  | 'indexed'
  | 'failed';
export type JobType =
  | 'drive_sync'
  | 'index_photo'
  | 'cluster_assign'
  | 'cluster_rebuild';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed';

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  role: Role;
  created_at: string;
}

export interface Album {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  visibility: Visibility;
  drive_folder_id: string | null;
  cover_photo_id: string | null;
  /** §12.2 — clustering ต้องเปิดเป็นรายอัลบั้ม ไม่ใช่เปิดทั้งระบบ */
  clustering_enabled: boolean;
  /** §12.2 — ชื่อคนที่ tag ไว้ไม่แสดงต่อ Guest เว้นแต่ Owner เลือกเปิด */
  show_names_to_guests: boolean;
  created_at: string;
  updated_at: string;
}

export interface ShareLink {
  id: string;
  album_id: string;
  token: string;
  expires_at: string | null;
  revoked_at: string | null;
  view_count: number;
  /** โควตา bytes/วัน ของลิงก์นี้ (null = ใช้ค่า default) */
  daily_bytes_quota: number | null;
  allow_download: boolean;
  created_at: string;
}

export interface Photo {
  id: string;
  album_id: string | null;
  owner_id: string;
  drive_file_id: string;
  filename: string;
  mime_type: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  thumb_path: string | null;
  blurhash: string | null;

  taken_at: string | null;
  camera_make: string | null;
  camera_model: string | null;
  lens_model: string | null;
  focal_length: number | null;
  aperture: number | null;
  shutter_speed: string | null;
  iso: number | null;
  orientation: number | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_altitude: number | null;
  exif_raw: Record<string, unknown> | null;

  index_status: IndexStatus;
  index_error: string | null;
  face_count: number;
  created_at: string;
}

export interface Person {
  id: string;
  owner_id: string;
  name: string;
  cover_face_id: string | null;
  created_at: string;
}

export interface FaceCluster {
  id: string;
  owner_id: string;
  person_id: string | null;
  centroid: number[];
  face_count: number;
  cover_face_id: string | null;
  is_locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface Face {
  id: string;
  photo_id: string;
  cluster_id: string | null;
  person_id: string | null;
  descriptor: number[];
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  detect_score: number | null;
  cluster_distance: number | null;
  assigned_by: 'auto' | 'manual';
  created_at: string;
}

export interface DownloadEvent {
  id: string;
  share_link_id: string | null;
  album_id: string | null;
  ip_hash: string;
  photo_count: number;
  bytes_total: number;
  created_at: string;
}

export interface SearchFeedback {
  id: string;
  photo_id: string;
  album_id: string | null;
  distance: number;
  bucket: 'match' | 'maybe';
  verdict: 'wrong';
  created_at: string;
}

export interface Job {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

/* ---------- shape ที่ใช้ส่งเข้า/ออกจาก repository ---------- */

export interface PhotoQuery {
  albumId?: string | null;
  albumIds?: string[];
  ownerId?: string;
  status?: IndexStatus;
  camera?: string;
  lens?: string;
  personId?: string;
  from?: string;
  to?: string;
  ids?: string[];
  limit?: number;
  offset?: number;
  order?: 'taken_desc' | 'taken_asc' | 'created_desc';
}

export interface FaceMatch {
  face: Face;
  distance: number;
}

export interface ClusterSummary extends FaceCluster {
  person_name: string | null;
  cover_photo_id: string | null;
  cover_bbox: { x: number; y: number; w: number; h: number } | null;
}

export interface FaceWithPhoto extends Face {
  photo: Photo;
  person_name: string | null;
}

export type NewPhoto = Omit<Photo, 'id' | 'created_at' | 'face_count'> &
  Partial<Pick<Photo, 'id' | 'face_count'>>;

export type NewFace = Omit<
  Face,
  'id' | 'created_at' | 'cluster_id' | 'person_id' | 'cluster_distance' | 'assigned_by'
> &
  Partial<Pick<Face, 'cluster_id' | 'person_id' | 'cluster_distance' | 'assigned_by'>>;
