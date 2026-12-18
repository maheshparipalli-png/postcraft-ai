-- Stage 6: Publishing Hub, Content Calendar & Engagement Intelligence
-- Adds human-approved studio_calendar_items, engagement_records, and links postcraft_publications
-- optionally to content_deliverables. Never enables unattended autonomous LinkedIn actions.

-- 1. Optional Studio deliverable linkage on postcraft_publications
alter table public.postcraft_publications
  add column if not exists deliverable_id uuid references public.content_deliverables(id) on delete set null;

create index if not exists postcraft_publications_deliverable_idx
  on public.postcraft_publications (deliverable_id)
  where deliverable_id is not null;

-- 2. Human-Approved Studio Content Calendar
create table if not exists public.studio_calendar_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.content_projects(id) on delete set null,
  deliverable_id uuid references public.content_deliverables(id) on delete set null,
  title text not null check (char_length(title) between 1 and 240),
  format text not null default 'text' check (format in ('text', 'poster', 'infographic', 'carousel', 'video', 'article', 'newsletter', 'presentation', 'guide', 'poll', 'discussion')),
  scheduled_date date not null,
  scheduled_time text not null default '09:00' check (scheduled_time ~ '^\d{2}:\d{2}$'),
  timezone text not null default 'Asia/Kolkata' check (char_length(timezone) between 2 and 80),
  status text not null default 'planned' check (status in ('planned', 'ready', 'approved', 'published', 'cancelled')),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists studio_calendar_items_user_date_idx
  on public.studio_calendar_items (user_id, scheduled_date asc, scheduled_time asc);

alter table public.studio_calendar_items enable row level security;
revoke all on public.studio_calendar_items from anon, authenticated;
grant select, insert, update, delete on public.studio_calendar_items to authenticated;

drop policy if exists "Users manage own studio calendar items" on public.studio_calendar_items;
create policy "Users manage own studio calendar items"
  on public.studio_calendar_items for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Engagement Records (Discussion Intelligence, Reply Drafts & Follow-Up Questions)
create table if not exists public.engagement_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_url text,
  post_excerpt text not null check (char_length(post_excerpt) between 10 and 12000),
  intent text not null default 'thoughtful_dialogue' check (char_length(intent) between 1 and 80),
  style text not null default 'Natural' check (char_length(style) between 1 and 80),
  discussion_summary text not null default '' check (char_length(discussion_summary) <= 2000),
  follow_up_questions jsonb not null default '[]'::jsonb check (jsonb_typeof(follow_up_questions) = 'array'),
  suggestions jsonb not null default '[]'::jsonb check (jsonb_typeof(suggestions) = 'array'),
  selected_comment text,
  created_at timestamptz not null default now()
);

create index if not exists engagement_records_user_created_idx
  on public.engagement_records (user_id, created_at desc);

alter table public.engagement_records enable row level security;
revoke all on public.engagement_records from anon, authenticated;
grant select, insert, update, delete on public.engagement_records to authenticated;

drop policy if exists "Users manage own engagement records" on public.engagement_records;
create policy "Users manage own engagement records"
  on public.engagement_records for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
