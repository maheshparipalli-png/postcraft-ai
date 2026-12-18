# Database & Storage Plan

**Supabase Project Ref:** `zbrooqkufiaqoqtrdqrz` | **Postgres:** `17.6.1.166` (from `supabase/.temp/`)

---

## 1. Existing Schema Inventory & Confirmed Drift

### 1.1 Existing Versioned Migrations (29 in `0fbd586` + 2 in `75a4a9e`/`8cab5c2`)
- **Auth, Billing & Admin:** `profiles`, `billing_subscriptions`, `razorpay_webhook_events`, `admin_audit_logs`, `ai_provider_configs`, `ai_image_provider_configs`, `postcraft_user_preferences`.
- **Content & Publishing:** `posts`, `postcraft_daily_drafts`, `postcraft_schedules`, `postcraft_publications` (with partial unique reservation indexes), `postcard_profiles`, `postcard_cards`, `postcard_quote_pool`, `postcard_quote_usage`, `postcard_story_pool`, `postcard_story_usage`, `postcard_v2_drafts`.
- **Idea Radar & CommentCraft:** `idea_radar_sources`, `idea_radar_feed_items`, `idea_radar_ideas`, `idea_radar_angles`, `idea_radar_user_actions`, `idea_radar_refresh_leases`, `comment_review_queues`.
- **In `75a4a9e` / `8cab5c2` only (missing on `0fbd586`):**
  - `20261208180358_carousel_idea_daily_shortlists.sql` (`postcraft_carousel_idea_daily_shortlists` / `postcraft_carousel_idea_shortlists`)
  - `20261217123000_video_studio_storage.sql` (`video_projects`, `video_assets`, `video_generations`, `video_publications`, private `postcraft-videos` bucket)

### 1.2 Confirmed Schema Drift to Fix First
1. **Unmigrated columns on `idea_radar_feed_items`:** `20261202150000_temporal_event_intelligence_v3.sql` and `app/api/ideas/{trends,refresh}/route.ts` reference `story_cluster_key`, `story_cluster_confidence`, `source_key`, `source_domain`, `category_intelligence`, `topic_intelligence`, `intelligence_version`, `classified_at`—no migration in `supabase/migrations/` creates them (`ADD COLUMN IF NOT EXISTS` migration needed for reproducible fresh DBs).
2. **Unversioned `supabase/support_requests.sql`:** `support_requests` table is used by `app/help/contact/page.tsx` but lives outside `supabase/migrations/`. Move into a proper idempotent migration.
3. **Stale references to dropped CommentCraft tables:** `20261205133100_retire_legacy_commentcraft.sql` dropped `commentcraft_comments`, `commentcraft_posts`, `commentcraft_sources`, yet `app/admin/page.tsx` and `app/api/admin/users/[id]/route.ts` still query them.
4. **Live DB Verification Required:** Before running any new migration, inspect live remote schema on `zbrooqkufiaqoqtrdqrz` to verify whether `20261208180358` and `20261217123000` are already applied in production.

---

## 2. Target Unified PostCraft Studio Schema (Additive & Reusing Existing Tables)

Principle: **Extend cleanly via additive migrations**; preserve `profiles`, `billing_subscriptions`, `posts`, `postcard_v2_drafts`, `postcraft_publications`, `idea_radar_*`, `comment_review_queues`, and `video_*` during transition.

| Logical Entity | Table Strategy | Key Columns & Purpose |
|---|---|---|
| **Workspaces** | `workspaces` (new, optional multi-brand support; auto-provision 1 default personal workspace per user) | `id`, `owner_user_id`, `name`, `slug`, `created_at`, `updated_at` |
| **Brand Profiles** | `brand_profiles` (new; links/replaces `postcard_profiles` display fields over time) | `id`, `workspace_id`, `user_id`, `display_name`, `headline`, `photo_storage_path`, `audience`, `tone_rules` (jsonb), `voice_samples` (jsonb), `forbidden_phrases` (text[]) |
| **Content Projects** | `content_projects` (new central hub) | `id`, `user_id`, `workspace_id`, `brand_profile_id`, `title`, `source_kind` (`idea_radar` \| `url` \| `youtube` \| `document` \| `text` \| `inspiration`), `source_idea_id` (FK `idea_radar_ideas`), `status` (`intake` \| `analysing` \| `approved` \| `producing` \| `ready` \| `published` \| `archived`), `created_at`, `updated_at` |
| **Research Sources** | `research_sources` (new) | `id`, `project_id`, `user_id`, `url`, `title`, `publisher`, `content_source`, `extracted_text`, `claims` (jsonb: `verified_fact` \| `opinion` \| `gap`), `verified`, `license_notes`, `created_at` |
| **Content Strategies** | `content_strategies` (new) | `id`, `project_id`, `user_id`, `editorial_angles` (jsonb), `selected_angle`, `fact_gaps` (jsonb), `recommended_formats` (text[]), `approved_at`, `updated_at` |
| **Deliverables** | `content_deliverables` (new) | `id`, `project_id`, `user_id`, `format` (`text` \| `poster` \| `infographic` \| `carousel` \| `video` \| `article` \| `newsletter` \| `presentation` \| `guide` \| `poll`), `title`, `current_revision_id`, `status` (`draft` \| `approved` \| `scheduled` \| `published` \| `failed`), `legacy_post_id` (nullable FK `posts`), `legacy_video_project_id` (nullable FK `video_projects`), `created_at`, `updated_at` |
| **Content Revisions** | `content_revisions` (new immutable history) | `id`, `deliverable_id`, `user_id`, `revision_number`, `payload` (jsonb: post text, visual spec, slides, script), `ai_model`, `created_by_action`, `created_at` |
| **Story Scenes & Render Jobs** | Reuse/extend `video_projects` + `video_assets` + `video_generations` from `20261217123000`; add `render_jobs` (new durable queue) | `render_jobs`: `id`, `user_id`, `project_id`, `deliverable_id`, `status` (`queued` \| `claimed` \| `rendering` \| `validating` \| `completed` \| `failed` \| `cancelled`), `preset`, `attempt`, `worker_id`, `progress`, `output_asset_id`, `error_code`, `error_message`, `lease_until`, `created_at`, `updated_at` |
| **Inspiration Library** | `inspiration_items` (new) | `id`, `user_id`, `source_method` (`url` \| `text` \| `screenshot` \| `image` \| `pdf`), `source_url`, `raw_text`, `asset_path`, `analysis` (jsonb: hook, structure, storytelling, CTA), `tags` (text[]), `created_at` |
| **Publishing Records** | Reuse/extend `postcraft_publications` & `video_publications` (or add `deliverable_id` + `scheduled_for` + `media_type`) | Preserves active partial unique indexes preventing duplicate LinkedIn posts; tracks `publishing`, `published`, `uncertain`, `failed` |
| **Engagement Records** | Extend `comment_review_queues` + add `engagement_records` (new) | `id`, `user_id`, `source_url`, `post_excerpt`, `intent`, `style`, `suggestions` (jsonb), `selected_comment`, `created_at` |
| **Analytics Snapshots** | `analytics_snapshots` (new) | `id`, `user_id`, `publication_id`, `deliverable_id`, `source` (`linkedin_api` \| `user_import`), `impressions`, `reactions`, `comments`, `reposts`, `clicks`, `captured_at` |
| **AI Usage Records** | `ai_usage_records` (new) | `id`, `user_id`, `project_id`, `feature`, `provider`, `model`, `modality`, `status`, `latency_ms`, `tokens_in`, `tokens_out`, `error_kind`, `created_at` |

---

## 3. Storage Architecture & Security Rules

| Bucket | Access | Purpose | Owner & Path Policy |
|---|---|---|---|
| `postcraft-images` *(existing)* | `public = true` (keep for legacy `postcard_cards` backward compatibility only) | Existing public PostCard images | `${userId}/${YYYY-MM-DD}/${uuid}.png` |
| `postcraft-videos` *(from `8cab5c2`)* | **`public = false` (Private)** | Story Studio scene clips, TTS narration WAVs, subtitles, rendered MP4s (`500 MB` limit) | `${userId}/${projectId}/{uploads,scenes,narration,renders}/${uuid}.*`; RLS `(storage.foldername(name))[1] = auth.uid()::text`; short-lived signed URLs only |
| `postcraft-studio-private` *(new private bucket)* | **`public = false` (Private)** | Uploaded source docs (PDF/TXT/DOCX), Inspiration screenshots/PDFs, Brand photos, private visual/carousel exports | `${userId}/${projectId}/...`; strict MIME allowlist + magic-byte validation; never publicly enumerable |

**Mandatory Storage & DB Rules:**
- Every user-owned table enables RLS, revokes `anon` access, and enforces `auth.uid() = user_id` on `USING` and `WITH CHECK`.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to clients; worker nodes claim `render_jobs` via a `SECURITY DEFINER` / `service_role` lease RPC (mirroring `acquire_idea_radar_refresh_lease`).
- Add lifecycle cleanup for intermediate render assets and expired upload orphans.
