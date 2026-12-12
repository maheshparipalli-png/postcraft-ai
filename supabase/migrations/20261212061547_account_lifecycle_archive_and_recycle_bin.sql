-- Reversible application-level archive and administrator-requested recycle bin.
-- The migration itself does not move or delete any accounts.
alter table public.profiles drop constraint profiles_account_status_check;
alter table public.profiles add constraint profiles_account_status_check
  check (account_status in ('active','suspended','archived','recycle_bin','purging'));
alter table public.profiles
  add column archived_at timestamptz,
  add column deletion_requested_at timestamptz,
  add column purge_after timestamptz,
  add column recycle_previous_status text,
  add column purge_claim uuid,
  add column purge_claimed_at timestamptz,
  add column purge_error text;
alter table public.profiles add constraint profiles_recycle_fields_check check (
  (account_status in ('recycle_bin','purging') and deletion_requested_at is not null
    and purge_after > deletion_requested_at and recycle_previous_status in ('active','suspended','archived')
    and role='user')
  or (account_status not in ('recycle_bin','purging') and deletion_requested_at is null
    and purge_after is null and recycle_previous_status is null and purge_claim is null and purge_claimed_at is null));
alter table public.profiles add constraint profiles_archive_role_check check (account_status <> 'archived' or role='user');
create index profiles_lifecycle_due_idx on public.profiles(purge_after) where account_status in ('recycle_bin','purging');

-- Audit logs retain the original pseudonymous ID even when the live FK becomes null.
alter table public.admin_audit_logs alter column admin_user_id drop not null;
alter table public.admin_audit_logs add column target_user_ref uuid;
update public.admin_audit_logs set target_user_ref = target_user_id where target_user_id is not null;
create index admin_audit_logs_target_ref_idx on public.admin_audit_logs(target_user_ref);
create function public.set_audit_target_ref() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.target_user_ref is null then new.target_user_ref := new.target_user_id; end if;
  return new;
end $$;
create trigger audit_target_ref before insert on public.admin_audit_logs for each row execute function public.set_audit_target_ref();
revoke execute on function public.set_audit_target_ref() from public, anon, authenticated;

-- The authenticated user can still read their profile and billing record.
-- Existing ownership policies remain in force; these restrictive policies only
-- narrow access to product data for non-active accounts.
do $$
declare t text;
begin
  foreach t in array array['comment_review_queues','idea_radar_user_actions','linkedin_connections','postcard_cards','postcard_profiles','postcard_quote_usage','postcard_story_usage','postcard_v2_drafts','postcraft_carousel_idea_shortlists','postcraft_daily_drafts','postcraft_publications','postcraft_schedules','postcraft_user_preferences','posts'] loop
    execute format('create policy lifecycle_active_account on public.%I as restrictive for all to authenticated using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.account_status=''active'')) with check (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.account_status=''active''))', t);
  end loop;
end $$;

-- Conservative billing safety: paid/payment-linked/checkout-in-progress accounts
-- require separate resolution; never automatically cancel a payment or subscription.
create function public.account_lifecycle_billing_blocked(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists (
    select 1 from public.billing_subscriptions b where b.user_id=p_user and (
      b.status in ('active','past_due','suspended') or b.razorpay_subscription_id is not null
      or b.razorpay_payment_id is not null or b.razorpay_customer_id is not null or b.razorpay_order_id is not null or b.payment_verified_at is not null
      or b.current_period_start is not null or b.checkout_lock_until > now()
    )
  )
$$;
revoke execute on function public.account_lifecycle_billing_blocked(uuid) from public, anon, authenticated;
grant execute on function public.account_lifecycle_billing_blocked(uuid) to service_role;

create function public.admin_manage_account_lifecycle(p_actor uuid,p_target uuid,p_action text,p_reason text,p_retention_days integer default 30)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare target public.profiles%rowtype; next_status text; action_name text;
begin
  if not exists(select 1 from public.profiles where user_id=p_actor and role='super_admin' and account_status='active') or p_actor=p_target then
    return jsonb_build_object('ok',false,'error','forbidden');
  end if;
  if length(trim(coalesce(p_reason,''))) not between 1 and 500 or p_action is null or p_action not in ('archive','restore','delete') then
    return jsonb_build_object('ok',false,'error','invalid_request');
  end if;
  select * into target from public.profiles where user_id=p_target for update;
  if not found then return jsonb_build_object('ok',false,'error','not_found'); end if;
  if target.role <> 'user' then return jsonb_build_object('ok',false,'error','protected_account'); end if;
  if target.account_status='purging' then return jsonb_build_object('ok',false,'error','purge_in_progress'); end if;
  if p_action in ('archive','delete') then
    -- Lock the billing record, then recheck eligibility (a concurrent checkout may win).
    perform 1 from public.billing_subscriptions where user_id=p_target for update;
    if public.account_lifecycle_billing_blocked(p_target) then
      return jsonb_build_object('ok',false,'error','billing_protected');
    end if;
  end if;
  if p_action='archive' then
    if target.account_status <> 'active' then return jsonb_build_object('ok',false,'error','invalid_state'); end if;
    next_status := 'archived'; action_name := 'account_archived';
    update public.profiles set account_status=next_status,archived_at=now() where user_id=p_target;
  elsif p_action='delete' then
    if target.account_status not in ('active','suspended','archived') or p_retention_days is null or p_retention_days not in (3,7,14,30) then
      return jsonb_build_object('ok',false,'error','invalid_state');
    end if;
    if exists(select 1 from public.admin_audit_logs where admin_user_id=p_target) then
      return jsonb_build_object('ok',false,'error','protected_account');
    end if;
    next_status := 'recycle_bin'; action_name := 'account_deletion_scheduled';
    update public.profiles set account_status=next_status,deletion_requested_at=now(),
      purge_after=now()+make_interval(days=>p_retention_days),recycle_previous_status=target.account_status,
      purge_error=null where user_id=p_target;
  else
    if target.account_status='archived' then
      next_status := 'active'; action_name := 'account_restored';
    elsif target.account_status='recycle_bin' then
      next_status := target.recycle_previous_status; action_name := 'account_deletion_cancelled';
    else return jsonb_build_object('ok',false,'error','invalid_state'); end if;
    update public.profiles set account_status=next_status,
      archived_at=case when next_status='archived' then coalesce(archived_at,now()) else null end,
      deletion_requested_at=null,purge_after=null,recycle_previous_status=null,purge_claim=null,purge_claimed_at=null,purge_error=null
    where user_id=p_target;
  end if;
  if p_action in ('archive','delete') then
    update public.postcraft_schedules set enabled=false where user_id=p_target and enabled=true;
  end if;
  insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason,metadata)
    values(p_actor,p_target,action_name,trim(p_reason),jsonb_build_object('previous_status',target.account_status,'new_status',next_status,'retention_days',case when p_action='delete' then p_retention_days else null end));
  return jsonb_build_object('ok',true,'status',next_status);
end $$;
revoke execute on function public.admin_manage_account_lifecycle(uuid,uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.admin_manage_account_lifecycle(uuid,uuid,text,text,integer) to service_role;

create function public.archive_expired_trials() returns integer language plpgsql security invoker set search_path='' as $$
declare candidate uuid; archived integer:=0;
begin
  for candidate in
    select p.user_id from public.profiles p join public.billing_subscriptions b on b.user_id=p.user_id
      where p.role='user' and p.account_status='active'
        and b.status in ('trialing','grace','expired') and b.trial_started_at is not null
        and coalesce(b.grace_ends_at,b.trial_ends_at+interval '3 days') <= now()
      order by p.user_id limit 200 for update of p skip locked
  loop
    perform 1 from public.billing_subscriptions where user_id=candidate for update;
    if not public.account_lifecycle_billing_blocked(candidate) and exists(
      select 1 from public.billing_subscriptions b where b.user_id=candidate
      and b.status in ('trialing','grace','expired') and b.trial_started_at is not null
      and coalesce(b.grace_ends_at,b.trial_ends_at+interval '3 days')<=now()
    ) then
      update public.profiles set account_status='archived',archived_at=now() where user_id=candidate;
      update public.postcraft_schedules set enabled=false where user_id=candidate and enabled=true;
      insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason,metadata)
        values(null,candidate,'account_auto_archived','Trial and grace period expired',jsonb_build_object('previous_status','active','new_status','archived'));
      archived := archived + 1;
    end if;
  end loop;
  return archived;
end $$;
revoke execute on function public.archive_expired_trials() from public, anon, authenticated;
grant execute on function public.archive_expired_trials() to service_role;

-- Disallow billing changes during pending permanent deletion, including stale
-- checkout requests. Archived users may resume through the normal checkout.
create function public.guard_recycle_billing() returns trigger language plpgsql security invoker set search_path='' as $$
declare status text;
begin
  select account_status into status from public.profiles where user_id=new.user_id for share;
  if status in ('recycle_bin','purging') then
    raise exception 'Account is in the recycle bin' using errcode='23514';
  end if;
  return new;
end $$;
create trigger guard_recycle_billing before insert or update on public.billing_subscriptions
  for each row execute function public.guard_recycle_billing();
revoke execute on function public.guard_recycle_billing() from public, anon, authenticated;

create function public.reactivate_archived_paid_account() returns trigger language plpgsql security invoker set search_path='' as $$
declare restored uuid;
begin
  if new.status='active' and new.razorpay_subscription_id is not null then
    update public.profiles set account_status='active',archived_at=null where user_id=new.user_id and account_status='archived'
      returning user_id into restored;
    if restored is not null then
      insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason,metadata)
        values(null,restored,'account_auto_restored','Paid subscription activated',jsonb_build_object('previous_status','archived','new_status','active'));
    end if;
  end if;
  return new;
end $$;
create trigger reactivate_archived_paid_account after insert or update of status on public.billing_subscriptions
  for each row execute function public.reactivate_archived_paid_account();
revoke execute on function public.reactivate_archived_paid_account() from public, anon, authenticated;

-- A service-only atomic claim prevents a restore from racing permanent deletion.
-- No user is selected unless a superadmin explicitly scheduled the deletion.
create function public.claim_due_account_purges(p_claim uuid,p_limit integer default 10)
returns table(user_id uuid) language plpgsql security invoker set search_path='' as $$
declare candidate uuid;
begin
  if p_claim is null or p_limit is null or p_limit not between 1 and 20 then return; end if;
  for candidate in
    select p.user_id from public.profiles p where p.role='user'
      and p.purge_after<=now()
      and (p.account_status='recycle_bin' or (p.account_status='purging' and p.purge_claimed_at < now()-interval '1 hour'))
      and exists(select 1 from public.admin_audit_logs a where a.target_user_ref=p.user_id and a.action='account_deletion_scheduled' and a.admin_user_id is not null)
      order by p.purge_after limit p_limit for update skip locked
  loop
    perform 1 from public.billing_subscriptions b where b.user_id=candidate for update;
    if public.account_lifecycle_billing_blocked(candidate) or exists(select 1 from public.admin_audit_logs a where a.admin_user_id=candidate) then
      update public.profiles p set purge_error='Protected billing or administrator record; deletion blocked' where p.user_id=candidate;
      continue;
    end if;
    update public.profiles p set account_status='purging',purge_claim=p_claim,purge_claimed_at=now(),purge_error=null where p.user_id=candidate;
    insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason,metadata)
      values(null,candidate,'account_purge_started','Recycle bin retention elapsed',jsonb_build_object('claim',p_claim));
    user_id := candidate;
    return next;
  end loop;
end $$;
revoke execute on function public.claim_due_account_purges(uuid,integer) from public, anon, authenticated;
grant execute on function public.claim_due_account_purges(uuid,integer) to service_role;

create function public.release_account_purge(p_target uuid,p_claim uuid,p_reason text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.profiles set purge_error=left(p_reason,200)
    where user_id=p_target and account_status='purging' and purge_claim=p_claim;
  if not found then return false; end if;
  insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason)
    values(null,p_target,'account_purge_failed','Permanent deletion blocked; review recycle bin');
  return true;
end $$;
revoke execute on function public.release_account_purge(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.release_account_purge(uuid,uuid,text) to service_role;
