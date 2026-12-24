-- Global curated opportunities and private candidate revisions. Server writes only.
create table public.statement_library (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid references auth.users on delete cascade,
 fingerprint text not null,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 created_at timestamptz not null default now(),
 unique nulls not distinct(owner_id,fingerprint)
);
create index statement_recent on public.statement_library(owner_id,created_at desc);
create table public.statement_work (
 owner_id uuid not null references auth.users on delete cascade,
 candidate uuid not null references public.statement_library on delete cascade,
 state jsonb not null,
 updated_at timestamptz not null default now(),
 primary key(owner_id,candidate)
);
create table public.statement_runs(day date primary key, started timestamptz default now(), finished boolean default false);
alter table public.statement_runs enable row level security;
alter table public.statement_library enable row level security;
alter table public.statement_work enable row level security;
revoke all on public.statement_library, public.statement_work, public.statement_runs from anon, authenticated;
grant all on public.statement_library, public.statement_work, public.statement_runs to service_role;
