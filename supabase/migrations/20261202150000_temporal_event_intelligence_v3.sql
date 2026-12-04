-- Temporal intelligence V3: separate event identity from story clusters.
alter table public.idea_radar_feed_items
  add column if not exists event_key text,
  add column if not exists event_confidence numeric,
  add column if not exists event_entities jsonb;

create index if not exists idea_radar_feed_items_event_key_published_idx
  on public.idea_radar_feed_items (event_key, published_at desc);

create index if not exists idea_radar_feed_items_event_entities_gin_idx
  on public.idea_radar_feed_items using gin (event_entities);

update public.idea_radar_feed_items
set event_key = coalesce(event_key, story_cluster_key),
    event_confidence = coalesce(event_confidence, story_cluster_confidence, 0.55),
    event_entities = coalesce(event_entities, '[]'::jsonb)
where event_key is null
   or event_confidence is null
   or event_entities is null;
