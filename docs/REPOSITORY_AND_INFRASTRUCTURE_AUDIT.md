# Repository & Infrastructure Audit

**Audit Date:** 18 December 2026  
**Host:** Windows 11 (`MPARI-TRADE`), Node `v24.20.0`, npm `11.19.0`, Python `3.13`, Docker installed, FFmpeg/FFprobe (`2026-07-30-git-2ae2413488-full_build`) at `C:\ffmpeg\bin\`.

---

## 1. Git & Worktree Inventory (`postcraft-ai`)

- **Remote:** `origin` -> `https://github.com/maheshparipalli-png/postcraft-ai.git` (`gh` authenticated as `maheshparipalli-png`, default branch `main`, public repo).
- **Primary Workspace (`C:\Users\mahes\Documents\postcraft-ai`):**
  - Branch: `reconcile/idea-radar-20261209` at `0fbd586` (*Add India and sustainability discovery sources*, identical to `origin/feat/idea-radar-trend-explanations`).
  - Dirty working tree: **40 modified tracked files** (+677 / -298 lines) and **40+ untracked files/directories**:
    - Modified: `app/admin/users/[id]/page.tsx`, `app/api/admin/users/[id]/route.ts`, `app/api/ai/route.ts`, `app/api/commentcraft-ai-v2/route.ts`, `app/api/discover/editorial/{route,stream/route}.ts`, `app/api/ideas/{refresh,route,trends}/route.ts`, `app/api/postcard-v2/visual/route.ts`, `app/comment/{lib/api.ts,lib/ocr.ts,page.tsx}`, `app/create/page.tsx`, `app/ideas/page.tsx`, `app/postcard-v2/composer.tsx`, `app/ui/site-nav.tsx`, `lib/ai/{editorial,image,openai-compatible,post-output.mjs,post-output.test.mjs,types}.ts`, `lib/comment-intelligence-v2/local.ts`, `lib/content-interests.ts`, `lib/idea-radar/{discovery-intelligence.mjs,freshness.test.mjs,freshness.ts,social-providers.ts}`, `lib/research/{discovery,news,rss-discovery,verify-source,youtube-discovery}.ts`, `next-env.d.ts`, `package.json`, `supabase/functions/{_shared/comment-intelligence-v2/runtime.mjs,commentcraft-ai-v2/index.ts,commentcraft-ai-v2/tests/intelligence-v2.test.mjs}`, `tsconfig.tsbuildinfo`.
    - Untracked: `app/api/admin/users/[id]/delete/`, `app/api/visual-explainer/`, `app/visual-explainer/`, `tests/explainer.*`, `docs/story-studio-implementation-spec.md`, `lib/ai/{editorial-angle-scoring,editorial-perspective-validation,editorial-repair-guidance,image-fallback,response-quality,structured-json,write-refinement}.*`, `lib/ai/editorial-prompts.ts`, `lib/comment-intelligence-v2/refinement.*`, `lib/postcard/commentary-{template,visual}.*`, `lib/research/{article-content,discovery-recency,youtube-freshness}.*`, `supabase/migrations/20261211133747_idea_radar_refresh_lease.sql`, `eng.traineddata`, `dev-session.log`, `lib/ai/editorial.ts.recovery-20261211-164835.bak`.
- **Active Git Worktrees (9 total):**
  1. `C:/Users/mahes/Documents/postcraft-ai` -> `0fbd586` `[reconcile/idea-radar-20261209]`
  2. `C:/Users/mahes/Documents/postcraft-production-idea-radar` -> `75a4a9e` `[fix/idea-radar-production-20261214]` (**62 commits ahead** of `0fbd586`)
  3. `C:/Users/mahes/.codex/worktrees/postcraft-video-release-dec17/postcraft-ai` -> detached `75a4a9e` with Video Studio + Visual Explainer changes (matches GitHub `codex/ai-visual-explainer-production` @ `8cab5c2`)
  4. `C:/Users/mahes/.codex/worktrees/idea-radar-prod/postcraft-ai` -> `ab8a586` `[codex/linkedin-suitability-gate]`
  5. `C:/Users/mahes/Documents/postcraft-ai-production-fix` -> `84cf6c4` `[fix/production-regression-live-20261212]`
  6. `C:/Users/mahes/Documents/postcraft-release-candidate` -> `dce1b71` `[release/postcraft-fixed-issues-20261211]`
  7. `C:/Users/mahes/Documents/postcraft-release-integration` -> `dce1b71` `[release/postcraft-complete-20261212]`
  8. `C:/Users/mahes/Documents/postcraft-reliability-release` -> `dce1b71` `[release/postcraft-ai-reliability-20261212]`
  9. `C:/Users/mahes/Documents/postcraft-youtube-evidence` -> `d0c6052` `[fix/youtube-editorial-evidence]`
  10. `C:/Users/mahes/Documents/postcraft-youtube-test` -> `9c0b141` `[fix/youtube-transcript-fallback]`
- **Local vs `origin/main` Divergence:** `0fbd586` is **116 commits ahead** of `origin/main` (`38028ad`) and **313 commits ahead** of local `main` (`3c816c8`).

---

## 2. FreeLLMAPI Repository (`C:\Users\mahes\Documents\freellmapi`)

- **Remotes:** `origin` = `https://github.com/maheshparipalli-png/freellmapi-cloud.git`, `upstream` = `https://github.com/tashfeenahmed/freellmapi.git`.
- **Branch/HEAD:** `main` at `64b352d` (*feat(keys): monthly usage + editable budget caps in the edit-key dialog (#1351)*).
- **Dirty Changes:** 5 modified tracked files (`server/src/lib/fallback-loop.ts`, `server/src/services/router.ts`, and 3 server unit tests distinguishing HTTP `413` `request_too_large` TPM budget rejections from `context_length_exceeded`), plus untracked `.benchmark-server-tests.log` and `image-test.json`.
- **Capabilities Verified in Code:**
  - OpenAI-compatible `/v1/chat/completions`, Anthropic & Gemini mappings, `/v1/images/generations`, `/v1/audio/speech` (TTS), `/v1/audio/transcriptions` (STT), `/v1/videos/generations` (or video service in `server/src/services/media.ts`), embeddings, fusion, compression, key budget & cooldown routing.
  - Snapshot `postcraft-ai/freellmapi-models.json` lists **256 total catalog entries**, **58 currently marked `available: true`**.

---

## 3. Vercel & Production Deployment Audit

- **Confirmed Metadata (`.vercel/repo.json` & GitHub Deployments API):**
  - Project: `postcraft-ai` (`prj_2VDvRZ3XXlpWRTa4pnLsYV3uHZSU`), Team/Org: `team_py8CPmjjKR0YLy7Y7DoAc8w8` (`Ninesix`).
  - **Current Live Production (`https://www.ninety6ai.online/`):** Verified HTTP `200`, `Server: Vercel`, `X-Vercel-Id: bom1::iad1::...`; apex `https://ninety6ai.online/` returns `308 Permanent Redirect` to `https://www.ninety6ai.online/`.
  - **Recent Deployments (from GitHub Deployments API):**
    - `2026-12-18T05:43:48Z` | Production & Preview | `8cab5c2` (`codex/ai-visual-explainer-production`, parent `75a4a9e`) | **SUCCESS** (`postcraft-otll6ivbg-ninesix.vercel.app`)
    - `2026-12-18T05:40:16Z` | Production & Preview | `9c2373a` (parent `38028ad` `origin/main`) | **FAILURE** (`dpl_6zr2QEFJg9roAytxH7ZKYK38Sruk`)
    - `2026-12-14T04:19:21Z` | Production & Preview | `75a4a9e` | **SUCCESS**
    - `2026-12-12T10:53:36Z` | Production & Preview | `84cf6c4` | **SUCCESS**
- **Vercel Limitations (CLI Logged Out):** Local `vercel` CLI (`59.11.7`) is logged out, so Vercel dashboard build logs for `9c2373a`, production env var presence, Node.js setting (CI uses Node 22), and account deployment quota limits could not be directly inspected.
- **Local `.env*` Variable Names Observed (values NOT read/displayed):**
  - `.env.local`: `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_COOKIE_SECRET`, `LINKEDIN_REDIRECT_URI`, `LINKEDIN_VERSION`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `SUPABASE_SERVICE_ROLE_KEY`, `VERCEL_OIDC_TOKEN`, `RESEND_FROM_EMAIL`, `RESEND_API_KEY`, `RESEND_CC_EMAILS`, `AI_CONFIG_ENCRYPTION_KEY`, `UNIFIED_API_KEY`, `YOUTUBE_TRANSCRIPT_API_KEY`, `EXPLAINER_FREE_VISION`, `EXPLAINER_FREE_TEXT`.
  - `.env.example` also mentions `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_TOTAL_COUNT`, `CRON_SECRET`, `COMMENT_SUPABASE_URL`, `COMMENT_SUPABASE_ANON_KEY`, `YOUTUBE_DATA_API_KEY`, `X_BEARER_TOKEN`, `X_RADAR_QUERY`.

---

## 4. Cloudflare, Oracle Cloud & Supabase Audit

- **Cloudflare (DNS & HTTP Confirmed):**
  - Authoritative NS for `ninety6ai.online`: `bob.ns.cloudflare.com`, `maeve.ns.cloudflare.com`.
  - `ninety6ai.online` A records: `216.198.79.1`, `64.29.17.1` (Vercel anycast); `www.ninety6ai.online` CNAME: `3c526c29235b4d9.vercel-dns-017.com`.
  - `freellmapi.ninety6ai.online` A records: `104.21.94.142`, `172.67.136.218` (Cloudflare Proxy); HTTP headers show `Server: cloudflare` and `via: 1.1 Caddy`.
  - Live `GET https://freellmapi.ninety6ai.online/api/ping` returns `200 OK` (`{"status":"ok"}`); `/api/health` requires auth (`401`).
  - **Unverified:** Cloudflare Account ID, Zone ID, Workers/Routes, R2 buckets, and token scopes (`wrangler` CLI absent).
- **Oracle Cloud (OCI):**
  - **Unverified:** No `oci` CLI or `~/.oci` directory on `MPARI-TRADE`. VM OCID, region, shape, CPU/RAM, and disk capacity must be checked via OCI Console or SSH before placing any FFmpeg/TTS worker on it.
- **Supabase:**
  - Linked project ref: `zbrooqkufiaqoqtrdqrz`, Postgres `17.6.1.166` (`supabase/.temp/`).
  - **Unverified:** Live production DB state & deployed Edge Function versions (`supabase` CLI not installed locally).

---

## 5. Local Baseline Checks (`postcraft-ai`)

| Check | Command | Outcome | Details |
|---|---|---|---|
| **Configured Unit Tests** | `npm test` | **PASS** | 220 tests passed, 0 failed, 0 skipped (6.55s). |
| **Untracked New Unit Tests** | `node --experimental-strip-types --test lib/ai/image-fallback.test.mjs lib/postcard/commentary-template.test.mjs lib/postcard/commentary-visual.test.mjs lib/research/article-content.test.mjs` | **PASS** | 16 tests passed, 0 failed. |
| **Response Quality Tests** | `node --experimental-strip-types --test lib/ai/response-quality.test.mjs` | **PASS** | 4 tests passed, 0 failed. |
| **ESLint** | `npm run lint` | **PASS** | 0 errors, 20 warnings. |
| **TypeScript** | `npx tsc --noEmit` | **PASS** | 0 errors. |
| **Visual Explainer Playwright/API Tests** | `tests/explainer.test.mjs`, `tests/explainer.py` | **NOT RUN** | Not executed in read-only audit (`EXPLAINER.md` notes external Chromium/Playwright/esbuild prerequisites). |
