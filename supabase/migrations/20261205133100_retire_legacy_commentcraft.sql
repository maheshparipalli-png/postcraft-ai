-- Retire the original CommentCraft persistence layer after replacing its UI with CommentCraft V2.
-- The user confirmed these legacy records do not need to be retained.
-- Drop child rows first; no CASCADE is used so unexpected dependencies stop this migration.
DROP TABLE IF EXISTS public.commentcraft_comments;
DROP TABLE IF EXISTS public.commentcraft_posts;
DROP TABLE IF EXISTS public.commentcraft_sources;
