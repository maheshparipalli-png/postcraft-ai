create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
grant usage on schema auth to authenticated,service_role;
create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
create table auth.users(id uuid primary key);
create table public.profiles(user_id uuid primary key references auth.users(id) on delete cascade, role text not null default 'user', account_status text not null default 'active' check(account_status in ('active','suspended')));
create table public.billing_subscriptions(user_id uuid primary key references auth.users(id) on delete cascade,status text not null,trial_started_at timestamptz,trial_ends_at timestamptz,grace_ends_at timestamptz,razorpay_subscription_id text,razorpay_payment_id text,razorpay_customer_id text,razorpay_order_id text,payment_verified_at timestamptz,current_period_start timestamptz,checkout_lock_until timestamptz);
create table public.admin_audit_logs(id bigint generated always as identity,admin_user_id uuid not null references auth.users(id) on delete restrict,target_user_id uuid references auth.users(id) on delete set null,action text not null,reason text,metadata jsonb);
create table public.postcraft_schedules(user_id uuid primary key references auth.users(id) on delete cascade, enabled boolean);
do $$ declare t text; begin foreach t in array array['comment_review_queues','idea_radar_user_actions','linkedin_connections','postcard_cards','postcard_profiles','postcard_quote_usage','postcard_story_usage','postcard_v2_drafts','postcraft_carousel_idea_shortlists','postcraft_daily_drafts','postcraft_publications','postcraft_user_preferences','posts'] loop execute format('create table public.%I (user_id uuid references auth.users(id) on delete cascade)',t); end loop; end $$;
-- Simulate the real authenticated ownership policies.
do $$ declare t text; begin foreach t in array array['profiles','billing_subscriptions','postcraft_schedules','comment_review_queues','idea_radar_user_actions','linkedin_connections','postcard_cards','postcard_profiles','postcard_quote_usage','postcard_story_usage','postcard_v2_drafts','postcraft_carousel_idea_shortlists','postcraft_daily_drafts','postcraft_publications','postcraft_user_preferences','posts'] loop execute format('alter table public.%I enable row level security',t); execute format('create policy own_data on public.%I for select to authenticated using (user_id=(select auth.uid()))',t); end loop; end $$;
grant select,insert,update,delete on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
grant select on all tables in schema public to authenticated;
-- 1 super admin, 2 expired, 3 grace, 4 paid, 5 suspended, 6 never started, 7 former admin
insert into auth.users select ('00000000-0000-0000-0000-00000000000'||n)::uuid from generate_series(1,7)n;
insert into public.profiles(user_id,role,account_status) select id,case when id::text like '%1' then 'super_admin' else 'user' end,case when id::text like '%5' then 'suspended' else 'active' end from auth.users;
insert into public.billing_subscriptions(user_id,status,trial_started_at,trial_ends_at,grace_ends_at,razorpay_subscription_id) values
('00000000-0000-0000-0000-000000000002','trialing',now()-interval '20d',now()-interval '5d',now()-interval '2d',null),
('00000000-0000-0000-0000-000000000003','trialing',now()-interval '16d',now()-interval '1d',now()+interval '2d',null),
('00000000-0000-0000-0000-000000000004','active',null,null,null,'fixture-paid'),
('00000000-0000-0000-0000-000000000005','trialing',now()-interval '20d',now()-interval '5d',now()-interval '2d',null);
insert into public.postcraft_schedules select id,true from auth.users;
insert into public.postcard_cards select id from auth.users;
insert into public.admin_audit_logs(admin_user_id,target_user_id,action,reason) values('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000002','fixture_action','fixture');
