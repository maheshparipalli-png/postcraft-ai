# Testing & Release Plan

**Baseline Verified on 18 December 2026 (`reconcile/idea-radar-20261209` @ `0fbd586`):**
- `npm test`: **220 / 220 passed** (0 failed, 0 skipped)
- Untracked unit tests (`image-fallback`, `commentary-template`, `commentary-visual`, `article-content`): **16 / 16 passed**
- `response-quality.test.mjs`: **4 / 4 passed**
- `npm run lint`: **0 errors**, 20 warnings
- `npx tsc --noEmit`: **0 errors**
- `tests/explainer.test.mjs` & `tests/explainer.py`: **Not run** in Stage 0 (requires Chromium/Playwright setup)
- Live Supabase / FreeLLMAPI / LinkedIn E2E tests: **Not run** in Stage 0 (read-only audit policy)

---

## 1. Test Gaps Identified in Current Repo

1. **Untracked tests excluded from `npm test`:** `lib/ai/image-fallback.test.mjs`, `lib/postcard/commentary-template.test.mjs`, `lib/postcard/commentary-visual.test.mjs`, `lib/research/article-content.test.mjs`, and `tests/explainer.test.mjs` are not listed in `package.json`'s `test` script.
2. **Broken/untested edge function:** `supabase/functions/commentcraft-ai-v2/index.ts` has a duplicate `const AI_PROVIDER_TIMEOUT_MS` syntax error undetected by Node tests because tests only import `_shared/comment-intelligence-v2/runtime.mjs`.
3. **Branch-split tests:** `75a4a9e` includes 10+ additional test suites (`carousel-ideas`, `carousel-generation`, `carousel-quality`, `publication-quality`, `manual-post`, `workspace/filter`, `user-actions`, `admin/account-lifecycle`, etc.) absent from `0fbd586`.
4. **No automated RLS / cross-user isolation integration tests** against a live/local Supabase instance.
5. **No live FreeLLMAPI failover/timeout contract tests** or **FFmpeg/TTS worker integration tests**.

---

## 2. Verification Matrix by Layer (Required Before Stage 8 Release)

| Category | Scope & Assertions | Verification Method |
|---|---|---|
| **Unit & Static Gates** | All `.test.mjs` suites, `eslint` (0 errors), `tsc --noEmit` (0 errors), Deno check on Edge Functions | Automated in CI (`npm test`, `npm run lint`, `npx tsc --noEmit`, `deno check`) |
| **Auth, RBAC & RLS** | Unauthenticated rejection (401), expired trial rejection (402), non-admin rejection (403), cross-user `content_projects`/`deliverables`/`video_*`/`postcraft-videos` isolation | API + Supabase RLS tests with 2 distinct test users |
| **Security & Upload Validation** | SSRF IP blocking in Admin AI config & `verify-source`; magic-byte rejection for spoofed `.mp4`/`.png`/`.pdf`; size/duration bounds | Automated negative tests (`publicFetch`, `validate-image`, media upload) |
| **AI Intelligence & Fallback** | FreeLLMAPI `auto` + model retry, timeout handling, fact-vs-opinion preservation, no fabricated quotes/stats, `preservesPublicationAnchors` | Mocked + controlled FreeLLMAPI integration tests |
| **Video & Media Rendering** | Script approval gate, TTS generation, FFmpeg composition (9:16, 1:1, 16:9), `ffprobe` codec/stream check, failed job retry, temp cleanup | Isolated worker test harness with sample 30s/60s renders |
| **LinkedIn Publishing (Approval-Gated)** | Text, image, PDF carousel, and chunked video upload/publish on **authorized test account only**; duplicate block (409); uncertain state preservation; Idea Radar `"used"` auto-mark | Explicit user approval required before any live LinkedIn test |
| **Regression Suite** | Writer (`/create`), PostCard V2 (`/postcard-v2`), Idea Radar (`/ideas`), Carousel Ideas, CommentCraft (`/comment`), Auth, Razorpay Billing, Admin | E2E Playwright + API regression suite |

---

## 3. Master End-to-End Acceptance Workflow

1. Open Idea Radar -> select fresh story -> send to Unified Content Studio.
2. Verify source provenance & generate editorial perspective + fact-gap prompts.
3. Generate LinkedIn text post, poster, 7-slide carousel PDF, and video script/storyboard from the same project.
4. Generate TTS narration + render MP4 via background worker; verify with `ffprobe`.
5. Preview and edit each deliverable independently; confirm separate revision histories.
6. Export approved assets (PNG, PDF, MP4).
7. With explicit user approval on a test account: publish one format to LinkedIn, confirm `postcraft_publications` status, verify original Idea Radar discovery is marked `"used"` and hidden from active feed, and verify duplicate re-publish is blocked (`409`).
8. Verify failed render recovery/retry without corrupting project state.

---

## 4. Release & Rollback Protocol

- **Pre-release gate:** Database backup/snapshot, additive idempotent migrations verified on staging, all Stage 8 tests passing (`Passed` with zero skipped assertions), explicit user approval for Vercel production deploy.
- **Rollback:** Vercel instant rollback to previous READY deployment (`8cab5c2`), backward-compatible additive DB schemas (no destructive drops of active tables during transition).
