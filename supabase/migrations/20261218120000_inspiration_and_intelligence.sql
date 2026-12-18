-- Stage 3: LinkedIn Inspiration Library (Manual Import Only)
-- Stores user-imported LinkedIn references, private uploaded assets, and AI structural analysis.

create table if not exists public.inspiration_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  title text not null default 'LinkedIn Reference' check (char_length(title) between 1 and 240),
  author_label text not null default '' check (char_length(author_label) <= 160),
  source_method text not null check (source_method in ('url', 'text', 'screenshot', 'image', 'pdf')),
  source_url text,
  raw_text text not null default '' check (char_length(raw_text) <= 50000),
  asset_path text,
  format_detected text not null default 'text' check (format_detected in ('text', 'image', 'carousel_pdf', 'video', 'article', 'poll', 'mixed')),
  analysis jsonb not null default '{}'::jsonb check (jsonb_typeof(analysis) = 'object'),
  tags text[] not null default '{}'::text[],
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inspiration_items_asset_owner check (
    asset_path is null or split_part(asset_path, '/', 1) = user_id::text
  )
);

create index if not exists inspiration_items_user_created_idx
  on public.inspiration_items (user_id, created_at desc);

create index if not exists inspiration_items_tags_gin_idx
  on public.inspiration_items using gin (tags);

alter table public.inspiration_items enable row level security;
revoke all on public.inspiration_items from anon, authenticated;
grant select, insert, update, delete on public.inspiration_items to authenticated;

drop policy if exists "Users manage own inspiration items" on public.inspiration_items;
create policy "Users manage own inspiration items"
  on public.inspiration_items for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
