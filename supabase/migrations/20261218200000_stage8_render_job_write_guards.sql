-- Stage 8: allow authenticated users to submit and manage their own queued jobs,
-- while reserving worker-controlled fields and active transitions for service_role.
revoke insert, update on public.render_jobs from authenticated;
grant insert (
  user_id, studio_project_id, video_project_id, status, preset, voice_id,
  tts_provider, subtitle_mode, music_asset_id, music_volume
) on public.render_jobs to authenticated;
grant update (status, progress, error_code, error_message, lease_until, updated_at)
  on public.render_jobs to authenticated;

drop policy if exists "Users create own render jobs" on public.render_jobs;
create policy "Users create own render jobs" on public.render_jobs
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'queued'
    and exists (
      select 1 from public.video_projects v
      where v.id = render_jobs.video_project_id and v.user_id = (select auth.uid())
    )
    and (studio_project_id is null or exists (
      select 1 from public.content_projects p
      where p.id = render_jobs.studio_project_id and p.user_id = (select auth.uid())
    ))
    and (music_asset_id is null or exists (
      select 1 from public.video_assets a
      where a.id = render_jobs.music_asset_id
        and a.user_id = (select auth.uid())
        and a.project_id = render_jobs.video_project_id
        and a.rights_confirmed
    ))
  );

drop policy if exists "Users cancel own queued render jobs" on public.render_jobs;
create policy "Users cancel own queued render jobs" on public.render_jobs
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('queued', 'failed', 'cancelled')
  )
  with check (
    user_id = (select auth.uid())
    and lease_until is null
    and (
      status = 'cancelled'
      or (status = 'queued' and attempt < max_attempts and progress = 0
        and error_code is null and error_message is null and output_asset_id is null)
    )
  );
