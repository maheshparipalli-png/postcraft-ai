-- Applied to production on 2026-12-01.
-- Remove six PostCard indexes not used by current application query patterns.
DROP INDEX IF EXISTS public.postcard_quote_pool_category_idx;
DROP INDEX IF EXISTS public.postcard_quote_usage_user_cooldown_idx;
DROP INDEX IF EXISTS public.postcard_story_usage_user_cooldown_idx;
DROP INDEX IF EXISTS public.postcard_cards_user_quote_hash_idx;
DROP INDEX IF EXISTS public.postcard_cards_user_story_hash_idx;
DROP INDEX IF EXISTS public.postcard_cards_image_storage_path_idx;
