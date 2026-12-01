-- Applied to production on 2026-12-01.
-- Remove the duplicate single-column index; the user_id-leading composite
-- index covered this foreign key at the time this migration was applied.
DROP INDEX IF EXISTS public.posts_user_id_idx;
