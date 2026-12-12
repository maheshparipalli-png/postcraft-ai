\set ON_ERROR_STOP on
set role service_role;
do $$
declare a uuid:='00000000-0000-0000-0000-000000000001'; expired uuid:='00000000-0000-0000-0000-000000000002'; grace uuid:='00000000-0000-0000-0000-000000000003'; paid uuid:='00000000-0000-0000-0000-000000000004'; suspended uuid:='00000000-0000-0000-0000-000000000005'; fresh uuid:='00000000-0000-0000-0000-000000000006'; former uuid:='00000000-0000-0000-0000-000000000007'; claim uuid:='10000000-0000-0000-0000-000000000001'; j jsonb;
begin
  if public.archive_expired_trials()<>1 then raise exception 'Expected exactly one expired trial archive'; end if;
  if public.archive_expired_trials()<>0 then raise exception 'Archive not idempotent'; end if;
  if (select account_status from public.profiles where user_id=expired)<>'archived' then raise exception 'Expired not archived'; end if;
  if (select enabled from public.postcraft_schedules where user_id=expired) then raise exception 'Schedule still enabled'; end if;
  if (select account_status from public.profiles where user_id=grace)<>'active' or (select account_status from public.profiles where user_id=suspended)<>'suspended' then raise exception 'Grace/suspended incorrectly changed'; end if;
  if (public.admin_manage_account_lifecycle(a,paid,'delete','fixture',3)->>'error')<>'billing_protected' then raise exception 'Paid user was not protected'; end if;
  if (public.admin_manage_account_lifecycle(a,former,'delete','fixture',3)->>'error')<>'protected_account' then raise exception 'Former admin audit actor was not protected'; end if;
  if (public.admin_manage_account_lifecycle(fresh,expired,'delete','fixture',3)->>'error')<>'forbidden' then raise exception 'Unauthorized delete'; end if;
  if (public.admin_manage_account_lifecycle(a,suspended,'delete','fixture',3)->>'status')<>'recycle_bin' then raise exception 'Recycle action failed'; end if;
  if exists(select * from public.claim_due_account_purges(claim,10)) then raise exception 'Claim before recovery period'; end if;
  if (public.admin_manage_account_lifecycle(a,suspended,'restore','fixture',30)->>'status')<>'suspended' then raise exception 'Restore bypassed previous suspension'; end if;
  if (public.admin_manage_account_lifecycle(a,fresh,'delete','fixture',30)->>'status')<>'recycle_bin' then raise exception 'Schedule failed'; end if;
  if (select purge_after-deletion_requested_at from public.profiles where user_id=fresh)<>interval '30d' then raise exception 'Incorrect retention'; end if;
  begin
    insert into public.billing_subscriptions(user_id,status) values(fresh,'active');
    raise exception 'Recycle billing guard failed';
  exception when check_violation then null;
  end;
  update public.profiles set deletion_requested_at=now()-interval '31d',purge_after=now()-interval '1d' where user_id=fresh;
  if not exists(select * from public.claim_due_account_purges(claim,10) where user_id=fresh) then raise exception 'Due account not claimed'; end if;
  if exists(select * from public.claim_due_account_purges('10000000-0000-0000-0000-000000000002',10)) then raise exception 'Double claim'; end if;
  if (public.admin_manage_account_lifecycle(a,fresh,'restore','fixture',30)->>'error')<>'purge_in_progress' then raise exception 'Restore raced deletion'; end if;
  if not public.release_account_purge(fresh,claim,'fixture failure') then raise exception 'Purge failure not recorded'; end if;
  update public.billing_subscriptions set status='active',razorpay_subscription_id='fixture-restored' where user_id=expired;
  if (select account_status from public.profiles where user_id=expired)<>'active' then raise exception 'Paid archive not restored'; end if;
  if (select enabled from public.postcraft_schedules where user_id=expired) then raise exception 'Schedule resumed unexpectedly'; end if;
  if not exists(select 1 from public.admin_audit_logs where target_user_ref=expired and action='account_auto_archived') then raise exception 'Missing auto archive audit'; end if;
end $$;
reset role;
-- Test only in the isolated fixture database. Verify FK cascade and audit reference.
delete from auth.users where id='00000000-0000-0000-0000-000000000006';
do $$ begin
  if exists(select 1 from public.profiles where user_id='00000000-0000-0000-0000-000000000006') then raise exception 'Purge profile retained'; end if;
  if not exists(select 1 from public.admin_audit_logs where target_user_ref='00000000-0000-0000-0000-000000000006' and target_user_id is null and action='account_deletion_scheduled') then raise exception 'Audit reference lost'; end if;
  if has_function_privilege('authenticated','public.admin_manage_account_lifecycle(uuid,uuid,text,text,integer)','EXECUTE') or has_function_privilege('anon','public.claim_due_account_purges(uuid,integer)','EXECUTE') then raise exception 'Public RPC privilege leaked'; end if;
end $$;
-- Archived users cannot access the product through RLS, even using a JWT directly.
update public.profiles set account_status='archived' where user_id='00000000-0000-0000-0000-000000000003';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
if exists(select 1 from public.postcard_cards) then raise exception 'Archived user still sees cards'; end if;
if not exists(select 1 from public.profiles) or not exists(select 1 from public.billing_subscriptions) then raise exception 'Archived user lost own billing status'; end if;
end $$;
reset role;
select 'Lifecycle fixture assertions passed' as result;
