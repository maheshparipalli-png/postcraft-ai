# Stage 8 Release Readiness Report

**Date:** 18 December 2026
**Branch:** feat/postcraft-studio-stage1
**Stage 7 baseline:** db50d96, following 114197f
**Release decision:** Stage 8 local verification and substantial authenticated Preview acceptance passed. User approved hosted worker provisioning and live LinkedIn testing, with production deployment authorized only after the remaining release checks pass. Release is held while those checks remain incomplete.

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
| FreeLLMAPI provider/fallback | Partially passed | Authenticated Preview generated multiple draft formats and direct video rendering with narration. Forced-provider failure/fallback remains covered by deterministic tests only. |
| Isolated FFmpeg worker | Passed (fixture) | npm run test:worker executes the actual --once worker with a local fake Supabase/TTS service, validates upload and completed job, and probes H.264/AAC output for square 720p (1s), portrait 1080p (30s), landscape 1080p (60s), including soft and burned-in subtitles and output duration validation. A fourth fixture exercises worker failure and subsequent successful retry. No production jobs or provider calls. |
| Local Docker worker image | Passed | Built postcraft-stage8-worker:verified with patched production dependencies and zero runtime audit findings. Container smoke confirmed Node 22.24.0, FFmpeg/FFprobe 5.1.9, DejaVu Sans, tsx 4.23.16, and Next.js 16.5.3. |
| OCI worker deployment | Partially passed | SSH access established, exact commit image built on OCI, and one real Preview job completed. Independently probed private H.264/AAC MP4 with subtitle track; hosted retry/recovery and continuous service remain to be verified. |
| Preview smoke | Passed | READY deployment of 5aa6bde; /login returned 200 and six Studio, video and admin endpoints returned the application's 401 Authentication required response. |
| Browser master workflow | Partially passed | Signed-in Preview covered intake, intelligence/approval, drafts, calendar, engagement, analytics, direct video rendering and idea handoff. Live publishing and hosted worker execution remain unverified. |
| Legacy authenticated regressions | Partially passed | Authenticated Preview navigation and several Writer/PostCard/Idea Radar/Carousel/CommentCraft flows loaded or generated drafts. Complete regression coverage and export artifact inspection remain outstanding. |
| Live LinkedIn text/image/PDF/video publishing | Partially passed | Corrected Preview OAuth, published one approved text deliverable, verified the LinkedIn publication ID and history, and observed the disabled Already Published control. Media publication and independent duplicate-request verification remain pending. |
| Production deployment | Not Tested | Production deployment is approval-gated; feature branch Preview approved separately. |

## Master workflow acceptance

| Workflow | Status |
|---|---|
| Idea Radar -> Studio intake -> analyse/approve | Passed on authenticated Preview; a real Idea Radar item opened as a persisted Studio intake project. |
| Text/poster/carousel generation, independent edits/revisions, PNG/PDF export | Partially passed: carousel/article/guide and text/poster/story drafts generated; revision 2 persisted. PDF download event occurred but contents were not inspected; PNG export artifact not verified. |
| Story storyboard/render -> preview -> MP4 export | Direct hosted render and one OCI worker render passed. Stored worker output independently verified as 720×1280 H.264/AAC, mov_text subtitles and 7-second duration. Worker-output selection and reopening in Preview require verification of the follow-up UI fix. |
| Publish Hub calendar scheduling and history | Passed for authenticated Preview test slot; saved then cancelled. No LinkedIn publish. |
| Engage discussion intelligence and draft selection | Passed for synthetic discussion; summary and reply drafts generated. No comment was sent. |
| Analyse manual/CSV import and recommendation generation | Passed with a real LinkedIn analytics row: one snapshot persisted with 12 impressions and zero reactions/comments/reposts; recommendations cited the single snapshot. |
| Failure recovery and duplicate LinkedIn publishing prevention | Partially passed. Published text moved to published status and its publish control was disabled. Server-side duplicate request and hosted worker failure recovery remain unverified live. |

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
2. Feature-branch push and Preview were approved, completed and checked at 5aa6bde. Authenticated Preview acceptance is partially complete; remaining tests are listed below.
3. Provision and validate a hosted staging worker after infrastructure approval; complete artifact inspection and any required second-user/provider-fallback checks. Obtain explicit approval immediately before any live LinkedIn test publishing.
4. Record all results and obtain explicit approval before merge/production deployment.
5. If rollback is required, restore the prior READY Vercel deployment at 8cab5c2 (postcraft-otll6ivbg-ninesix.vercel.app); stop or revert any new worker separately, preserve queued jobs and private assets, and keep additive database schema/history intact. If a database issue requires a change, review a forward repair with a backup and obtain separate approval for production writes. Do not drop data or replay uncertain LinkedIn publications.

No production application deployment, DNS change, OCI change or live LinkedIn publish was performed. The approved integration-branch push succeeded at 5aa6bde. Vercel Preview is READY at https://postcraft-6jcwadmtl-ninesix.vercel.app for that exact commit. Production was verified still READY at 8cab5c2.


## Authenticated Preview acceptance (18 December 2026)

Verified on READY Preview commit 5aa6bde with the user-supplied signed-in account.

| Check | Result |
|---|---|
| Login and Studio Home | Passed; dashboard displayed real inventory. |
| Unified project intake | Passed; created the explicitly labeled Stage 8 QA project (8da0fe2f-d5c5-4aa3-8fbf-c5db49a215d5). |
| Content Intelligence and strategy approval | Passed; user-note classification, fact gaps, editorial angles, and strategy approval persisted. |
| Multi-format generation | Passed; carousel, article and guide generated with FreeLLMAPI auto. |
| Revision saving | Passed; carousel revision 2 appeared alongside immutable revision 1. |
| PDF export | Download event observed; downloaded file contents were not inspected. |
| Publish Hub calendar | Passed; fixture slot saved, then cancellation verified. |
| Engage Hub | Passed; synthetic discussion produced summary, follow-up questions and manual reply drafts; no comment was sent. |
| Analyse | Passed; actual inventory and recommendations were verified, then one real LinkedIn analytics snapshot was imported and persisted (details below). |
| Legacy page navigation | Passed; Idea Radar, Writer, PostCard V2, Carousel Ideas, CommentCraft, Billing, Admin, AI Usage and Video Studio loaded in the authenticated Preview. Functional generation workflows beyond the listed checks remain unverified. |

The QA project and its drafts, revision history, and synthetic engagement record were retained as test evidence. Calendar slot cancellation was verified. LinkedIn was disconnected and no external publication was performed. Browser release acceptance is partially passed; remaining checks include hosted worker job execution, export artifact inspection, independently authenticated cross-user testing, forced provider fallback, and explicit LinkedIn test publishing. Production stays approval-gated.

## Remaining Stage 8 Preview tests (18 December 2026)

Further authenticated tests were run on READY Preview commit 5aa6bde:

| Check | Result |
|---|---|
| Idea Radar handoff | Passed. Sent a real listed story to Content Studio; the resulting project persisted with `idea_radar` intake metadata and source context. |
| Additional format generation | Passed. Generated LinkedIn Post, PostCard Poster, and Story Video drafts in the existing QA project. Poster preview and story handoff appeared; drafts remained unpublished. |
| Hosted direct video render | Passed. Rendered a two-scene portrait MP4 in Preview using FreeLLMAPI narration and subtitles. UI confirmed H.264/AAC and exposed a private preview/download link. The media was not downloaded for independent frame-by-frame inspection. |
| Hosted background worker | Blocked on worker hosting. Preview accepted a queued portrait render job, but no worker claimed it; the job remained at 0% and was cancelled. Local Docker/FFmpeg worker integration fixtures remain passed. A hosted worker requires infrastructure provisioning and a real staging job. |
| Real analytics import | Passed. Imported one row from the user's LinkedIn post analytics (12 impressions, 0 reactions, 0 comments, 0 reposts). Dashboard confirmed the persisted snapshot; recommendations explicitly described the one-snapshot sample. The CSV identified the post by title and capture date, without a publication foreign key. |
| Live LinkedIn publishing | Not run. Preview reports LinkedIn disconnected. No post or file was sent to LinkedIn. |

The import adds an actual user analytics snapshot to the Preview account; it is not synthetic test data. Direct hosted rendering demonstrates the Preview route works, but does not validate background worker lease/heartbeat/retry behavior on a hosted worker. The visual artifact export and independent second-user browser checks remain incomplete.

## Follow-up authorization and access checks

- User approved hosted worker provisioning and live LinkedIn testing, and authorized production deployment conditionally on all remaining Stage 8 release checks passing.
- OCI provisioning remains blocked on access to the intended host/tenancy. The local machine has an SSH client but no OCI CLI configuration or visible SSH identity files. No authenticated OCI session was available. A host/tenancy and authorized access are needed to inspect resources before provisioning.
- The Preview's Connect LinkedIn action reached LinkedIn's login page, with the OAuth callback set to the production domain. The Preview sets host-scoped state/return cookies, so a production callback cannot verify the Preview state. Configure a dedicated Preview callback URI in the LinkedIn developer app and Preview-specific environment settings, then repeat authorization with the designated account. No post was sent.
- Production deployment remains conditional on completing the outstanding verification. No production deployment was initiated in this follow-up.

## Corrected Preview OAuth and live text acceptance

- Added the stable feature-branch Preview callback to the existing LinkedIn app allowlist and created the Preview-only, branch-specific `LINKEDIN_REDIRECT_URI` in Vercel. Redeployed the same Stage 8 commit `5aa6bde`; replacement deployment `postcraft-hrdg9kptj-ninesix.vercel.app` is READY, with branch alias `postcraft-ai-git-feat-postcraft-studio-stage1-ninesix.vercel.app`.
- The user completed OAuth authorization. The corrected branch returned `linkedinConnected=1` and Publish Hub reported an active LinkedIn session.
- Saved and approved revision 2 of the labeled QA text deliverable. With user authorization, submitted one live post identifying itself as a PostCraft Studio release verification post. LinkedIn returned `urn:li:share:7539737632822595584`. Publish Hub displayed success, the deliverable status changed to published, the button changed to disabled Already Published, and History & Exports displayed the same publication ID. This verifies the text path and UI duplicate prevention; server-side duplicate rejection has not been exercised against LinkedIn.
- The OCI tab still displayed the Cloud Account Name prompt after the user reported sign-in. Requested the tenancy name or exact authenticated console URL to reach the intended host. Hosted worker provisioning has not begun. Live image/document/video publishing, private export artifact validation and hosted two-account RLS checks also remain open. Production deployment remains held under the user's conditions.

## OCI worker provisioning and live render verification

- Authenticated into the approved OCI tenancy and inspected the two running instances in Hyderabad. `freellmapi-server` has 1 OCPU (2 logical CPUs), 8 GB configured RAM, 5.7 GB available RAM at the start of testing, and 17 GB available root storage. The second instance has only 1 GB RAM. Existing SSH identity authenticated with strict known-host verification. Podman 5.8.2 and the existing FreeLLMAPI container were running.
- Built a separate rootless `localhost/postcraft-render-worker:5aa6bde` image from the exact Stage 8 commit. The worker's production dependency install reported zero known vulnerabilities. Required server variables were installed in a restricted 0600 environment file on the host. Preview and production use the same Supabase project, so the test worker was run only once after verifying the single queued job was the labeled QA job.
- Initial rootless CPU quota failed before the worker started because the CPU cgroup controller is unavailable. Retried using a 3 GB memory limit, 256 process limit and lower process priority; the container started, completed the job and stopped. No continuous worker polling service is running yet.
- Job `9abc863c-18e9-4ccc-9826-14e4f7cb4e60` completed at 100% on attempt 1, with no error code and output asset `f3948afd-5ba5-481d-9c04-8ef555d9fe3f`. Independently downloaded the QA output inside a temporary verification container and confirmed via FFprobe: H.264 720×1280, AAC audio, `mov_text` subtitles, 7.0 seconds, 70,282 bytes. The private asset is rights-confirmed and the authenticated job API returned completion plus a private download link.
- Identified a Preview UI acceptance gap after reopening: background job history did not display and the worker result could not be selected for upload. Follow-up implementation adds a saved project URL, initial job loading, a completed-worker-output selection control, explicit job-load errors and clearing render state on new projects. Release requires verification of this follow-up in Preview before deployment.
