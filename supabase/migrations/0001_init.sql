-- Photo Vault — schema ตามสเปค §7
-- รันด้วย: supabase db push  หรือ วางทั้งไฟล์ใน SQL Editor ของ Supabase

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ───────────────────────── profiles ─────────────────────────
create table if not exists profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  display_name text,
  role         text not null default 'member',   -- owner | member
  created_at   timestamptz not null default now()
);

-- ───────────────────────── albums ───────────────────────────
create table if not exists albums (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references profiles(id) on delete cascade,
  title           text not null,
  description     text,
  visibility      text not null default 'private',  -- private | public
  drive_folder_id text,
  cover_photo_id  uuid,
  -- §12.2 clustering ต้องเปิดเป็นรายอัลบั้ม ไม่ใช่เปิดทั้งระบบ
  clustering_enabled   boolean not null default false,
  -- §12.2 ชื่อคนที่ tag ไว้ ไม่แสดงต่อ Guest เว้นแต่ Owner เลือกเปิด
  show_names_to_guests boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ───────────────────────── share links ──────────────────────
create table if not exists share_links (
  id                uuid primary key default gen_random_uuid(),
  album_id          uuid not null references albums(id) on delete cascade,
  token             text not null unique,        -- nanoid 21 ตัวอักษร
  expires_at        timestamptz,                 -- null = ไม่หมดอายุ
  revoked_at        timestamptz,
  view_count        int not null default 0,
  daily_bytes_quota bigint,                      -- null = ใช้ค่า default ของระบบ
  allow_download    boolean not null default true,
  created_at        timestamptz not null default now()
);

create index if not exists share_links_album_idx on share_links(album_id);

-- ───────────────────────── photos ───────────────────────────
create table if not exists photos (
  id             uuid primary key default gen_random_uuid(),
  album_id       uuid references albums(id) on delete set null,
  owner_id       uuid not null references profiles(id) on delete cascade,
  drive_file_id  text not null unique,
  filename       text not null,
  mime_type      text,
  size_bytes     bigint,
  width          int,
  height         int,
  thumb_path     text,
  blurhash       text,

  taken_at       timestamptz,
  camera_make    text,
  camera_model   text,
  lens_model     text,
  focal_length   numeric,
  aperture       numeric,
  shutter_speed  text,
  iso            int,
  orientation    int,
  gps_lat        double precision,
  gps_lng        double precision,
  gps_altitude   numeric,
  exif_raw       jsonb,

  index_status   text not null default 'pending', -- pending|processing|awaiting_face|indexed|failed
  index_error    text,
  face_count     int not null default 0,

  created_at     timestamptz not null default now()
);

create index if not exists photos_album_idx    on photos(album_id);
create index if not exists photos_taken_at_idx on photos(taken_at desc);
create index if not exists photos_camera_idx   on photos(camera_model);
create index if not exists photos_lens_idx     on photos(lens_model);
create index if not exists photos_status_idx   on photos(index_status);

-- ───────────────────────── persons ──────────────────────────
create table if not exists persons (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references profiles(id) on delete cascade,
  name          text not null,
  cover_face_id uuid,
  created_at    timestamptz not null default now()
);

-- ───────────────────────── face clusters ────────────────────
create table if not exists face_clusters (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references profiles(id) on delete cascade,
  person_id     uuid references persons(id) on delete set null,
  centroid      vector(128) not null,
  face_count    int not null default 0,
  cover_face_id uuid,
  is_locked     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists clusters_person_idx on face_clusters(person_id);
create index if not exists clusters_count_idx  on face_clusters(face_count desc);
create index if not exists clusters_centroid_idx on face_clusters
  using hnsw (centroid vector_l2_ops);

-- ───────────────────────── faces ────────────────────────────
create table if not exists faces (
  id               uuid primary key default gen_random_uuid(),
  photo_id         uuid not null references photos(id) on delete cascade,
  cluster_id       uuid references face_clusters(id) on delete set null,
  person_id        uuid references persons(id) on delete set null,
  descriptor       vector(128) not null,
  bbox_x           real not null,
  bbox_y           real not null,
  bbox_w           real not null,
  bbox_h           real not null,
  detect_score     real,
  cluster_distance real,
  assigned_by      text not null default 'auto',  -- auto | manual
  created_at       timestamptz not null default now()
);

create index if not exists faces_photo_idx   on faces(photo_id);
create index if not exists faces_person_idx  on faces(person_id);
create index if not exists faces_cluster_idx on faces(cluster_id);

-- ดัชนี vector search: L2 ให้ตรงกับระยะที่ face-api.js ใช้
create index if not exists faces_descriptor_idx on faces
  using hnsw (descriptor vector_l2_ops);

-- ───────────────────────── download events ──────────────────
create table if not exists download_events (
  id            uuid primary key default gen_random_uuid(),
  share_link_id uuid references share_links(id) on delete cascade,
  album_id      uuid references albums(id) on delete cascade,
  ip_hash       text not null,                 -- hash ไม่เก็บ IP ดิบ (PDPA §12.2)
  photo_count   int not null,
  bytes_total   bigint not null,
  created_at    timestamptz not null default now()
);

create index if not exists dl_link_time_idx on download_events(share_link_id, created_at desc);
create index if not exists dl_ip_time_idx   on download_events(ip_hash, created_at desc);

-- ───────── feedback จากปุ่ม "ไม่ใช่ฉัน" ในหน้า Face Search (§10.3) ─────────
create table if not exists search_feedback (
  id         uuid primary key default gen_random_uuid(),
  photo_id   uuid not null references photos(id) on delete cascade,
  album_id   uuid references albums(id) on delete cascade,
  distance   double precision not null,
  bucket     text not null,       -- match | maybe
  verdict    text not null,       -- wrong
  created_at timestamptz not null default now()
);

create index if not exists feedback_time_idx on search_feedback(created_at desc);

-- ───────────────────────── jobs ─────────────────────────────
create table if not exists jobs (
  id         uuid primary key default gen_random_uuid(),
  type       text not null,   -- drive_sync | index_photo | cluster_assign | cluster_rebuild
  payload    jsonb not null,
  status     text not null default 'queued',  -- queued | running | done | failed
  attempts   int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jobs_status_idx on jobs(status, created_at);

-- ═════════════════════ RPC สำหรับ vector search ═════════════════════
-- เหตุผลที่ต้องเป็น RPC: §7.1 ห้าม client อ่าน faces/face_clusters ตรง ๆ
-- (กัน descriptor/centroid รั่ว) ทุกการค้นหาจึงผ่านฟังก์ชันที่คืนเฉพาะ
-- photo_id + distance ไม่คืนเวกเตอร์ออกไป

-- §8.3 ค้นหาใบหน้าในอัลบั้มที่ผู้ค้นมีสิทธิ์เข้าถึง
create or replace function search_faces(
  query_descriptor vector(128),
  album_ids        uuid[],
  match_limit      int default 200
)
returns table (
  face_id   uuid,
  photo_id  uuid,
  bbox_x    real,
  bbox_y    real,
  bbox_w    real,
  bbox_h    real,
  distance  double precision
)
language sql
security definer
set search_path = public
as $$
  select f.id, f.photo_id, f.bbox_x, f.bbox_y, f.bbox_w, f.bbox_h,
         (f.descriptor <-> query_descriptor)::double precision as distance
  from faces f
  join photos p on p.id = f.photo_id
  where p.album_id = any(album_ids)
  order by f.descriptor <-> query_descriptor
  limit match_limit;
$$;

-- §8.5 (ก) หา cluster ที่ centroid ใกล้ descriptor ที่สุด
create or replace function nearest_cluster(
  query_descriptor vector(128),
  p_owner_id       uuid
)
returns table (cluster_id uuid, distance double precision)
language sql
security definer
set search_path = public
as $$
  select c.id, (c.centroid <-> query_descriptor)::double precision
  from face_clusters c
  where c.owner_id = p_owner_id
  order by c.centroid <-> query_descriptor
  limit 1;
$$;

-- §8.5 (ข) kNN ของใบหน้าหนึ่งใบ ใช้สร้าง sparse graph ตอน full rebuild
create or replace function knn_faces(
  p_face_id  uuid,
  k          int,
  p_owner_id uuid
)
returns table (face_id uuid, distance double precision)
language sql
security definer
set search_path = public
as $$
  with target as (select descriptor from faces where id = p_face_id)
  select f.id, (f.descriptor <-> t.descriptor)::double precision
  from faces f
  join photos p on p.id = f.photo_id
  cross join target t
  where f.id <> p_face_id and p.owner_id = p_owner_id
  order by f.descriptor <-> t.descriptor
  limit k;
$$;

-- หยิบงานจากคิวแบบกันชนกันหลาย worker
create or replace function claim_jobs(batch int)
returns setof jobs
language sql
as $$
  update jobs
  set status = 'running', attempts = attempts + 1, updated_at = now()
  where id in (
    select id from jobs
    where status = 'queued'
    order by created_at
    limit batch
    for update skip locked
  )
  returning *;
$$;

create or replace function bump_share_view(p_id uuid)
returns void language sql as $$
  update share_links set view_count = view_count + 1 where id = p_id;
$$;

create or replace function recount_cluster(p_id uuid)
returns void language plpgsql as $$
declare n int;
begin
  select count(*) into n from faces where cluster_id = p_id;
  update face_clusters
    set face_count = n,
        cover_face_id = coalesce(
          (select id from faces where cluster_id = p_id and id = face_clusters.cover_face_id),
          (select id from faces where cluster_id = p_id order by cluster_distance nulls last limit 1)
        ),
        updated_at = now()
  where id = p_id;
end; $$;

-- ═════════════════════ Row Level Security (§7.1) ═════════════════════
alter table profiles        enable row level security;
alter table albums          enable row level security;
alter table photos          enable row level security;
alter table share_links     enable row level security;
alter table persons         enable row level security;
alter table faces           enable row level security;
alter table face_clusters   enable row level security;
alter table download_events enable row level security;
alter table jobs            enable row level security;
alter table search_feedback enable row level security;

drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles
  for select using (id = auth.uid());

drop policy if exists albums_read on albums;
create policy albums_read on albums
  for select using (visibility = 'public' or owner_id = auth.uid());

drop policy if exists albums_write on albums;
create policy albums_write on albums
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- photos สืบทอดสิทธิ์จากอัลบั้ม
drop policy if exists photos_read on photos;
create policy photos_read on photos
  for select using (
    owner_id = auth.uid()
    or exists (
      select 1 from albums a
      where a.id = photos.album_id and a.visibility = 'public'
    )
  );

drop policy if exists photos_write on photos;
create policy photos_write on photos
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists persons_own on persons;
create policy persons_own on persons
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists share_links_own on share_links;
create policy share_links_own on share_links
  for all using (
    exists (select 1 from albums a where a.id = share_links.album_id and a.owner_id = auth.uid())
  );

-- faces / face_clusters: ไม่มี policy เลย = client อ่านไม่ได้ทั้งตาราง
-- เข้าถึงได้เฉพาะผ่าน service role (route handler) หรือ RPC security definer ข้างบน
-- ตาม §7.1

-- download_events: เขียนจาก server เท่านั้น, owner อ่านของตัวเองได้
drop policy if exists dl_owner_read on download_events;
create policy dl_owner_read on download_events
  for select using (
    exists (select 1 from albums a where a.id = download_events.album_id and a.owner_id = auth.uid())
  );

-- jobs: server เท่านั้น (ไม่มี policy)

-- ═════════════════════ housekeeping ═════════════════════
-- §12.2 ลบ log ดาวน์โหลดอัตโนมัติหลัง 90 วัน (เรียกจาก /api/jobs/process)
create or replace function purge_old_download_events(days int default 90)
returns int language plpgsql as $$
declare n int;
begin
  delete from download_events where created_at < now() - (days || ' days')::interval;
  get diagnostics n = row_count;
  return n;
end; $$;
