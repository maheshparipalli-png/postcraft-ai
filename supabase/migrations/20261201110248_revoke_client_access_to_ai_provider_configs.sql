-- Applied to production on 2026-12-01.
-- These tables are accessed by trusted server-side code only.
REVOKE ALL PRIVILEGES ON TABLE public.ai_provider_configs FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.ai_image_provider_configs FROM anon, authenticated;
