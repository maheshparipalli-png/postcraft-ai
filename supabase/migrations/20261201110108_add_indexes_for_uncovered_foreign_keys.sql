-- Applied to production on 2026-12-01.
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_user_id
  ON public.admin_audit_logs (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_commentcraft_comments_post_id
  ON public.commentcraft_comments (post_id);
CREATE INDEX IF NOT EXISTS idx_commentcraft_posts_user_id
  ON public.commentcraft_posts (user_id);
CREATE INDEX IF NOT EXISTS idx_idea_radar_feed_items_source_id
  ON public.idea_radar_feed_items (source_id);
CREATE INDEX IF NOT EXISTS idx_idea_radar_ideas_feed_item_id
  ON public.idea_radar_ideas (feed_item_id);
CREATE INDEX IF NOT EXISTS idx_idea_radar_user_actions_idea_id
  ON public.idea_radar_user_actions (idea_id);
CREATE INDEX IF NOT EXISTS idx_postcard_quote_usage_quote_hash
  ON public.postcard_quote_usage (quote_hash);
CREATE INDEX IF NOT EXISTS idx_postcard_story_usage_story_hash
  ON public.postcard_story_usage (story_hash);
CREATE INDEX IF NOT EXISTS idx_support_requests_user_id
  ON public.support_requests (user_id);
