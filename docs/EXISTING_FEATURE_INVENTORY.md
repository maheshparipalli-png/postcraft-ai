# Existing Feature Inventory & Classification

**Audit Date:** 18 December 2026  
**Primary Inspected Tree:** `C:\Users\mahes\Documents\postcraft-ai` (`reconcile/idea-radar-20261209` @ `0fbd586` + uncommitted changes)  
**Cross-Checked Against:** Production deployment `8cab5c2` (`codex/ai-visual-explainer-production`) and `75a4a9e` (`fix/idea-radar-production-20261214`).

Classification legend:
- **Working**: Verified functional in code and tests.
- **Partially working**: Core path exists but has confirmed bugs, auth/handoff gaps, or branch divergence.
- **Broken**: Fails at runtime (missing endpoint, syntax error, or dropped DB table).
- **Incomplete**: Backend or UI exists without end-to-end wiring.
- **Duplicate**: Redundant route/component/UI section.
- **Requires integration**: Works standalone, needs integration into unified PostCraft Studio.

---

## 1. Discover & Research

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **Discover Home (`/`)** | `app/page.tsx`, `app/home-client.tsx`, `app/api/discover/route.ts` | **Working / Requires integration** | Auth + billing + interest-gated. Discovers from 17 RSS feeds + YouTube, excludes published URLs (`postcraft_publications`) & aggregators. Minor UX gap: `discoverIdeas()` has an empty `finally {}` block. |
| **Discover Editorial Stream** | `app/api/discover/editorial/stream/route.ts`, `lib/ai/editorial.ts` | **Working** | Verifies URL via `verifySourceUrl()`, enforces YouTube transcript requirement (`contentSource === "youtube_transcript"`), runs `generateEditorialDraft()` + optional card points. Note: `onPostToken` emits once after validation (`lib/ai/editorial.ts:1680`), not per token. |
| **Discover Editorial (Non-Stream)** | `app/api/discover/editorial/route.ts` | **Duplicate** | Unused by UI (`home-client.tsx` uses `/stream`); lacks `hasSufficientSourceEvidence` and YouTube transcript gate present in `/stream`. |
| **Interests Onboarding** | `app/interests/page.tsx`, `app/api/preferences/interests/route.ts` | **Working** | Reads/upserts `postcraft_user_preferences` (1–5 interests from `CONTENT_INTERESTS`). |
| **Source Verifier API** | `app/api/verify-source/route.ts`, `lib/research/verify-source.ts` | **Partially working** | SSRF-safe (`publicFetch`), JSON-LD `articleBody` (`lib/research/article-content.mjs`), YouTube transcript/ASR fallback. **Gap:** no route-level auth/billing check inside handler; no UI caller. |
| **Unused News Search Module** | `lib/research/news.ts` (`searchNews`) | **Duplicate / Unused** | Not called by `/api/discover` or `/api/ideas/refresh`. |

---

## 2. Idea Radar & Trends

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **Idea Radar Feed (`/ideas`)** | `app/ideas/page.tsx`, `app/api/ideas/route.ts`, `lib/idea-radar/freshness.ts` | **Partially working** (fixed in `75a4a9e`) | Local `0fbd586` filters to 3 days (`IDEA_RADAR_CURRENT_MAX_AGE_DAYS = 3`) + evergreen items. **Gaps in `0fbd586`:** `Mark Used` upserts `"used"` in `idea_radar_user_actions` but `GET /api/ideas` does not filter `"used"` items and UI does not reflect `used`; `Save` has no unsave toggle; LinkedIn publish does not auto-mark `"used"` (this was fixed in commit `6c58deb` on `75a4a9e` via `shouldShowIdeaInRadar` & `ideaId` on `/api/linkedin/publish`). |
| **Idea Radar Refresh & Cron** | `app/api/ideas/refresh/route.ts`, `vercel.json`, `20261211133747_idea_radar_refresh_lease.sql` | **Working** | Daily Vercel cron `0 8 * * *` (`GET` with `CRON_SECRET`/`IDEA_RADAR_REFRESH_SECRET`) + user `POST` with billing check and DB lease (`acquire_idea_radar_refresh_lease`). Reclassifies all current rows on every run. |
| **Idea Radar Angles (`action: "angles"` / `"generate-post"`)** | `app/api/ideas/route.ts`, `app/ideas/page.tsx:235` | **Incomplete / Dead UI** | Backend supports HMAC-signed `personalAngleId` and 3-angle generation, and `IdeasPage` defines `action(id, "angles")`, but **no button** renders it in the UI. |
| **Idea Radar Clusters** | `app/ideas/page.tsx` (`432-475`, `620-680`), `app/api/ideas/route.ts:106-137` | **Duplicate / Frequently Empty** | Uncommitted diff added a second cluster grid ("Stories with a shared thread") consuming the exact same `clusters` state as "Ideas that belong together". Strict `similarity()` gate + 3-day window + `stories.length > 1` filter often yields `[]`. |
| **Trend Intelligence & AI Opportunity** | `app/api/ideas/trends/route.ts`, `app/api/ideas/opportunity/route.ts`, `lib/idea-radar/trend-intelligence.mjs` | **Working** | Temporal story layer (`event_key`, `story_cluster_key`, 3-day window), deterministic trend explanations, one-click story/trend draft generation, AI batch scoring. |
| **Social Radar** | `app/ideas/social-radar.tsx`, `app/api/ideas/social/route.ts`, `lib/idea-radar/social-providers.ts` | **Working** (env-dependent) | HN works directly; YouTube uses `YOUTUBE_DATA_API_KEY` or stored `idea_radar_feed_items`; X requires `X_BEARER_TOKEN`; Instagram hardcoded `"not-configured"` (awaiting Meta App Review). |

---

## 3. Writer & Content Creation

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **Writer (`/create`)** | `app/create/page.tsx`, `app/api/ai/route.ts`, `lib/ai/write-refinement.mjs` | **Partially working** | Uncommitted diff separates `manualEditorial` (URL/source -> post) and `manualInstruction` (user draft refinement). **Gaps:** (1) `POST /api/ai` removed handler-level `getBillingAccess()` check (relies solely on `proxy.ts`); (2) `continueToPostCard()` discards `data.article`, `data.selectedAngle`, `data.cardPoints`, `data.cardTakeaway` and hardcodes `origin: "create"`, `headline: "Your LinkedIn post"`; (3) No "Save to Workspace" button. |
| **Shared Editorial Engine** | `lib/ai/editorial.ts`, `lib/ai/editorial-*.mjs`, `lib/ai/response-quality.mjs` | **Partially working** | Strong 10-point quality gate + repair passes. **Bug in local diff:** `generateCandidate` & `repairPass` pass `minPostWords: 100` without `format: "json"`, while `responseQualityIssue()` checks `parseStructuredJsonObject(text)?.post` — causing OpenAI-compatible providers to reject valid plain-text outputs. Also `qualityRetryModel()` uses `"qwen/qwen3.8-27b"` whereas `freellmapi-models.json` lists `"qwen3.8-27b"`. Unused `lib/ai/editorial-prompts.ts`. |

---

## 4. PostCard, Visuals & Carousels

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **PostCard V2 Composer (`/postcard-v2`)** | `app/postcard-v2/composer.tsx`, `lib/postcard/card-layout.ts`, `lib/postcard/png.ts`, `app/api/postcard-v2/*` | **Working / Core Engine** | 6 layouts (`news`, `insights`, `data`, `trend`, `perspective`, `headline`), 7 themes, 3 formats (`1080x1080`, `1080x1350`, `1200x628`), browser SVG->PNG export, AI polish (`/polish`), commentary-only visual (`/visual`), optimistic-locking account drafts (`postcard_v2_drafts`), localStorage drafts. |
| **Carousel Generation & PDF Export** | `app/api/postcard-v2/carousel/route.ts`, `lib/postcard/carousel-pdf.ts` | **Working** | Generates 5–8 editable slides (`cover`, `story`/`insight`, `takeaway`), embeds 1080×1350 PNG slides into `pdf-lib` PDF, publishes via LinkedIn Documents API. |
| **Carousel Ideas (Daily Shortlist)** | `75a4a9e` / `8cab5c2`: `app/carousel-ideas/view.tsx`, `app/api/carousel-ideas/route.ts`, `lib/postcard/carousel-quality.ts`, `20261208180358_carousel_idea_daily_shortlists.sql` | **Missing in `0fbd586`; Partially working in `75a4a9e`/`8cab5c2`** | **Not present** on `reconcile/idea-radar-20261209`. In `75a4a9e`/`8cab5c2`, exists and can return `empty` because: (a) only top 12 ideas are checked; (b) YouTube (`contentSource !== "article"`), blocked sites, and `<700`-char articles are dropped; (c) AI scoring requires >=2 verbatim 7+ word quotes + score >=58/78; (d) `route.ts:173` sets `error_code: null` on empty shortlist and caches `"empty"` for the day unless `"retry"` is clicked. |
| **PostCard V1 & Visual Studio** | `app/postcard/page.tsx`, `app/visual-studio/page.tsx`, `_legacy/*` | **Duplicate / Broken Legacy** | Both routes redirect to `/postcard-v2`. `_legacy/LegacyPostCard.tsx` and `_legacy/LegacyVisualStudio.tsx` call deleted `/api/ai/visual-storytelling` (broken if mounted). `/postcard/saved` & `/postcard/[id]` read legacy `postcard_cards` which V2 does not write to. |
| **Quote & Story Engines** | `app/api/postcard/quote/route.ts`, `app/api/postcard/story/route.ts` | **Incomplete / Orphaned** | Backends + 90-day cooldown tables (`postcard_quote_pool/usage`, `postcard_story_pool/usage`) work, but `/postcard-v2` has no UI calling them. |
| **AI Image Generation API** | `app/api/ai/image/route.ts`, `lib/ai/image.ts`, `lib/postcard/image-storage.ts` | **Incomplete (Unwired UI)** | Generates via FreeLLMAPI Cloudflare Workers AI (`@cf/...`) or OpenAI, normalizes to 1200×1500 PNG with `sharp`, stores in public bucket `postcraft-images`. No active UI calls it. |

---

## 5. Video & Visual Explainer

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **AI Visual Explainer — Local Editor (`/visual-explainer`)** | `app/visual-explainer/*`, `app/api/visual-explainer/*` (untracked locally; committed in `8cab5c2`) | **Partially working** | Extracts 3 frames from local/CORS video, optionally analyzes via `POST /api/visual-explainer` (FreeLLMAPI-only, gated by `EXPLAINER_FREE_TEXT` / `EXPLAINER_FREE_VISION`), records silent H.264 MP4 via browser `MediaRecorder`, saves to IndexedDB. |
| **AI Visual Explainer — Cloud Render & LinkedIn Export** | `app/visual-explainer/cloud.ts` | **Broken in `0fbd586`; Partially working in `8cab5c2`** | Calls `/api/video/*` and `postcraft-videos` bucket—**all missing** in `0fbd586`. On `8cab5c2`, `/api/video/render` runs `ffmpeg-static` + Hugging Face ZeroGPU (`remsky-kokoro-tts-zero.hf.space`) inside a Next.js API route (not an isolated worker). |
| **Video Studio (`/video`)** | `8cab5c2`: `app/video/*`, `app/api/video/*`, `lib/video/free-providers.ts`, `20261217123000_video_studio_storage.sql` | **Missing in `0fbd586`; Requires integration in `8cab5c2`** | Deployed to Vercel Prod (`8cab5c2`) with private `postcraft-videos` bucket, `video_projects`/`assets`/`generations`/`publications`, HF ZeroGPU LTX + Kokoro, `ffmpeg-static`, and LinkedIn video upload/publish. Lacks background worker queue, licensed music, and unified Studio integration. |

---

## 6. CommentCraft (Engage)

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **CommentCraft V2 UI (`/comment`)** | `app/comment/page.tsx`, `components/*`, `lib/comment-intelligence-v2/*` | **Working / Requires integration** | Multimodal paste/OCR (`tesseract.js` + confidence >=60 filter), 4-stage comment intelligence, My Words refiner, Favorites/History (`localStorage`), Review Queue (`comment_review_queues`). |
| **CommentCraft V2 Proxy & Local Runtime** | `app/api/commentcraft-ai-v2/route.ts`, `lib/comment-intelligence-v2/local.ts` | **Working** | Calls Edge Function when `COMMENT_SUPABASE_URL` is set (except link inputs & `refine`), falls back to local FreeLLMAPI/runtime. |
| **CommentCraft V2 Edge Function** | `supabase/functions/commentcraft-ai-v2/index.ts` | **Broken locally** | Local uncommitted edit introduced duplicate `const AI_PROVIDER_TIMEOUT_MS = 18_000;` on lines 10 and 19 (Deno syntax/compile error). |
| **Legacy CommentCraft** | `app/commentcraft/*`, `app/commentcraft_old/*`, `app/api/commentcraft-ai/route.ts`, `supabase/functions/commentcraft-ai/*`, `CommentControls.tsx`, `CommentInput.tsx` | **Duplicate / Broken / Retire** | Pages redirect to `/comment`; legacy DB tables dropped in `20261205133100`; legacy edge function still queries retired `generated_comments`/`comment_sessions`. |

---

## 7. Publishing, Workspace, Billing & Admin

| Feature | Location | Status | Observed Evidence & Gaps |
|---|---|---|---|
| **LinkedIn OAuth & Text/Image/PDF Publish** | `app/api/linkedin/*`, `lib/linkedin.ts`, `lib/linkedin/publication-state.ts` | **Working** | AES-256-GCM cookie (`postcraft_linkedin`), duplicate check + reservation index (`postcraft_publications`), uncertain-response handling, text/image/PDF publishing. Lacks video in `/api/linkedin/publish` (exists separately in `8cab5c2` `/api/video/linkedin-*`). |
| **Workspace (`/workspace`)** | `app/workspace/page.tsx` | **Partially working** | Lists/filters/deletes `posts` and hands off drafts to PostCard V2. Does not surface `postcard_v2_drafts`, `postcraft_daily_drafts`, or `video_projects`. |
| **Auto-Post (`/auto-post`) & Auto-Publish (`/auto-publish`)** | `app/auto-post/page.tsx`, `app/auto-publish/page.tsx`, `app/api/auto-post/draft/route.ts` | **Broken / Stubbed** | `/auto-publish` redirects to `/auto-post`. `/auto-post` calls `POST /api/auto-publish/run` which **does not exist** (404). `postcraft_schedules` has no user UI or worker. |
| **Auth & Proxy Gating** | `proxy.ts`, `lib/supabase/proxy.ts`, `app/login/*`, `app/auth/*` | **Working** (minor edge gaps) | Session refresh, account suspension check, admin RBAC, trial/paid gate. Note: `/visual-explainer` and `/video` are not in `isProtected()` list in `proxy.ts` (page-level `getBillingAccess()` protects `/visual-explainer`, while `8cab5c2` `/video` page has no auth check until API calls). |
| **Billing & Trials (Razorpay)** | `app/billing/page.tsx`, `app/pricing/page.tsx`, `app/api/billing/*`, `lib/billing/*` | **Working** | 15-day trial + 3-day grace, serialized checkout lock RPC, HMAC webhook verification + idempotency. |
| **Admin Control Room (`/admin`)** | `app/admin/*`, `app/api/admin/*` | **Partially working** | Users, roles, trials, suspension, audit logs, AI & image provider settings, plus untracked `POST /api/admin/users/[id]/delete`. **Bugs:** queries dropped `commentcraft_comments`/`commentcraft_posts`; SSRF + stored key exfiltration risk in `PUT /api/admin/ai-config`; `listUsers({ perPage: 1000 })` pagination cap; system health card hardcodes "Ollama AI" check. |
