-- Applied to production on 2026-12-01.
-- Evaluate auth.uid() once per statement rather than once per row.
DROP POLICY IF EXISTS "users can view own billing subscription" ON public.billing_subscriptions;
CREATE POLICY "users can view own billing subscription"
ON public.billing_subscriptions
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "idea radar actions own rows" ON public.idea_radar_user_actions;
CREATE POLICY "idea radar actions own rows"
ON public.idea_radar_user_actions
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can view their own LinkedIn connection" ON public.linkedin_connections;
CREATE POLICY "Users can view their own LinkedIn connection"
ON public.linkedin_connections
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "users can submit own support requests" ON public.support_requests;
CREATE POLICY "users can submit own support requests"
ON public.support_requests
FOR INSERT
TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "users can view own support requests" ON public.support_requests;
CREATE POLICY "users can view own support requests"
ON public.support_requests
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);
