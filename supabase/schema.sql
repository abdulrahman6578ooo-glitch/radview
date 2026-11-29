-- RadView optional cloud persistence schema (Supabase / PostgreSQL).
-- STATUS: planned. The app runs in local demo mode (IndexedDB) and does not connect to Supabase.
-- De-identified or synthetic data only.
create extension if not exists "pgcrypto";

create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  display_name text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);
create table patients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  patient_id text not null,          -- de-identified ID
  name text,                         -- de-identified / synthetic
  birth_date date,
  sex text,
  created_at timestamptz not null default now(),
  unique (owner_id, patient_id)
);
create table studies (
  id uuid primary key default gen_random_uuid(),
  patient_uuid uuid not null references patients(id) on delete cascade,
  study_instance_uid text not null unique,
  study_date date, description text, modality text, accession text,
  status text not null default 'unread' check (status in ('unread','viewed','draft','reported')),
  created_at timestamptz not null default now()
);
create table series (
  id uuid primary key default gen_random_uuid(),
  study_uuid uuid not null references studies(id) on delete cascade,
  series_instance_uid text not null unique,
  series_number int, description text, modality text, body_part text
);
create table instances (
  id uuid primary key default gen_random_uuid(),
  series_uuid uuid not null references series(id) on delete cascade,
  sop_instance_uid text not null unique,
  instance_number int, slice_position real, rows int, columns int,
  storage_path text                  -- path in Supabase Storage bucket "dicom"
);
create table measurements (
  id uuid primary key default gen_random_uuid(),
  study_uuid uuid not null references studies(id) on delete cascade,
  instance_uuid uuid references instances(id) on delete set null,
  user_id uuid references users(id),
  tool text not null, result jsonb not null, geometry jsonb,
  created_at timestamptz not null default now()
);
create table annotations (
  id uuid primary key default gen_random_uuid(),
  study_uuid uuid not null references studies(id) on delete cascade,
  instance_uuid uuid references instances(id) on delete set null,
  user_id uuid references users(id),
  kind text not null check (kind in ('text','arrow','marker','freehand')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create table reports (
  id uuid primary key default gen_random_uuid(),
  study_uuid uuid not null references studies(id) on delete cascade,
  user_id uuid references users(id),
  template text, fields jsonb not null,
  status text not null default 'draft' check (status in ('draft','final')),
  updated_at timestamptz not null default now()
);
create table user_preferences (
  user_id uuid primary key references users(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb   -- mouse bindings, cine fps, overlay, etc.
);
-- Row level security: each user sees only their own rows.
alter table patients enable row level security;
create policy patients_owner on patients using (owner_id = auth.uid()) with check (owner_id = auth.uid());
