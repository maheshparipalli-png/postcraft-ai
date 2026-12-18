# Current System Architecture (As-Is)

**Audit Date:** 18 December 2026  
**Scope:** Verified architecture across `postcraft-ai` (`0fbd586` + `8cab5c2` production snapshot) and `freellmapi` (`64b352d`).

---

## 1. High-Level Topology

```text
[Browser Client]
   |
   +--> https://www.ninety6ai.online (Vercel Next.js 16.3.4 App Router)
   |       |--> proxy.ts -> lib/supabase/proxy.ts (Auth claims + Profile status + Billing gate)
   |       |--> App Pages (/ , /ideas, /create, /postcard-v2, /comment, /workspace, /auto-post, /admin, /billing)
   |       |      [In 8cab5c2 prod: + /video, /visual-explainer]
   |       |      [In 75a4a9e/8cab5c2: + /carousel-ideas]
   |       |--> API Routes (/api/*)
   |               |--> Supabase (zbrooqkufiaqoqtrdqrz): Auth, Postgres (RLS), Storage (postcraft-images [public], postcraft-videos [private in 8cab5c2])
   |               |--> Supabase Edge Functions: commentcraft-ai-v2 (Deno), commentcraft-ai (legacy)
   |               |--> FreeLLMAPI (https://freellmapi.ninety6ai.online/v1) [CF Proxy -> Caddy -> Docker Node/SQLite on OCI VM]
   |               |      |--> Upstream Chat/Image/TTS/STT/Video providers (OpenRouter, CF Workers AI, Gemini, Groq, Cerebras, Mistral, Nvidia, etc.)
   |               |--> External Research: 17 RSS feeds, YouTube HTML/captions/transcript API, HN Algolia, ZenQuotes, Public URL fetch
   |               |--> LinkedIn REST API (api.linkedin.com/rest/posts, /images, /documents; + /videos in 8cab5c2)
   |               |--> Razorpay Subscriptions & Webhooks + Resend Transactional Email
   |               |--> [8cab5c2 Video Studio]: HF ZeroGPU Gradio Spaces (LTX-Video-Distilled, Kokoro-TTS) + ffmpeg-static inside Next.js route
```

---

## 2. Application Layers

### 2.1 Request Guard & Entitlements (`proxy.ts` + `lib/supabase/proxy.ts` + `lib/billing/access.ts`)
- Every request except static assets hits `proxy.ts -> updateSession()`.
- Exempt cron/webhook paths: `/api/billing/webhook`, `/api/auto-publish/run` (Bearer `CRON_SECRET`), `/api/ideas/refresh` (`CRON_SECRET` or `IDEA_RADAR_REFRESH_SECRET`).
- Unauthenticated `/api/*` receives `401`; pages redirect to `/login?next=...`.
- Suspended accounts (`profiles.account_status !== "active"`) receive `403`.
- Protected pages & all non-billing/non-admin `/api/*` routes require `paidSubscriptionAccess()` (`trialing`, `grace`, or `active`) or active `admin`/`super_admin` role (`admin_access`).

### 2.2 AI Routing Architecture (`lib/ai/*`)
- **Runtime configuration:** Stored encrypted (AES-256-GCM using `AI_CONFIG_ENCRYPTION_KEY`) in Postgres tables `ai_provider_configs` (active single text provider) and `ai_image_provider_configs` (prioritized image providers `freellmapi`, `openai`).
- **Text providers (`lib/ai/provider.ts`):** `ollama`, `anthropic`, `freellmapi`, `openai`, `google`, `custom`. Non-Anthropic/non-Ollama providers route through `createOpenAICompatibleProvider()` (`150s` request timeout, `240s` total budget, up to `AI_PROVIDER_MAX_RETRIES=2`).
- **Quality-gated editorial engine (`lib/ai/editorial.ts`):**
  - Stage 1: Angle discovery (`generateEditorialAngles`) -> deterministic scoring (`editorial-angle-scoring.mjs`) + diversity filter.
  - Stage 2: Candidate generation -> `parseStrictPost` (`post-output.mjs`) -> 10-check quality evaluator (`evaluatePostQuality`) -> up to 3 repair passes + 2 regenerations.
  - Stage 3: Optional 3-point factual PostCard extraction (`generateOptionalEditorialCard`).
- **Disconnection:** Each feature currently invokes `getAIProvider()` or `editorial.ts` differently (`/ideas`, `/discover/editorial/stream`, `/api/ai`, `/api/postcard-v2/carousel`, `/api/postcard-v2/visual`, `/api/visual-explainer`, `/api/commentcraft-ai-v2`), without a shared project context or brand voice profile.

### 2.3 Fragmented Content & Persistence Model
Currently, user content is scattered across **6 disconnected persistence stores**:
1. `public.posts` — used by `/home-client.tsx` (Discover save), `/workspace` (list/delete), and `/api/linkedin/publish` (marks published).
2. `public.postcraft_daily_drafts` — used by `/api/auto-post/draft` (daily IST draft).
3. `public.postcard_cards` — legacy V1 saved cards (`/postcard/saved`).
4. `public.postcard_v2_drafts` + browser `localStorage` (`postcraft-v2-drafts`) + `sessionStorage` (`postcraft-v2-handoff:*`) — used by `/postcard-v2` with optimistic locking (`revision`).
5. `public.comment_review_queues` + `localStorage` — used by `/comment` Review Queue, History, Favorites.
6. `public.video_projects`, `video_assets`, `video_generations`, `video_publications` (in `8cab5c2`) + browser `IndexedDB` (`explainer-<owner>`) — used by `/video` and `/visual-explainer`.

### 2.4 Current Navigation (`app/ui/site-nav.tsx`)
Flat top bar with 7 primary links (`Discover /`, `Idea Radar /ideas`, `Write /create`, `PostCard /postcard-v2`, `AI Visual Explainer /visual-explainer` [uncommitted], `CommentCraft /comment`, `Workspace /workspace`) + dropdowns (`Publish -> Auto-post`, `Help`, `Account`, `Admin`). There is no `HOME` dashboard, no `ANALYSE` section, and no unified project studio.
