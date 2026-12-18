-- Stage 5: Story Studio Extensions & Durable Video Render Job Queue
-- Extends video_projects, video_assets, and private postcraft-videos bucket;
-- adds owner-scoped render_jobs table and service_role lease RPCs for isolated workers.

-- 1. Link Video Studio projects optionally to unified Content Studio projects and story settings
alter table public.video_projects
  add column if not exists studio_project_id uuid references public.content_projects(id) on delete set null,
  add column if not exists narrative_style text not null default 'explainer',
  add column if not exists voice_id text not null default 'af_heart',
  add column if not exists subtitle_mode text not null default 'soft_sub';

create index if not exists video_projects_studio_project_idx
  on public.video_projects (studio_project_id) where studio_project_id is not null;

-- 2. Allow still images & licensed audio tracks inside video_assets & private postcraft-videos bucket
alter table public.video_assets
  drop constraint if exists video_assets_kind_check;

alter table public.video_assets
  add constraint video_assets_kind_check
  check (kind in ('scene', 'narration', 'subtitle', 'render', 'upload', 'image', 'music'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'postcraft-videos',
  'postcraft-videos',
  false,
  524288000,
  array[
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'audio/wav',
    'audio/mpeg',
    'audio/ogg',
    'audio/mp4',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'application/x-subrip'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. Durable Render Jobs Queue (consumed by isolated FFmpeg + TTS background workers)
create table if not exists public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  studio_project_id uuid references public.content_projects(id) on delete set null,
  video_project_id uuid not null references public.video_projects(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'claimed', 'rendering', 'validating', 'completed', 'failed', 'cancelled')),
  preset text not null default 'portrait_1080' check (preset in ('portrait_1080', 'square_1080', 'landscape_1080', 'portrait_720', 'square_720', 'landscape_720')),
  voice_id text not null default 'af_heart' check (char_length(voice_id) between 1 and 80),
  tts_provider text not null default 'auto' check (tts_provider in ('auto', 'freellmapi', 'self_hosted', 'kokoro_free', 'custom_audio')),
  subtitle_mode text not null default 'soft_sub' check (subtitle_mode in ('none', 'soft_sub', 'burn_in')),
  music_asset_id uuid references public.video_assets(id) on delete set null,
  music_volume numeric not null default 0.18 check (music_volume >= 0 and music_volume <= 0.6),
  attempt integer not null default 0 check (attempt >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  worker_id text,
  progress integer not null default 0 check (progress between 0 and 100),
  output_asset_id uuid references public.video_assets(id) on delete set null,
  error_code text,
  error_message text check (error_message is null or char_length(error_message) <= 1000),
  lease_until timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists render_jobs_queue_idx
  on public.render_jobs (status, lease_until, created_at)
  where status in ('queued', 'claimed', 'rendering', 'validating');

create index if not exists render_jobs_owner_created_idx
  on public.render_jobs (user_id, created_at desc);

create index if not exists render_jobs_video_project_idx
  on public.render_jobs (video_project_id, created_at desc);

alter table public.render_jobs enable row level security;
revoke all on public.render_jobs from anon, authenticated;
grant select, insert, update on public.render_jobs to authenticated;
grant all on public.render_jobs to service_role;

drop policy if exists "Users read own render jobs" on public.render_jobs;
create policy "Users read own render jobs"
  on public.render_jobs for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create own render jobs" on public.render_jobs;
create policy "Users create own render jobs"
  on public.render_jobs for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users cancel own queued render jobs" on public.render_jobs;
create policy "Users cancel own queued render jobs"
  on public.render_jobs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Service-role atomic job claim & lease RPC for isolated background render workers
create or replace function public.acquire_render_job_lease(
  p_worker_id text,
  p_lease_seconds integer default 300
)
returns setof public.render_jobs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 4 then
    return;
  end if;

  select rj.id
  into v_job_id
  from public.render_jobs rj
  where (
    rj.status = 'queued'
    or (rj.status in ('claimed', 'rendering', 'validating') and rj.lease_until <= now())
  )
    and rj.attempt < rj.max_attempts
  order by rj.created_at asc
  for update skip locked
  limit 1;

  if v_job_id is null then
    return;
  end if;

  return query
  update public.render_jobs
  set status = 'claimed',
      worker_id = p_worker_id,
      attempt = attempt + 1,
      progress = 5,
      started_at = coalesce(started_at, now()),
      lease_until = now() + make_interval(secs => greatest(60, least(coalesce(p_lease_seconds, 300), 900))),
      updated_at = now()
  where id = v_job_id
  returning *;
end;
$$;

revoke all on function public.acquire_render_job_lease(text, integer) from public, anon, authenticated;
grant execute on function public.acquire_render_job_lease(text, integer) to service_role;
