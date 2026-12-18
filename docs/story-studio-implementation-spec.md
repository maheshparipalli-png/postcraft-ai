# PostCraft AI — Story Studio Implementation Specification

**Status:** Approved for specification and staged implementation planning  
**Date:** 2026-12-18  
**Scope:** New independent Story Studio module; no production deployment or LinkedIn publishing without explicit approval.

## 1. Product objective

Create a separate PostCraft AI workflow that turns user-supplied experiences, company milestones, business case studies, interviews, documents, and other source material into short, narrated, documentary-style videos suitable for LinkedIn.

The reference experience is a founder-story post: a personal narrative with a strong opening, chronological/emotional progression, narration, supporting visuals, subtitles, music, and a purposeful conclusion.

Story Studio is not merely a text-to-video prompt box or a slideshow export. It must provide a reviewable script, scene-level storyboard, real audio narration, composed visuals, a rendered MP4, and an optional user-approved LinkedIn publishing step.

## 2. Product boundaries

- New route: `/story-studio`.
- Independent navigation entry labelled **Story Studio**.
- Do not repurpose or replace Writer, PostCard V2, Idea Radar, Carousel Ideas, or the existing `/visual-studio` redirect.
- Reuse existing authentication, account ownership, AI provider routing, billing/access checks, logging conventions, and LinkedIn connection only after verifying their interfaces.
- Story Studio drafts and renders must be separate from existing post/card records unless a deliberate integration is designed and reviewed.
- No automatic publishing. Publishing always requires a user action and confirmation.
- Do not deploy, push, commit, alter production data, or publish to LinkedIn without explicit approval.

## 3. User journey

### Step 1 — Create a story
Supported inputs:
- Typed description or pasted text.
- Existing LinkedIn post or public article URL (retrieve only content the user is authorised to use; show retrieval limitations).
- Uploaded text/document files.
- Audio recording or transcript, subject to supported formats and upload limits.
- User-provided photographs and video clips.

The user selects a story purpose: personal journey, company story, inspirational lesson, business case study, customer story, or custom.

### Step 2 — Develop the narrative
Generate up to three clearly differentiated narrative approaches:
- Personal and emotional.
- Inspirational and reflective.
- Professional and business-focused.

Each approach must be grounded in the supplied material. The system must not invent experiences, dates, quotes, credentials, statistics, dialogue, hardships, achievements, or third-party endorsements. Missing facts must be represented as questions/placeholders and confirmed by the user.

### Step 3 — Edit and approve the script
Provide editable fields for title, hook, narration, scene sequence, and closing. Show estimated runtime and word count. Preserve revisions and drafts. Do not start expensive/long rendering until the user approves the script and storyboard.

### Step 4 — Storyboard
Convert the approved script into scenes. Each scene includes:
- Scene order and target duration.
- Exact narration segment.
- Visual description and source type (user asset, licensed stock, generated still, or typography/motion graphic).
- On-screen text and subtitle timing.
- Transition and framing guidance.
- Provenance/licensing record for each non-user asset.

Allow reordering, editing, replacing and regenerating an individual scene without regenerating the whole project.

### Step 5 — Voice and visual assets
First release should prioritise reliable narration plus photographs, copyright-cleared stock footage, user uploads, and motion graphics. Generative video is optional and must not be a dependency.

Voice controls: available voice, language, speaking style, pace, and preview. Never clone a real person's voice without documented consent and appropriate controls. Provide a non-cloned default voice.

Music must be user-provided, public-domain, or appropriately licensed for commercial/social publishing. Keep the licence/source record. Provide a no-music option.

### Step 6 — Render and preview
Render a complete MP4 with narration, visual timing, subtitles, transitions, and optional music. Provide preview, download, render status, failure reason, and retry. Support scene-level replacement and rerender. Retain intermediate assets according to a documented retention policy.

### Step 7 — LinkedIn handoff
Prepare caption and hashtags separately from the video. Validate the current LinkedIn video requirements and account permissions before implementation. Upload as a video post only after the user previews the final asset and explicitly confirms publishing. Store the returned LinkedIn post identifier/status and handle uncertain API outcomes without encouraging duplicate posts.

## 4. Initial output presets

Offer three presets, with dimensions and encoding settings verified against current LinkedIn documentation before release:

| Preset | Target dimensions | Intended use |
|---|---:|---|
| Portrait | 1080 × 1920 | Mobile-first short story |
| Square | 1080 × 1080 | Feed-friendly story |
| Landscape | 1920 × 1080 | Documentary/interview |

The renderer must preserve safe margins for subtitles and on-screen text. Use a configurable frame rate and H.264/AAC MP4 output initially; verify current LinkedIn codec, duration, aspect ratio, file-size and upload constraints before enabling publishing.

## 5. Architecture proposal

### Application
- Existing Next.js application and established UI patterns.
- Server-side API routes for project creation, script generation, asset registration, storyboard changes, render-job creation/status, and LinkedIn publishing.
- Existing AI router for narrative/script generation, with provider fallback and structured-output validation.
- Reuse existing authentication and billing checks, but do not assume a specific existing table or policy without inspecting it.

### Rendering
- FFmpeg is installed on the user's Windows PC at the time of audit, but this local executable is not a production rendering service.
- Production must use a separately provisioned, isolated background rendering worker/container with a pinned FFmpeg build, resource limits, job timeouts, and controlled temporary storage.
- The existing Oracle VM may be evaluated as a worker host, but CPU, RAM, disk, egress, availability, security, and operational capacity must be measured before selecting it.
- Do not run long renders inside ordinary Next.js request handlers or rely on a user's desktop being online.
- Use a durable job queue with idempotent job IDs, bounded retries, progress updates, and cleanup of temporary files.
- Worker should fetch only authorised project assets, render, validate the output with ffprobe, and upload the finished MP4 to private storage.

### Voice
- Evaluate self-hosted Kokoro and Piper as candidate TTS engines. Verify the exact model/voice licence, commercial-use rights, language coverage, redistribution conditions, hardware requirements, and quality before selection.
- No paid per-generation TTS API is required for the initial design, but self-hosting still consumes compute, storage, bandwidth, and maintenance resources.
- Edge-hosted/community endpoints are not a production dependency unless their terms, stability, privacy, and usage limits are verified.

### Storage
- Existing Supabase storage currently includes a `postcraft-images` bucket. The audit did not establish a video bucket or video-specific access policy.
- Propose a separate **private** bucket for Story Studio source assets, audio, intermediate files, and final renders.
- Use per-user object paths and short-lived signed URLs; never expose service-role credentials or make private story videos publicly readable by default.
- Define file type, size, duration, quota, retention, deletion, and orphan-cleanup rules.
- Check current Supabase documentation and project settings before implementing buckets, RLS/storage policies, or schema changes.

### Data model (proposed, subject to schema review)
- `story_projects`: owner, title, purpose, input/source metadata, selected narrative, approved script, status, timestamps.
- `story_scenes`: project owner/project reference, order, narration segment, duration, visual specification, asset references, subtitle/transition settings.
- `story_assets`: owner, project, storage path, media type, provenance/licence, metadata, duration/dimensions, checksum.
- `story_render_jobs`: owner, project, status, progress, render preset, worker attempt, error code/message, output asset, timestamps.
- `story_publications`: owner, project, LinkedIn post/video identifiers, status, caption, publication timestamps, uncertainty/reconciliation fields.

All exposed tables require RLS and explicit owner-based policies. Updates must enforce ownership in both USING and WITH CHECK. Validate all referenced storage paths against the authenticated owner. Avoid storing access tokens or secrets in project rows.

## 6. Proposed API surface

Names are provisional and must be reconciled with existing route conventions before coding:

- `POST /api/story-studio/projects` — create project.
- `GET /api/story-studio/projects` — list current user's projects.
- `GET/PATCH/DELETE /api/story-studio/projects/[id]` — read/update/delete owned project.
- `POST /api/story-studio/projects/[id]/story-options` — generate narrative options.
- `POST /api/story-studio/projects/[id]/script` — generate or revise script.
- `POST /api/story-studio/projects/[id]/scenes` — create/update storyboard.
- `POST /api/story-studio/projects/[id]/assets` — register/upload asset through a controlled upload flow.
- `POST /api/story-studio/projects/[id]/renders` — enqueue render job.
- `GET /api/story-studio/renders/[jobId]` — read job status/progress.
- `POST /api/story-studio/renders/[jobId]/retry` — retry eligible failed job.
- `POST /api/story-studio/projects/[id]/publish` — explicit, confirmed LinkedIn video publication.

Use request validation, authentication, billing/access checks, ownership checks, rate limits, file validation, idempotency, safe error messages, and audit logging. Never log credentials, signed URLs, full private scripts, or raw uploaded media.

## 7. LinkedIn publishing work

The inspected existing `app/api/linkedin/publish/route.ts` supports text posts, images, and PDF documents/carousels. It does not currently implement a video upload flow.

Implementation must separately verify current official LinkedIn API documentation, product access, scopes, member/organisation author rules, video upload initialisation, upload instructions/chunking, finalisation, processing status, and Posts API payload. Reuse the existing encrypted LinkedIn session only through the established server-side helper. Do not assume existing scopes are sufficient.

Use a publication reservation/idempotency strategy similar to the existing publication history pattern. If LinkedIn's response is uncertain, mark the publication uncertain and instruct the user to verify LinkedIn before retrying. Never automatically retry a potentially successful post.

## 8. No-cost and operational policy

"No paid generation API" is a design target, not a guarantee of zero operating cost. Compute, VM resources, storage, bandwidth, backups, and maintenance can still incur costs.

Before selecting providers or infrastructure:
1. Verify current free-tier limits and commercial terms.
2. Verify model/voice licences.
3. Measure realistic render time and memory use for sample 30-, 60-, and 90-second videos.
4. Estimate storage and egress per finished video.
5. Confirm the chosen worker can operate within existing infrastructure limits.
6. Establish per-user quotas, maximum video duration/resolution, concurrent jobs, and cleanup.
7. Do not send user data to a third-party provider without clear disclosure and an appropriate privacy basis.

## 9. Security, privacy, and quality requirements

- Strict per-user project, asset, job, and publication isolation.
- Private storage and expiring signed URLs.
- Validate MIME type using file signatures, not filename alone.
- Limit file sizes, duration, decoded dimensions, and archive/document parsing.
- Protect upload and fetch flows against SSRF, path traversal, malicious media, and resource exhaustion.
- Sandbox renderer processes; no arbitrary shell commands from user input.
- Enforce render timeouts, CPU/memory limits, and temporary-file cleanup.
- Preserve source provenance and asset licensing metadata.
- No fabricated quotations, events, claims, or personal details.
- User approval required for final script, storyboard, and publication.
- Clear delete/export and retention behaviour.
- Accessibility: readable captions, contrast, safe text areas, and audio-independent subtitles.

## 10. Phased delivery and acceptance criteria

### Phase 0 — Complete infrastructure/provider verification
- Inspect production hosting and existing Oracle VM capacity without changing services.
- Inspect current Supabase schema/storage configuration and relevant official documentation.
- Verify TTS model/voice licences and run a local quality/latency proof of concept.
- Confirm FFmpeg worker packaging and resource requirements.
- Confirm LinkedIn video API access and current requirements.
- Deliver a cost/limits/risk decision record.

**Gate:** No production changes; no paid API calls; no provider selected on assumption alone.

### Phase 1 — Story Studio foundation
- New navigation item and `/story-studio` route.
- Authenticated project list and create flow.
- Draft persistence, project ownership, and secure storage foundations.
- Responsive UI and clear empty/loading/error states.

**Acceptance:** Users can create, reopen, edit, and delete only their own draft projects; existing PostCraft routes remain unaffected.

### Phase 2 — Narrative and storyboard
- Source intake and evidence tracking.
- Three narrative options, fact-gap prompts, script editor, approval state.
- Scene storyboard with reordering and per-scene editing.

**Acceptance:** Script is grounded in user source; factual gaps are flagged; revisions persist; no render starts before approval.

### Phase 3 — Voice and asset pipeline
- Approved TTS engine integration.
- Asset upload and provenance/licence tracking.
- Voice preview, subtitle timing, and audio alignment.

**Acceptance:** A sample story produces a complete narration track; unsupported formats and unlicensed/unknown assets are blocked or clearly flagged.

### Phase 4 — Rendering worker
- Durable queue, isolated worker, progress reporting, retry and cleanup.
- FFmpeg composition for stills, footage, subtitles, transitions, narration and optional licensed music.
- Three export presets.

**Acceptance:** Reproducible valid MP4; ffprobe validation; failed jobs recover safely; user can preview/download; no cross-user access.

### Phase 5 — LinkedIn video publishing
- Verified video upload protocol and scopes.
- User-reviewed caption and final preview.
- Explicit confirmation, publication reservation, status reconciliation.

**Acceptance:** Successful test publication to an authorised test account, no duplicate publication on retry, and clear handling of uncertain outcomes.

### Phase 6 — Release readiness
- Unit, API, integration, security, storage isolation, rendering, and end-to-end tests.
- Regression tests for Writer, PostCard V2, Idea Radar, Carousel Ideas, auth, billing, and existing LinkedIn image/document publishing.
- Load/resource and cost tests.
- Production backup/release plan and rollback procedure.

**Gate:** User's explicit production deployment approval is required.

## 11. Immediate implementation sequence

1. Preserve the current working tree exactly; do not reset, stash, clean, or overwrite the existing uncommitted work.
2. Complete Phase 0 read-only checks and document verified infrastructure/provider choices.
3. Review the proposed schema against the actual Supabase schema and current Supabase documentation.
4. Implement the Story Studio foundation on an isolated feature branch or isolated worktree only after confirming the user's preferred development target and safe handling of existing changes.
5. Develop incrementally with tests after each phase.
6. Do not commit, push, deploy, modify production data, incur paid generation charges, or publish to LinkedIn without explicit approval.

## 12. Audit facts captured on 2026-12-18

- Local repository: `C:\Users\mahes\Documents\postcraft-ai`.
- Local branch observed: `reconcile/idea-radar-20261209`.
- Working tree was already dirty, with numerous modified tracked files and untracked files. Preserve them.
- `package.json` includes Next.js 16.3.4, React 19.2.8, Supabase JS/SSR and Sharp; no FFmpeg, Remotion, or dedicated TTS package dependency was declared.
- FFmpeg and FFprobe executables were found on the Windows PC at `C:\ffmpeg\bin\`.
- No `app/story-studio` or `app/api/story-studio` route existed locally at audit time.
- Production `/story-studio` returned 404 at audit time.
- Existing `/visual-studio` route redirects to `/postcard-v2`.
- Existing LinkedIn publishing route supports text, image, and PDF document media; no video upload implementation was found in the inspected source.
- Existing Supabase image bucket `postcraft-images` is public-read. Do not reuse this public bucket for private story video or source assets.
- Environment variable names were inspected only; secret values were not read or disclosed.
- No files, dependencies, databases, services, or production settings were changed during the read-only audit.

---
**Decision:** Proceed with Phase 0 verification and then implement Story Studio incrementally. Production release and LinkedIn publishing remain approval-gated.
