-- Applied to production; timestamp matches Supabase migration history.
ALTER TABLE public.billing_subscriptions
  ADD COLUMN IF NOT EXISTS razorpay_event_created_at timestamptz;
