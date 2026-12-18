# Development Roadmap (Stages 1–8)

**Policy:** No broad refactoring or code changes until Stage 0 audit and Stage 1 blueprint are reviewed and approved. Each stage runs behind explicit approval and verification gates.

---

## Stage 1 — Git Reconciliation, Security Hotfixes & Architecture Sign-Off
**Goal:** Establish ONE clean, unified integration branch preserving all work before feature development.
1. **Reconcile branches & worktrees safely (Approval-Gated):**
   - Back up dirty working tree of `reconcile/idea-radar-20261209` (`0fbd586`) + `postcraft-video-release-dec17` (`8cab5c2`).
   - Reconcile `0fbd586` uncommitted fixes + `75a4a9e` (Carousel Ideas, Idea Radar `used` tracking, 3-day calendar window) + `8cab5c2` (Video Studio + Visual Explainer) onto a dedicated integration branch (e.g. `feat/postcraft-studio-foundation`).
2. **Immediate bug & security fixes:**
   - Fix duplicate `AI_PROVIDER_TIMEOUT_MS` syntax error in `supabase/functions/commentcraft-ai-v2/index.ts`.
   - Fix `responseQualityIssue()` `minPostWords` non-JSON bug and `qualityRetryModel()` (`qwen3.8-27b`) in `lib/ai/response-quality.mjs`.
   - Fix `SEC-01`..`SEC-08` (Admin AI config SSRF/key leak, `/api/ai` & `/api/verify-source` auth guards, `LINKEDIN_COOKIE_SECRET` enforcement, dropped `commentcraft_*` queries in `/admin`).
   - Fix Idea Radar `Mark Used` filtering & `Save` unsave toggle; remove duplicate cluster grid in `app/ideas/page.tsx`.
   - Add missing schema drift migrations (`idea_radar_feed_items` columns + `support_requests`).

---

## Stage 2 — Unified Studio Foundation
**Goal:** Replace fragmented navigation and disconnected stores with the unified PostCraft Studio shell.
1. **Unified Navigation (`app/ui/site-nav.tsx`):** `HOME`, `DISCOVER`, `CREATE`, `ENGAGE`, `PUBLISH`, `ANALYSE`, `ADMIN` (with redirects preserving legacy bookmarks).
2. **Home Dashboard (`/home`):** Recent projects, drafts across formats, quick-start intake ("Start with one idea, URL, or file"), publishing summary.
3. **Database & Storage Foundation:** Additive migrations for `workspaces`, `brand_profiles`, `content_projects`, `research_sources`, `content_strategies`, `content_deliverables`, `content_revisions`, `ai_usage_records`, and private bucket `postcraft-studio-private`.
4. **Shared AI Orchestration & Usage Logging:** Centralize text/vision/image/TTS routing with capability profiles, health checks, and `ai_usage_records` telemetry.

---

## Stage 3 — Discover & LinkedIn Inspiration Engine
**Goal:** Complete discovery, research, and manual LinkedIn inspiration workflows.
1. **Unified Discover (`/discover`):** Combine Discover intake, Idea Radar (with working `angles` / `generate-post` UI & `Mark Used` filtering), Trend Intelligence, and Social Radar; add **"Send to Content Studio"** alongside **"Send to PostCard"**.
2. **LinkedIn Inspiration Engine (`/discover/inspiration`):**
   - Manual import (LinkedIn URL metadata, pasted text, screenshot OCR, uploaded images, uploaded PDFs).
   - AI structural analysis (hook, narrative arc, formatting, CTA, engagement technique).
   - Searchable `inspiration_items` library + "Apply pattern to my original idea" Studio launcher.
3. **Shared Content Intelligence Engine:** Fact vs opinion/gap classification, evidence provenance, and multi-format recommendation.

---

## Stage 4 — Multi-Format Content Creation (`/studio`)
**Goal:** Generate, edit, revise, and preview multiple formats from one approved `content_project`.
1. **Text & Long-Form Formats:** Integrate Writer (`/create` handoff fix), Articles, Newsletters, Polls, Discussions.
2. **Visual Production Engine (PostCard V2):** Expand `lib/postcard/card-layout.ts` for quote posters, infographics, data visualizations, stat cards, comparisons, timelines, process diagrams, before/after graphics, and optional `/api/ai/image` backgrounds.
3. **Carousel & Document Engine:** Integrate fixed Carousel Ideas shortlist + PostCard V2 slide editor + `pdf-lib` export for Carousels, Presentations, Guides, Playbooks, Checklists, and Reports.

---

## Stage 5 — Story Studio & Isolated Video Worker
**Goal:** Production-grade narrated documentary & explainer video creation.
1. **Infrastructure Verification Gate:** Audit OCI VM specs (CPU/RAM/disk) and benchmark self-hosted Piper vs Kokoro TTS + FFmpeg 1080p render latency/memory.
2. **Isolated Background Worker:** Deploy durable `render_jobs` queue + isolated FFmpeg + TTS worker container reading/writing private `postcraft-videos` storage.
3. **Story Studio UI (`/studio` Videos tab & `/video` integration):** Narrative variants (personal, inspirational, business), fact-gap prompts, editable script & scene storyboard, scene-level regeneration, voice preview, subtitles, licensed music library, `1080x1920` / `1080x1080` / `1920x1080` MP4 rendering & preview.

---

## Stage 6 — Publishing & Engagement
**Goal:** Unified human-approved LinkedIn publishing and engagement hub.
1. **Publish Hub (`/publish`):** Integrate text, image, PDF carousel, and video publishing (`/rest/videos`) with shared idempotency reservations, Idea Radar `"used"` auto-marking, Content Calendar, Publishing History, and Export. Retire broken `/auto-post`.
2. **Engage Hub (`/engage`):** Integrate CommentCraft V2 into unified navigation with reply assistance, discussion summaries, and follow-up question suggestions.

---

## Stage 7 — Analytics & Content Recommendations
**Goal:** Closed-loop performance learning without fabricated metrics.
1. **Analyse Hub (`/analyse`):** Authorized LinkedIn post metrics + structured CSV/manual import (`analytics_snapshots`), format comparisons, topic/hook performance, and Studio next-content recommendations.

---

## Stage 8 — Complete Testing & Release Readiness
**Goal:** Full verification across unit, integration, security/RLS, media rendering, and E2E workflows before any production deployment.
