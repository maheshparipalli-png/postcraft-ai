-- Stage 7: LinkedIn Performance Analytics Snapshots
-- Stores user-imported or authorized LinkedIn performance snapshots linked optionally
-- to postcraft_publications, content_deliverables, and content_projects.
-- PostCraft never fabricates analytics metrics.

create table if not exists public.analytics_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  publication_id uuid references public.postcraft_publications(id) on delete set null,
  deliverable_id uuid references public.content_deliverables(id) on delete set null,
  project_id uuid references public.content_projects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 240),
  format text not null default 'text' check (format in ('text', 'poster', 'infographic', 'carousel', 'video', 'article', 'newsletter', 'presentation', 'guide', 'poll', 'discussion')),
  topic text not null default '' check (char_length(topic) <= 160),
  hook_style text not null default '' check (char_length(hook_style) <= 120),
  source text not null default 'user_import' check (source in ('user_import', 'linkedin_export', 'linkedin_api')),
  impressions integer not null default 0 check (impressions >= 0),
  reactions integer not null default 0 check (reactions >= 0),
  comments integer not null default 0 check (comments >= 0),
  reposts integer not null default 0 check (reposts >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  audience_notes text not null default '' check (char_length(audience_notes) <= 2000),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists analytics_snapshots_user_captured_idx
  on public.analytics_snapshots (user_id, captured_at desc);

create index if not exists analytics_snapshots_user_format_idx
  on public.analytics_snapshots (user_id, format);

alter table public.analytics_snapshots enable row level security;
revoke all on public.analytics_snapshots from anon, authenticated;
grant select, insert, update, delete on public.analytics_snapshots to authenticated;

drop policy if exists "Users manage own analytics snapshots" on public.analytics_snapshots;
create policy "Users manage own analytics snapshots"
  on public.analytics_snapshots for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (publication_id is null or exists (
      select 1 from public.postcraft_publications p
      where p.id = analytics_snapshots.publication_id and p.user_id = (select auth.uid())
    ))
    and (deliverable_id is null or exists (
      select 1 from public.content_deliverables d
      where d.id = analytics_snapshots.deliverable_id and d.user_id = (select auth.uid())
    ))
    and (project_id is null or exists (
      select 1 from public.content_projects p
      where p.id = analytics_snapshots.project_id and p.user_id = (select auth.uid())
    ))
  );
