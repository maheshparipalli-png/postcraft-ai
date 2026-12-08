create table if not exists public.postcraft_carousel_idea_shortlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  shortlist_date date not null,
  status text not null default 'building'
    check (status in ('building', 'ready', 'empty', 'failed')),
  recommendations jsonb not null default '[]'::jsonb
    check (jsonb_typeof(recommendations) = 'array'),
  reviewed_candidate_count integer not null default 0
    check (reviewed_candidate_count >= 0),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, shortlist_date)
);

create index if not exists postcraft_carousel_idea_shortlists_date_idx
  on public.postcraft_carousel_idea_shortlists (shortlist_date desc);

alter table public.postcraft_carousel_idea_shortlists enable row level security;

drop policy if exists "users read own carousel idea shortlists"
  on public.postcraft_carousel_idea_shortlists;
create policy "users read own carousel idea shortlists"
  on public.postcraft_carousel_idea_shortlists
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.postcraft_carousel_idea_shortlists from anon, authenticated;
grant select on table public.postcraft_carousel_idea_shortlists to authenticated;
grant select, insert, update, delete on table public.postcraft_carousel_idea_shortlists to service_role;
