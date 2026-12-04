-- Applied to production on 2026-12-01.
-- Remove indexes reviewed against application query patterns and constraints.
DROP INDEX IF EXISTS public.linkedin_connections_user_id_idx;
DROP INDEX IF EXISTS public.postcraft_daily_drafts_user_date_idx;
DROP INDEX IF EXISTS public.ai_image_provider_configs_priority_idx;
DROP INDEX IF EXISTS public.posts_created_at_idx;
DROP INDEX IF EXISTS public.posts_status_idx;
DROP INDEX IF EXISTS public.posts_user_created_at_idx;
DROP INDEX IF EXISTS public.profiles_role_idx;
DROP INDEX IF EXISTS public.profiles_account_status_idx;
DROP INDEX IF EXISTS public.postcraft_user_preferences_interests_idx;
DROP INDEX IF EXISTS public.idea_radar_feed_items_category_idx;
DROP INDEX IF EXISTS public.idea_radar_ideas_status_idx;
DROP INDEX IF EXISTS public.idea_radar_user_actions_user_idx;
