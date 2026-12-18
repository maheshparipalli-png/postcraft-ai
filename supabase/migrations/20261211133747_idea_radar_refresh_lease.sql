-- Serialize Idea Radar refreshes across serverless instances.
create table if not exists public.idea_radar_refresh_leases (
  lease_key text primary key default 'global' check (lease_key = 'global'),
  owner text not null,
  lease_until timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.idea_radar_refresh_leases enable row level security;
grant usage on schema public to service_role;
revoke all on table public.idea_radar_refresh_leases from public, anon, authenticated;
grant all on table public.idea_radar_refresh_leases to service_role;

create or replace function public.acquire_idea_radar_refresh_lease(
  p_owner text,
  p_lease_seconds integer default 330
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_owner is null or length(trim(p_owner)) < 16 then
    return false;
  end if;

  insert into public.idea_radar_refresh_leases (lease_key, owner, lease_until, updated_at)
  values (
    'global',
    p_owner,
    now() + make_interval(secs => greatest(60, least(coalesce(p_lease_seconds, 330), 600))),
    now()
  )
  on conflict (lease_key) do update
    set owner = excluded.owner,
        lease_until = excluded.lease_until,
        updated_at = now()
    where public.idea_radar_refresh_leases.lease_until <= now();

  return found;
end;
$$;

create or replace function public.release_idea_radar_refresh_lease(p_owner text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.idea_radar_refresh_leases
  where lease_key = 'global'
    and owner = p_owner;

  return found;
end;
$$;

revoke all on function public.acquire_idea_radar_refresh_lease(text, integer) from public, anon, authenticated;
revoke all on function public.release_idea_radar_refresh_lease(text) from public, anon, authenticated;
grant execute on function public.acquire_idea_radar_refresh_lease(text, integer) to service_role;
grant execute on function public.release_idea_radar_refresh_lease(text) to service_role;
