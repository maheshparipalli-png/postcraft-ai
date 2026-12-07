-- PostCard V2: owner-scoped, versioned account copies of individual drafts.
create table public.postcard_v2_drafts (
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_id uuid not null,
  draft jsonb not null,
  title text generated always as (draft->>'title') stored not null,
  origin text generated always as (draft->>'origin') stored not null,
  status text generated always as (draft->>'status') stored not null,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, draft_id),
  constraint postcard_v2_draft_object check (jsonb_typeof(draft) = 'object'),
  constraint postcard_v2_draft_identity check (coalesce(draft->>'id' = draft_id::text,false)),
  constraint postcard_v2_draft_version check (coalesce(draft->>'version' = '2',false)),
  constraint postcard_v2_draft_status check (status in ('draft','published')),
  constraint postcard_v2_draft_title_length check (char_length(title) <= 500),
  constraint postcard_v2_draft_origin_length check (char_length(origin) <= 100),
  constraint postcard_v2_draft_size check (octet_length(draft::text) <= 450000)
);
create index postcard_v2_draft_owner_updated_idx on public.postcard_v2_drafts (user_id, updated_at desc);
alter table public.postcard_v2_drafts enable row level security;
revoke all on public.postcard_v2_drafts from anon, authenticated;
grant select, insert, update, delete on public.postcard_v2_drafts to authenticated;
create policy "Owners read PostCard V2 drafts" on public.postcard_v2_drafts for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create PostCard V2 drafts" on public.postcard_v2_drafts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update PostCard V2 drafts" on public.postcard_v2_drafts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners remove unpublished PostCard V2 drafts" on public.postcard_v2_drafts for delete to authenticated using ((select auth.uid()) = user_id and status = 'draft');
