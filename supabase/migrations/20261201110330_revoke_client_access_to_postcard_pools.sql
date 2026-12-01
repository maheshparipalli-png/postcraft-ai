-- Applied to production on 2026-12-01.
-- Quote and story pools are accessed by trusted server-side code only.
REVOKE ALL PRIVILEGES ON TABLE public.postcard_quote_pool FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.postcard_story_pool FROM anon, authenticated;
