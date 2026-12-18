# Stage 8 Release Readiness Report

**Date:** 18 December 2026
**Branch:** feat/postcraft-studio-stage1
**Stage 7 baseline:** db50d96, following 114197f
**Release decision:** Hold production release pending the authenticated acceptance checks, worker hosting and deployment approval.

## Stage 7 finalization

The review corrected linked-record authorization in the API and the analytics RLS policy, exact publication/draft/deliverable totals, silent query failures, invalid integer and UUID inputs, malformed CSV rows and batch truncation, the reporting window and synthetic example data. The migration 20261218180000 was applied to the expressly approved project zbrooqkufiaqoqtrdqrz in a transaction with its history record. A separate read-only query confirmed the 18 columns, RLS, and all three linked-record ownership predicates. Stage 7 was committed locally as db50d96 with 383 passing tests.

## Stage 8 verification matrix

| Scope | Status | Evidence and remaining verification |
|---|---|---|
| Automated suite | Passed | 385 tests, no failures or skips. Includes legacy and Studio domain suites plus new auth/billing/suspension and media-spoofing cases. |
| Type checking | Passed | Next route generation and TypeScript no-emit check. |
| ESLint | Passed | Zero errors; 22 existing warnings. |
| Next production build | Passed | Next.js 16.5.3 security-updated application compile and route generation. |
| Dependency security audit | Passed (updated branch) | Next.js and ESLint config 16.5.3, Sharp 0.35.5, and patched transitive dependencies. Both full and production npm audits report zero known vulnerabilities. |
| Edge Functions | Passed | Deno 2.9.9 checked both CommentCraft entrypoints after three type errors were corrected. No edge-function deployment performed. |
| Authentication and billing | Passed (fixture) | 401 and 402 on GET/POST/PATCH/DELETE across ten Studio/Video API paths using the real proxy with a fixture client. Suspension returns 403. Existing ordinary-user admin tests confirm 403. |
| Database policy catalog | Passed | Read-only remote inspection found RLS enabled for all 12 named Studio tables and authenticated ownership policies. Render jobs have separate select/insert/update policies. |
| Two-account RLS | Passed (isolated database) | Disposable SQL suite in supabase/tests/stage8_rls.sql exercises owner and foreign reads, cross-user updates/deletes and analytics foreign links. All assertions passed in isolated Supabase PostgreSQL 17 with actual Studio migrations and minimal prerequisite table/storage schema fixtures. Remote read-only role simulation was denied by the hosted query role; full hosted two-account E2E remains pending. |
| Upload signature rejection | Passed (unit) | Existing image/PDF negative cases plus spoofed image, MP4/MOV/WebM, WAV/MP3/OGG/M4A, and audio/mpeg header bypass. Video asset registration now inspects a bounded prefix and worker revalidates downloaded media. Actual private storage upload HTTP verification remains pending. |
| FreeLLMAPI public service | Passed (reachability) | /health, /healthz and /api/ping returned 200. /v1/models returned 401 without an API credential. Cloudflare and Caddy headers present. |
| FreeLLMAPI provider/fallback | Blocked | Live authenticated provider catalog/chat/TTS and forced-provider failure require test credentials. Existing deterministic provider failover tests pass. |
| Isolated FFmpeg worker | Passed (fixture) | npm run test:worker executes the actual --once worker with a local fake Supabase/TTS service, validates upload and completed job, and probes H.264/AAC output for square 720p (1s), portrait 1080p (30s), landscape 1080p (60s), including soft and burned-in subtitles and output duration validation. A fourth fixture exercises worker failure and subsequent successful retry. No production jobs or provider calls. |
| Local Docker worker image | Passed | Built postcraft-stage8-worker:verified with patched production dependencies and zero runtime audit findings. Container smoke confirmed Node 22.24.0, FFmpeg/FFprobe 5.1.9, DejaVu Sans, tsx 4.23.16, and Next.js 16.5.3. |
| OCI worker deployment | Blocked | Remote OCI sizing, CPU/RAM/disk, TTS service provisioning and real staging job retry still require verification; local container and fixture tests passed. |
| Browser master workflow | Blocked | A configured isolated preview and authorized test accounts are required. A local web-server start attempt with fixture env was rejected by automatic approval review; the active Studio worktree contains only .env.example. |
| Legacy authenticated regressions | Blocked | Writer, PostCard V2, Idea Radar, Carousel Ideas, CommentCraft, auth, billing and admin are covered by unit/build/proxy tests; authenticated browser workflows remain unverified. |
| Live LinkedIn text/image/PDF/video publishing | Not Tested | Explicit test-account approval needed, including duplicate prevention, publication status and Idea Radar used-marking. |
| Production deployment | Not Tested | Production deployment is approval-gated; feature branch Preview approved separately. |

## Master workflow acceptance

| Workflow | Status |
|---|---|
| Idea Radar -> Studio intake -> analyse/approve | Blocked — authenticated browser and provider session needed. |
| Text/poster/carousel generation, independent edits/revisions, PNG/PDF export | Blocked — authenticated runtime; domain tests passed. |
| Story storyboard/render -> preview -> MP4 export | Passed for fixture FFmpeg composition; authenticated Story Studio and real TTS blocked. |
| Publish Hub calendar scheduling and history | Blocked — authenticated browser and database test account. |
| Engage discussion intelligence and draft selection | Blocked — authenticated provider and browser session. |
| Analyse manual/CSV import and recommendation generation | Blocked — authenticated staging test account and provider; parser/aggregation tests passed. |
| Failure recovery and duplicate LinkedIn publishing prevention | Not Tested live. |

## Security and infrastructure follow-up

- Review the existing render-job RLS write privileges before enabling a production worker. The policy currently authorizes writes by row owner but does not independently restrict job state transitions or verify linked project/asset ownership. The API now rejects invalid cancel/retry transitions and uses the previous status as a compare-and-set condition; the worker's failure update now scopes the video project to the job owner. Prepared and locally verified additive migration 20261218200000_stage8_render_job_write_guards.sql to restrict user-writable columns and states, reject cross-owner video/project/music links, and prevent forged worker completion. Applied it to the hosted project after separate user approval. A separate read-only check confirmed the migration history, active RLS, link checks, restricted authenticated column grants, and preserved service-role update access.
- The previously deployed production commit 8cab5c2 and Stage 5 preview b0e4f88 pin Next.js 16.3.4, affected by published critical advisories. The integration branch is patched; production remains approval-gated. Reference advisories: https://github.com/advisories/GHSA-vcvr-r3jv-pc5j, https://github.com/advisories/GHSA-2464-fhr4-w9xw, https://github.com/advisories/GHSA-wq5f-xc86-pv6w.
- The previous READY preview is postcraft-dx536p0g9-ninesix.vercel.app, built from b0e4f88 on the Studio feature branch. Vercel project reports Next.js on Node 24.x; local Node is 24.20.0. The READY live production deployment remains 8cab5c2 on codex/ai-visual-explainer-production.
- Public DNS still resolves www.ninety6ai.online through Vercel. FreeLLMAPI is reachable behind Cloudflare/Caddy. No direct OCI access or live VM shape/disk/RAM measurements were established; DNS and HTTP observations cannot establish OCI capacity.
- Vercel's documented build ceiling is 45 minutes, default function request and response limit is 4.5 MB (the larger request limit is opt-in and plan-dependent), and function memory is plan-dependent. The video upload path uses private direct storage; the inspiration multipart route permits 15 MB, so files above the configured Vercel request cap require direct uploads or an explicitly configured larger limit. Plan and remaining account quota still need confirmation. The long-running render path must use isolated compute. Sources: https://vercel.com/docs/limits and https://vercel.com/docs/functions/limitations.
- The repo's Vercel cron configuration only schedules Idea Radar refresh and account lifecycle. LinkedIn human-approved publishing stays gated. Verify preview-specific env configuration, storage and runtime limits before creating a new preview.
- Provision a dedicated OCI worker after verifying CPU, memory, free disk, concurrency and actual TTS endpoint. Validate codec, dimensions, duration, subtitles, retry/lease behavior, failure recovery and cleanup using real staging jobs. The fixture TTS returns deterministic WAV audio rather than synthesized speech.

## Release and rollback

1. Verify the applied render-job write-guard migration with two distinct authenticated staging accounts. Confirm backup/snapshot and additive schema compatibility.
2. Obtain approval for feature-branch push and preview build if required. Verify exact commit, deployment health and test environment configuration.
3. Run the authenticated master workflow plus legacy regression suite, real isolated worker and provider fallback; obtain explicit LinkedIn test-account approval and verify live uploads/publishing.
4. Record all results and obtain explicit approval before merge/production deployment.
5. If rollback is required, restore the prior READY Vercel deployment at 8cab5c2 (postcraft-otll6ivbg-ninesix.vercel.app); stop or revert any new worker separately, preserve queued jobs and private assets, and keep additive database schema/history intact. If a database issue requires a change, review a forward repair with a backup and obtain separate approval for production writes. Do not drop data or replay uncertain LinkedIn publications.

No production application deployment, DNS change, OCI change or live LinkedIn publish was performed. The user approved an integration-branch push and Preview deployment after final local checks.
