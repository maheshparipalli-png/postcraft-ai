-- Run only in a disposable Supabase database with all Studio migrations applied.
-- Every fixture is transaction-scoped and rolled back.
begin;
insert into auth.users (id,email,aud,role,raw_user_meta_data,raw_app_meta_data)
values
 ('10000000-0000-4000-8000-000000000001','studio-stage8-a@example.invalid','authenticated','authenticated','{}','{}'),
 ('10000000-0000-4000-8000-000000000002','studio-stage8-b@example.invalid','authenticated','authenticated','{}','{}');

insert into public.workspaces(owner_user_id,name,slug)
select id,'Stage 8 fixture','stage8-fixture' from auth.users where email like 'studio-stage8-%@example.invalid';
insert into public.brand_profiles(user_id,workspace_id)
select owner_user_id,id from public.workspaces where slug='stage8-fixture';
insert into public.content_projects(user_id,workspace_id)
select owner_user_id,id from public.workspaces where slug='stage8-fixture';
insert into public.research_sources(user_id,project_id)
select user_id,id from public.content_projects where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.content_strategies(user_id,project_id)
select user_id,id from public.content_projects where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.content_deliverables(user_id,project_id,format)
select user_id,id,'text' from public.content_projects where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.content_revisions(user_id,deliverable_id,revision_number)
select user_id,id,1 from public.content_deliverables where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.inspiration_items(user_id,source_method)
select id,'text' from auth.users where email like 'studio-stage8-%@example.invalid';
insert into public.video_projects(user_id)
select id from auth.users where email like 'studio-stage8-%@example.invalid';
insert into public.render_jobs(user_id,video_project_id)
select user_id,id from public.video_projects where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.studio_calendar_items(user_id,title,scheduled_date)
select id,'Fixture',current_date from auth.users where email like 'studio-stage8-%@example.invalid';
insert into public.engagement_records(user_id,post_excerpt)
select id,'Stage 8 discussion fixture' from auth.users where email like 'studio-stage8-%@example.invalid';
insert into public.analytics_snapshots(user_id,title,impressions)
select id,'Fixture',12 from auth.users where email like 'studio-stage8-%@example.invalid';

-- Save the other user's project ID before switching to authenticated.
select set_config('stage8.other_project', (select id::text from public.content_projects
 where user_id='10000000-0000-4000-8000-000000000002' limit 1),true);

select set_config('stage8.other_video_project', (select id::text from public.video_projects
 where user_id='10000000-0000-4000-8000-000000000002' limit 1),true);
set local role authenticated;
do $$
declare
  actor uuid;
  other uuid;
  table_name text;
  owner_column text;
  own_rows integer;
  foreign_rows integer;
  changed_rows integer;
begin
  foreach actor in array array['10000000-0000-4000-8000-000000000001'::uuid,'10000000-0000-4000-8000-000000000002'::uuid] loop
    other := case when actor='10000000-0000-4000-8000-000000000001' then '10000000-0000-4000-8000-000000000002'::uuid else '10000000-0000-4000-8000-000000000001'::uuid end;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    foreach table_name in array array['workspaces','brand_profiles','content_projects','research_sources','content_strategies','content_deliverables','content_revisions','inspiration_items','render_jobs','studio_calendar_items','engagement_records','analytics_snapshots'] loop
      owner_column := case when table_name='workspaces' then 'owner_user_id' else 'user_id' end;
      execute format('select count(*) from public.%I where %I=$1',table_name,owner_column) into own_rows using actor;
      execute format('select count(*) from public.%I where %I=$1',table_name,owner_column) into foreign_rows using other;
      if own_rows < 1 or foreign_rows <> 0 then raise exception 'RLS read failure on % for fixture %',table_name,actor; end if;
      if has_table_privilege('public.' || table_name,'UPDATE') then
        execute format('update public.%I set id=id where %I=$1',table_name,owner_column) using other;
        get diagnostics changed_rows = row_count;
        if changed_rows <> 0 then raise exception 'Cross-user update on %',table_name; end if;
      end if;
      if has_table_privilege('public.' || table_name,'DELETE') then
        execute format('delete from public.%I where %I=$1',table_name,owner_column) using other;
        get diagnostics changed_rows = row_count;
        if changed_rows <> 0 then raise exception 'Cross-user deletion on %',table_name; end if;
      end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  begin
    insert into public.analytics_snapshots(user_id,project_id,title,impressions)
    values (auth.uid(), current_setting('stage8.other_project')::uuid,'Cross-user link',1);
    raise exception 'Cross-user analytics link accepted';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.render_jobs(user_id,video_project_id)
    values (auth.uid(), current_setting('stage8.other_video_project')::uuid);
    raise exception 'Cross-user render project link accepted';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.render_jobs set status='completed' where user_id=auth.uid();
    raise exception 'Authenticated user forged worker completion';
  exception when insufficient_privilege then
    null;
  end;
  update public.render_jobs set status='cancelled' where user_id=auth.uid();
  get diagnostics changed_rows = row_count;
  if changed_rows <> 1 then raise exception 'Own queued job could not be cancelled'; end if;
  update public.render_jobs set status='queued' where user_id=auth.uid();
  get diagnostics changed_rows = row_count;
  if changed_rows <> 1 then raise exception 'Own cancelled job could not be retried'; end if;
  update public.render_jobs set status='cancelled' where user_id='10000000-0000-4000-8000-000000000002';
  get diagnostics changed_rows = row_count;
  if changed_rows <> 0 then raise exception 'Cross-user job update accepted'; end if;
  raise notice 'Stage 8 two-user RLS and render write assertions passed';
end $$;
rollback;
