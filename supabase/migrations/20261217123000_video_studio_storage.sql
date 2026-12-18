-- Private, owner-scoped Video Studio projects, generated media, and job history.
create table public.video_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled video',
  topic text not null default '',
  audience text not null default 'LinkedIn audience',
  aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16','16:9','1:1','4:5')),
  script text not null default '',
  scenes jsonb not null default '[]'::jsonb check (jsonb_typeof(scenes) = 'array'),
  source_records jsonb not null default '[]'::jsonb check (jsonb_typeof(source_records) = 'array'),
  status text not null default 'draft' check (status in ('draft','generating','rendering','ready','failed')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_projects_title_length check (char_length(title) <= 300),
  constraint video_projects_script_length check (char_length(script) <= 30000),
  constraint video_projects_scenes_size check (octet_length(scenes::text) <= 1000000),
  constraint video_projects_sources_size check (octet_length(source_records::text) <= 200000)
);
create index video_projects_owner_updated_idx on public.video_projects (user_id, updated_at desc);

create table public.video_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.video_projects(id) on delete cascade,
  kind text not null check (kind in ('scene','narration','subtitle','render','upload')),
  storage_path text not null unique,
  mime_type text not null,
  original_filename text,
  size_bytes bigint not null check (size_bytes > 0),
  scene_id text,
  source_url text,
  license_kind text check (license_kind is null or license_kind in ('owned','licensed','creative-commons','public-domain')),
  license_url text,
  creator text,
  attribution text,
  rights_confirmed boolean not null default false,
  provider text,
  model text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  constraint video_assets_owner_path check (split_part(storage_path, '/', 1) = user_id::text)
);
create index video_assets_project_created_idx on public.video_assets (project_id, created_at);
create index video_assets_expiry_idx on public.video_assets (expires_at) where expires_at is not null;

create table public.video_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  scene_id text,
  provider text not null,
  model text not null,
  prompt text not null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','cancelled')),
  output_asset_id uuid references public.video_assets(id) on delete set null,
  error_code text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_generations_prompt_length check (char_length(prompt) between 1 and 5000),
  constraint video_generations_error_length check (error_message is null or char_length(error_message) <= 1000)
);
create index video_generations_project_created_idx on public.video_generations (project_id, created_at desc);
create index video_generations_owner_created_idx on public.video_generations (user_id, created_at desc);

create table public.video_publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  asset_id uuid not null references public.video_assets(id) on delete cascade,
  caption text not null check (char_length(caption) between 1 and 3000),
  status text not null default 'uploading' check (status in ('uploading','uploaded','publishing','published','failed','uncertain')),
  linkedin_video_urn text,
  linkedin_post_urn text,
  error_message text,
  uploaded_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_publications_error_length check (error_message is null or char_length(error_message) <= 1000)
);
create index video_publications_owner_created_idx on public.video_publications (user_id, created_at desc);
create index video_publications_project_created_idx on public.video_publications (project_id, created_at desc);

alter table public.video_projects enable row level security;
alter table public.video_assets enable row level security;
alter table public.video_generations enable row level security;
alter table public.video_publications enable row level security;
revoke all on public.video_projects, public.video_assets, public.video_generations from anon, authenticated;
grant select, insert, update, delete on public.video_projects, public.video_assets, public.video_generations to authenticated;
grant select, insert, update on public.video_publications to authenticated;

create policy "Users manage own video projects" on public.video_projects
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage own video assets" on public.video_assets
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users read own generation history" on public.video_generations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create own generation history" on public.video_generations
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own generation history" on public.video_generations
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users read own video publication history" on public.video_publications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create own video publication history" on public.video_publications
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own video publication history" on public.video_publications
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('postcraft-videos', 'postcraft-videos', false, 524288000, array['video/mp4','video/webm','video/quicktime','audio/wav','audio/mpeg','text/plain','application/x-subrip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Users read their private Video Studio files" on storage.objects
  for select to authenticated using (bucket_id = 'postcraft-videos' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Users upload into their private Video Studio folder" on storage.objects
  for insert to authenticated with check (bucket_id = 'postcraft-videos' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Users update their private Video Studio files" on storage.objects
  for update to authenticated using (bucket_id = 'postcraft-videos' and (storage.foldername(name))[1] = (select auth.uid()::text)) with check (bucket_id = 'postcraft-videos' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Users delete their private Video Studio files" on storage.objects
  for delete to authenticated using (bucket_id = 'postcraft-videos' and (storage.foldername(name))[1] = (select auth.uid()::text));
