-- Applied to production on 2026-12-01.
-- Narrow replacement index retaining coverage for postcard_cards.user_id FK.
CREATE INDEX IF NOT EXISTS idx_postcard_cards_user_id
  ON public.postcard_cards (user_id);
