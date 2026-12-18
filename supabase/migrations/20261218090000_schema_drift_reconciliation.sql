-- Stage 1 Schema Drift Reconciliation:
-- Reconcile columns and tables referenced in application code that were missing or only present outside supabase/migrations.

-- 1. Reconcile idea_radar_feed_items columns written by temporal-story-layer & refresh route.
alter table public.idea_radar_feed_items
  add column if not exists source_key text,
  add column if not exists source_domain text,
  add column if not exists category_intelligence jsonb,
  add column if not exists topic_intelligence jsonb,
  add column if not exists story_cluster_key text,
  add column if not exists story_cluster_confidence numeric,
  add column if not exists intelligence_version text,
  add column if not exists classified_at timestamptz;

create index if not exists idea_radar_feed_items_story_cluster_idx
  on public.idea_radar_feed_items (story_cluster_key, published_at desc);

create index if not exists idea_radar_feed_items_source_key_idx
  on public.idea_radar_feed_items (source_key, published_at desc);

-- 2. Reconcile public.support_requests table and RLS policies into managed migrations.
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (char_length(category) between 2 and 80),
  subject text not null check (char_length(subject) between 2 and 200),
  email text not null check (char_length(email) between 3 and 320),
  message text not null check (char_length(message) between 10 and 5000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.support_requests enable row level security;

drop policy if exists "users can submit own support requests" on public.support_requests;
create policy "users can submit own support requests"
on public.support_requests
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "users can view own support requests" on public.support_requests;
create policy "users can view own support requests"
on public.support_requests
for select
to authenticated
using ((select auth.uid()) = user_id);
