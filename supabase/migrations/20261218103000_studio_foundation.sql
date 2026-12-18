-- Stage 2: Unified PostCraft Studio Foundation
-- Additive tables preserving existing profiles, posts, postcard_profiles, postcard_v2_drafts,
-- video_projects, idea_radar_*, comment_review_queues, and postcraft_publications.

-- 1. Workspaces (personal default workspace auto-provisioned per user; multi-brand ready)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null check (char_length(slug) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, slug)
);

create index if not exists workspaces_owner_updated_idx
  on public.workspaces (owner_user_id, updated_at desc);

alter table public.workspaces enable row level security;
revoke all on public.workspaces from anon, authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;

drop policy if exists "Users manage own workspaces" on public.workspaces;
create policy "Users manage own workspaces"
  on public.workspaces for all to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

-- 2. Brand & Voice Profiles
create table if not exists public.brand_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  headline text not null default '' check (char_length(headline) <= 240),
  handle text not null default '' check (char_length(handle) <= 120),
  photo_storage_path text,
  audience text not null default '' check (char_length(audience) <= 500),
  industry text not null default '' check (char_length(industry) <= 160),
  tone_rules jsonb not null default '{}'::jsonb check (jsonb_typeof(tone_rules) = 'object'),
  voice_samples jsonb not null default '[]'::jsonb check (jsonb_typeof(voice_samples) = 'array'),
  forbidden_phrases text[] not null default '{}'::text[],
  is_default boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists brand_profiles_user_updated_idx
  on public.brand_profiles (user_id, updated_at desc);
create index if not exists brand_profiles_workspace_idx
  on public.brand_profiles (workspace_id);

alter table public.brand_profiles enable row level security;
revoke all on public.brand_profiles from anon, authenticated;
grant select, insert, update, delete on public.brand_profiles to authenticated;

drop policy if exists "Users manage own brand profiles" on public.brand_profiles;
create policy "Users manage own brand profiles"
  on public.brand_profiles for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Content Projects (Central hub linking 1 idea -> N formats)
create table if not exists public.content_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  brand_profile_id uuid references public.brand_profiles(id) on delete set null,
  title text not null default 'Untitled project' check (char_length(title) between 1 and 240),
  topic text not null default '' check (char_length(topic) <= 500),
  source_kind text not null default 'text' check (source_kind in ('idea_radar', 'url', 'youtube', 'document', 'text', 'inspiration')),
  source_idea_id uuid references public.idea_radar_ideas(id) on delete set null,
  status text not null default 'intake' check (status in ('intake', 'analysing', 'approved', 'producing', 'ready', 'published', 'archived')),
  summary text not null default '' check (char_length(summary) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists content_projects_user_updated_idx
  on public.content_projects (user_id, updated_at desc);
create index if not exists content_projects_workspace_idx
  on public.content_projects (workspace_id, status);

alter table public.content_projects enable row level security;
revoke all on public.content_projects from anon, authenticated;
grant select, insert, update, delete on public.content_projects to authenticated;

drop policy if exists "Users manage own content projects" on public.content_projects;
create policy "Users manage own content projects"
  on public.content_projects for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Research Sources (Evidence provenance attached to a content project)
create table if not exists public.research_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.content_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  url text,
  title text not null default '' check (char_length(title) <= 300),
  publisher text not null default '' check (char_length(publisher) <= 200),
  content_source text not null default 'user_note' check (content_source in ('article', 'youtube_transcript', 'youtube_description', 'youtube_metadata', 'document', 'user_note', 'linkedin_manual')),
  extracted_text text not null default '' check (char_length(extracted_text) <= 50000),
  claims jsonb not null default '[]'::jsonb check (jsonb_typeof(claims) = 'array'),
  verified boolean not null default false,
  license_notes text,
  created_at timestamptz not null default now()
);

create index if not exists research_sources_project_idx
  on public.research_sources (project_id, created_at);
create index if not exists research_sources_user_idx
  on public.research_sources (user_id);

alter table public.research_sources enable row level security;
revoke all on public.research_sources from anon, authenticated;
grant select, insert, update, delete on public.research_sources to authenticated;

drop policy if exists "Users manage own research sources" on public.research_sources;
create policy "Users manage own research sources"
  on public.research_sources for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Content Strategies (Shared angle + format advisor + gap prompts per project)
create table if not exists public.content_strategies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.content_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  editorial_angles jsonb not null default '[]'::jsonb check (jsonb_typeof(editorial_angles) = 'array'),
  selected_angle text not null default '' check (char_length(selected_angle) <= 1000),
  fact_gaps jsonb not null default '[]'::jsonb check (jsonb_typeof(fact_gaps) = 'array'),
  recommended_formats text[] not null default '{}'::text[],
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists content_strategies_user_idx
  on public.content_strategies (user_id);

alter table public.content_strategies enable row level security;
revoke all on public.content_strategies from anon, authenticated;
grant select, insert, update, delete on public.content_strategies to authenticated;

drop policy if exists "Users manage own content strategies" on public.content_strategies;
create policy "Users manage own content strategies"
  on public.content_strategies for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 6. Content Deliverables & Revisions
create table if not exists public.content_deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.content_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  format text not null check (format in ('text', 'poster', 'infographic', 'carousel', 'video', 'article', 'newsletter', 'presentation', 'guide', 'poll', 'discussion')),
  title text not null default 'Untitled deliverable' check (char_length(title) between 1 and 240),
  current_revision_id uuid,
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'published', 'failed')),
  legacy_post_id uuid references public.posts(id) on delete set null,
  legacy_video_project_id uuid references public.video_projects(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists content_deliverables_project_idx
  on public.content_deliverables (project_id, created_at);
create index if not exists content_deliverables_user_status_idx
  on public.content_deliverables (user_id, status, updated_at desc);

alter table public.content_deliverables enable row level security;
revoke all on public.content_deliverables from anon, authenticated;
grant select, insert, update, delete on public.content_deliverables to authenticated;

drop policy if exists "Users manage own content deliverables" on public.content_deliverables;
create policy "Users manage own content deliverables"
  on public.content_deliverables for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.content_revisions (
  id uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.content_deliverables(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision_number integer not null check (revision_number >= 1),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  ai_model text,
  created_by_action text not null default 'manual_edit' check (char_length(created_by_action) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (deliverable_id, revision_number)
);

create index if not exists content_revisions_deliverable_idx
  on public.content_revisions (deliverable_id, revision_number desc);
create index if not exists content_revisions_user_idx
  on public.content_revisions (user_id);

alter table public.content_revisions enable row level security;
revoke all on public.content_revisions from anon, authenticated;
grant select, insert on public.content_revisions to authenticated;

drop policy if exists "Users manage own content revisions" on public.content_revisions;
create policy "Users manage own content revisions"
  on public.content_revisions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'content_deliverables_current_revision_fk'
  ) then
    alter table public.content_deliverables
      add constraint content_deliverables_current_revision_fk
      foreign key (current_revision_id) references public.content_revisions(id) on delete set null;
  end if;
end $$;

-- 7. AI Usage Records (Telemetry logged server-side; no prompts or secrets stored)
create table if not exists public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  project_id uuid references public.content_projects(id) on delete set null,
  feature text not null check (char_length(feature) between 1 and 80),
  provider text not null check (char_length(provider) between 1 and 60),
  model text not null check (char_length(model) between 1 and 160),
  modality text not null default 'text' check (modality in ('text', 'vision', 'image', 'tts', 'stt', 'video')),
  status text not null check (status in ('ok', 'error', 'fallback_ok')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  tokens_in integer check (tokens_in is null or tokens_in >= 0),
  tokens_out integer check (tokens_out is null or tokens_out >= 0),
  error_kind text,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_records_created_idx
  on public.ai_usage_records (created_at desc);
create index if not exists ai_usage_records_user_created_idx
  on public.ai_usage_records (user_id, created_at desc);
create index if not exists ai_usage_records_project_idx
  on public.ai_usage_records (project_id) where project_id is not null;

alter table public.ai_usage_records enable row level security;
revoke all on public.ai_usage_records from anon, authenticated;
grant select on public.ai_usage_records to authenticated;
grant all on public.ai_usage_records to service_role;

drop policy if exists "Users read own AI usage records" on public.ai_usage_records;
create policy "Users read own AI usage records"
  on public.ai_usage_records for select to authenticated
  using ((select auth.uid()) = user_id);

-- 8. Private Studio Storage Bucket for uploaded source documents, inspiration media, brand photos & exports
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'postcraft-studio-private',
  'postcraft-studio-private',
  false,
  52428800,
  array[
    'application/pdf',
    'text/plain',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users read their private Studio files" on storage.objects;
create policy "Users read their private Studio files"
  on storage.objects for select to authenticated
  using (bucket_id = 'postcraft-studio-private' and (storage.foldername(name))[1] = (select auth.uid()::text));

drop policy if exists "Users upload into their private Studio folder" on storage.objects;
create policy "Users upload into their private Studio folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'postcraft-studio-private' and (storage.foldername(name))[1] = (select auth.uid()::text));

drop policy if exists "Users update their private Studio files" on storage.objects;
create policy "Users update their private Studio files"
  on storage.objects for update to authenticated
  using (bucket_id = 'postcraft-studio-private' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id = 'postcraft-studio-private' and (storage.foldername(name))[1] = (select auth.uid()::text));

drop policy if exists "Users delete their private Studio files" on storage.objects;
create policy "Users delete their private Studio files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'postcraft-studio-private' and (storage.foldername(name))[1] = (select auth.uid()::text));
