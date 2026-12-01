-- Applied to production on 2026-12-01.
-- Narrow replacement index retaining coverage for posts.user_id foreign key.
CREATE INDEX IF NOT EXISTS idx_posts_user_id
  ON public.posts (user_id);
