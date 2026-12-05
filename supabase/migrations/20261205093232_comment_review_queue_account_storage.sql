-- Review Queue V1: one versioned, owner-private snapshot per account.
create table public.comment_review_queues (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  interests text not null default '',
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint review_queue_items_array check (jsonb_typeof(items) = 'array'),
  constraint review_queue_max_items check (case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) <= 40 else false end),
  constraint review_queue_size check (octet_length(items::text) <= 1200000),
  constraint review_queue_interest_length check (char_length(interests) <= 500)
);

alter table public.comment_review_queues enable row level security;
revoke all on public.comment_review_queues from anon, authenticated;
grant select, insert, update on public.comment_review_queues to authenticated;

create policy "Queue owners can read"
  on public.comment_review_queues for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Queue owners can create"
  on public.comment_review_queues for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Queue owners can update"
  on public.comment_review_queues for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
