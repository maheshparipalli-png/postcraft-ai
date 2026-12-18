# PostCraft Studio — Master Handover & Audit Summary

**Prepared:** 18 December 2026  
**Workspace Audited:** `C:\Users\mahes\Documents\postcraft-ai` (plus sibling worktrees and `C:\Users\mahes\Documents\freellmapi`)  
**Stage:** Stage 0 Complete (Read-Only Audit) & Stage 1 Blueprint Ready — **Awaiting User Approval Before Implementation**

---

## 1. Executive Summary

PostCraft AI is a functioning, revenue-ready Next.js 16.3.4 + React 19.2.8 + Supabase + Razorpay + FreeLLMAPI application deployed in production at `https://www.ninety6ai.online/`. However, the codebase is currently **split across multiple divergent Git branches and local worktrees**:

1. **Primary local repository (`C:\Users\mahes\Documents\postcraft-ai`)** is checked out on branch `reconcile/idea-radar-20261209` at commit `0fbd586` with **40 modified tracked files** and **40+ untracked files/directories** (including partial AI Visual Explainer files `app/visual-explainer/*`, `app/api/visual-explainer/*`, `tests/explainer.*`, `docs/story-studio-implementation-spec.md`, and `app/api/admin/users/[id]/delete/`).
2. **Production Idea Radar branch (`C:\Users\mahes\Documents\postcraft-production-idea-radar`)** at `75a4a9e` (`fix/idea-radar-production-20261214`) is **62 commits ahead** of `0fbd586` and includes major fixes/features absent from `0fbd586`: **Carousel Ideas** (`/carousel-ideas` / `/api/carousel-ideas` + `20261208180358_carousel_idea_daily_shortlists.sql`), Idea Radar `"used"` tracking on LinkedIn publish (`6c58deb`), 3-day India-calendar freshness window, and reliability fixes.
3. **Current Vercel Production deployment** (`https://www.ninety6ai.online/`, confirmed live HTTP `200`) was deployed on `2026-12-18T05:43:48Z` from commit `8cab5c2` on branch `codex/ai-visual-explainer-production` (matching local worktree `C:\Users\mahes\.codex\worktrees\postcraft-video-release-dec17\postcraft-ai`), which branched off `75a4a9e` and added **Video Studio** (`/video`, `/api/video/*`, `lib/video/free-providers.ts`, `20261217123000_video_studio_storage.sql`, `ffmpeg-static`) alongside **AI Visual Explainer** (`/visual-explainer`, `/api/visual-explainer`).
4. **GitHub `origin/main` (`38028ad`) and local `main` (`3c816c8`)** are **116 commits and 313 commits behind** `0fbd586` respectively, explaining why commit `9c2373a` (parent `38028ad`) failed Vercel build earlier on 18 December 2026 before `8cab5c2` (parent `75a4a9e`) succeeded.

**Bottom line:** Before building the unified **PostCraft Studio** experience, Stage 1/2 must safely reconcile the `0fbd586` dirty working tree, the `75a4a9e` production fixes (including Carousel Ideas and Idea Radar `used` tracking), and the `8cab5c2` Video Studio / Visual Explainer modules into a single clean integration branch—without losing any uncommitted work.

---

## 2. Product Vision & Scope

> **ONE IDEA → INTELLIGENT ANALYSIS → MULTIPLE ORIGINAL CONTENT FORMATS → PROFESSIONAL PRODUCTION → APPROVED PUBLISHING → PERFORMANCE LEARNING**

Fixed product decisions confirmed in handover:
- **Scope:** Everything related to LinkedIn content intelligence, creation, publishing, engagement, and growth.
- **Creation model:** Multi-format generation from one idea/source under one project model.
- **LinkedIn inspiration:** Manual import (URL, pasted text, screenshots, uploaded images, uploaded PDFs) and analysis—never unauthorized LinkedIn scraping.
- **Human-in-the-loop safety:** No auto-publishing, no auto-commenting, no fabricated quotes/stats/personal experiences, and no paid generative API dependencies without explicit approval.

---

## 3. Verification & Access Matrix (Confirmed vs Limited)

| System | Status | Verified Facts | Limitations / Gaps |
|---|---|---|---|
| **Windows Host (`MPARI-TRADE`)** | Verified | Node `v24.20.0`, npm `11.19.0`, Python 3.13, Docker, `git`, `gh`, `vercel`, FFmpeg `2026-07-30` & FFprobe at `C:\ffmpeg\bin\`. | `wrangler`, `oci`, `supabase` CLIs not installed locally. |
| **PostCraft Local Repo** | Verified | `reconcile/idea-radar-20261209` (`0fbd586`), 40 modified files, untracked files, 8 additional git worktrees, 15 `postcraft*` directories in `Documents`. | Branch lags `75a4a9e` by 62 commits and lacks `8cab5c2` Video Studio routes. |
| **FreeLLMAPI Local Repo** | Verified | `C:\Users\mahes\Documents\freellmapi`, `origin` = `maheshparipalli-png/freellmapi-cloud.git`, `upstream` = `tashfeenahmed/freellmapi.git`, `main` at `64b352d` + 5 modified files (TPM vs context-window 413 fix). | `freellmapi.ninety6ai.online` `/api/ping` returns `{"status":"ok"}`, but `/api/health` requires auth; live provider keys/quotas on the VM cannot be inspected without SSH/dashboard auth. |
| **GitHub (`gh` CLI)** | Verified | Authenticated as `maheshparipalli-png`; repo `maheshparipalli-png/postcraft-ai`; deployments & commit metadata accessible via `gh api`. | CI workflow (`.github/workflows/ci.yml`) targets `main` PRs/pushes only. |
| **Vercel** | Partially Verified | `.vercel/repo.json` confirms project `postcraft-ai` (`prj_2VDvRZ3XXlpWRTa4pnLsYV3uHZSU`), org `team_py8CPmjjKR0YLy7Y7DoAc8w8`. GH Deployments API confirms `8cab5c2` succeeded in Production & Preview on 2026-12-18, `9c2373a` failed, `75a4a9e` succeeded. | Local `vercel` CLI is logged out (`vercel whoami` -> Logged out), so build logs, env var names in Vercel dashboard, Node version override, and billing limits were not directly inspectable. |
| **Cloudflare** | Partially Verified | DNS confirms `ninety6ai.online` NS at `bob.ns.cloudflare.com` & `maeve.ns.cloudflare.com`; `freellmapi.ninety6ai.online` proxied via Cloudflare (`104.21.94.142`, `172.67.136.218`, `Server: cloudflare`, `via: 1.1 Caddy`); `www.ninety6ai.online` CNAMEs to Vercel DNS (`3c526c29235b4d9.vercel-dns-017.com`). | Account ID, Zone ID, Workers/Routes, R2 buckets, and API token scopes are unverified (`wrangler` not installed/authenticated). |
| **Oracle Cloud (OCI)** | Limited | Historical context + `via: 1.1 Caddy` on `freellmapi.ninety6ai.online` confirms reverse-proxied VM hosting FreeLLMAPI. | No `~/.oci` config or `oci` CLI present; VM OCID, region, shape, RAM, CPU, and disk remain unverified. |
| **Supabase** | Partially Verified | Project ref `zbrooqkufiaqoqtrdqrz` (`supabase/.temp/project-ref`), Postgres `17.6.1.166`, 29 local migration files + 3 standalone SQL scripts + 1 migration on `8cab5c2` (`20261217123000_video_studio_storage.sql`). | `supabase` CLI not installed locally; live remote DB schema/rows and deployed Edge Function versions were not directly queried. |

---

## 4. Document Index (`docs/`)

1. [POSTCRAFT_MASTER_HANDOVER.md](./POSTCRAFT_MASTER_HANDOVER.md) — Executive summary, branch/worktree topology, verification matrix.
2. [EXISTING_FEATURE_INVENTORY.md](./EXISTING_FEATURE_INVENTORY.md) — Complete feature classification (`Working`, `Partially working`, `Broken`, `Incomplete`, `Duplicate`, `Requires integration`).
3. [REPOSITORY_AND_INFRASTRUCTURE_AUDIT.md](./REPOSITORY_AND_INFRASTRUCTURE_AUDIT.md) — Git/worktree inventory, Vercel, GitHub, Cloudflare, OCI, FreeLLMAPI, Supabase, local test/lint/tsc baseline.
4. [CURRENT_SYSTEM_ARCHITECTURE.md](./CURRENT_SYSTEM_ARCHITECTURE.md) — As-is system, routing, AI pipeline, storage, auth/billing architecture.
5. [TARGET_POSTCRAFT_STUDIO_ARCHITECTURE.md](./TARGET_POSTCRAFT_STUDIO_ARCHITECTURE.md) — Unified PostCraft Studio navigation, shared content model, intelligence engine, and modules.
6. [FEATURE_TO_CODE_MAPPING.md](./FEATURE_TO_CODE_MAPPING.md) — Stage 1 classification (`A` Reuse, `B` Improve, `C` Integrate, `D` Build New, `E` Retire) with file paths.
7. [DATABASE_AND_STORAGE_PLAN.md](./DATABASE_AND_STORAGE_PLAN.md) — Existing Supabase inventory, schema drift fixes, target unified schema, and private storage buckets.
8. [AI_PROVIDER_AND_VIDEO_INFRASTRUCTURE.md](./AI_PROVIDER_AND_VIDEO_INFRASTRUCTURE.md) — FreeLLMAPI routing/bugs, media/TTS/STT adapters, Hugging Face ZeroGPU vs OCI FFmpeg/TTS worker plan.
9. [LINKEDIN_INTEGRATION_PLAN.md](./LINKEDIN_INTEGRATION_PLAN.md) — OAuth, text/image/PDF/video publishing, idempotency, analytics, and compliant engagement boundaries.
10. [SECURITY_AND_PRIVACY_REVIEW.md](./SECURITY_AND_PRIVACY_REVIEW.md) — Concrete vulnerabilities found in code review + mandatory remediation controls.
11. [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) — Phase-by-phase execution plan (Stages 1–8) starting with safe branch/worktree reconciliation.
12. [TESTING_AND_RELEASE_PLAN.md](./TESTING_AND_RELEASE_PLAN.md) — Baseline test results, missing test coverage, E2E acceptance gates, and release checklist.
13. [IMPLEMENTATION_PROGRESS.md](./IMPLEMENTATION_PROGRESS.md) — Living progress tracker (Stage 0 complete; waiting for approval).
