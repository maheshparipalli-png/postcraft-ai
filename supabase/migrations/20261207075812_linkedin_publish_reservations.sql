-- Reserve publication identities before calling LinkedIn so concurrent requests cannot double-publish.
-- Existing history rows are confirmed publications and retain that state by default.
alter table public.postcraft_publications
  add column if not exists publish_status text not null default 'published';

alter table public.postcraft_publications
  alter column published_at drop not null;

alter table public.postcraft_publications
  drop constraint if exists postcraft_publications_publish_status_check;

alter table public.postcraft_publications
  add constraint postcraft_publications_publish_status_check
  check (publish_status in ('publishing', 'published', 'uncertain', 'failed'));

create unique index if not exists postcraft_publications_active_user_hash_uidx
  on public.postcraft_publications (user_id, content_hash)
  where publish_status in ('publishing', 'published', 'uncertain');

create unique index if not exists postcraft_publications_active_user_source_uidx
  on public.postcraft_publications (user_id, source_url)
  where source_url is not null
    and publish_status in ('publishing', 'published', 'uncertain');
