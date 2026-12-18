# Target PostCraft Studio Architecture

**Status:** Stage 1 Proposed Architecture — **Awaiting User Approval**

---

## 1. Core Architectural Shift

Transform PostCraft AI from isolated single-format tools into **one project-centric content studio** anchored on a shared Content Intelligence Engine:

```text
+-----------------------------------------------------------------------------+
|                        POSTCRAFT STUDIO (Next.js App)                       |
+-----------------------------------------------------------------------------+
| HOME | DISCOVER | CREATE (Unified Studio) | ENGAGE | PUBLISH | ANALYSE | ADMIN |
+-----------------------------------------------------------------------------+
                                      |
          +---------------------------+---------------------------+
          v                           v                           v
+-------------------+     +-----------------------+     +---------------------+
| Content           |     | Shared Content        |     | Production Engines  |
| Intelligence      |---->| Project Graph         |---->| - Text & Long-Form  |
| Engine            |     | (1 Project -> N       |     | - PostCard V2 (Img) |
| - Source Intake   |     |  Deliverables +       |     | - Carousel (PDF)    |
| - Fact vs Opinion |     |  Revisions + Voice)   |     | - Docs / Guides     |
| - Perspective     |     +-----------------------+     | - Story Studio (MP4)|
| - Format Advisor  |                                   +---------------------+
+-------------------+                                             |
          ^                                                       v
          |         +-----------------------------------+  +------------------+
          +---------| Performance & Engagement Loop     |<-| LinkedIn Gateway |
                    | (Analytics + CommentCraft V2)     |  | (Text/Img/PDF/   |
                    +-----------------------------------+  |  Video, Idemp.)  |
                                                           +------------------+
                                     |
          +--------------------------+--------------------------+
          v                                                     v
+----------------------------------+     +------------------------------------+
| FreeLLMAPI Gateway (OCI / Caddy) |     | Isolated Media Render Worker       |
| - Chat / Structured JSON         |     | - Job Queue (render_jobs table)    |
| - Vision / Image / TTS / STT     |     | - Pinned FFmpeg + FFprobe          |
+----------------------------------+     | - Self-hosted TTS (Kokoro / Piper) |
                                         | - Private Bucket Signed URLs       |
                                         +------------------------------------+
```

---

## 2. Unified Navigation & Route Map

Preserve backward compatibility via redirects from legacy routes while converging on the unified navigation:

| Top Section | Sub-Views | Target Route(s) | Existing Code Reused |
|---|---|---|---|
| **HOME** | Dashboard, Recent projects, Drafts, Content calendar, Performance summary | `/home` (or authenticated `/` view; MarketingHome for guests) | `app/workspace/page.tsx`, `app/home-client.tsx` |
| **DISCOVER** | Idea Radar, Industry trends, Topic research, LinkedIn Inspiration Library | `/discover`, `/discover/trends`, `/discover/inspiration` (redirect `/ideas` -> `/discover`) | `app/ideas/*`, `app/home-client.tsx`, `app/api/ideas/*`, `app/api/discover/*` |
| **CREATE** | Unified Content Studio + format tabs (Text, Posters, Infographics, Carousels, Videos, Articles, Newsletters, Presentations, Guides, Polls, Discussions) | `/studio`, `/studio/[projectId]` (redirect `/create`, `/postcard-v2`, `/carousel-ideas`, `/video`, `/visual-explainer` or embed as Studio format tabs) | `app/create/page.tsx`, `app/postcard-v2/composer.tsx`, `app/carousel-ideas/*`, `app/video/*`, `app/visual-explainer/*` |
| **ENGAGE** | CommentCraft, Comment suggestions, Replies, Discussion intelligence | `/engage` (redirect `/comment` -> `/engage` or keep alias) | `app/comment/*`, `app/api/commentcraft-ai-v2/*` |
| **PUBLISH** | LinkedIn publishing, Content calendar, Draft management, Publishing history, Export | `/publish`, `/publish/calendar`, `/publish/history` (retire/replace broken `/auto-post`) | `app/api/linkedin/*`, `postcraft_publications` |
| **ANALYSE** | Performance dashboard, Content comparisons, Topic performance, Audience response, Recommendations | `/analyse` | New module using authorized LinkedIn analytics / user-imported metrics |
| **ADMIN** | AI providers, Users, Billing, Usage, Storage, Audit logs | `/admin`, `/admin/users`, `/admin/ai-settings`, `/admin/usage`, `/admin/audit` | `app/admin/*`, `app/api/admin/*` |

---

## 3. Shared Content Intelligence Engine (`lib/studio/intelligence/`)

Unify `lib/ai/editorial.ts`, `lib/idea-radar/ai.ts`, `lib/research/verify-source.ts`, and `lib/postcard/commentary-visual.ts` into one deterministic + LLM reasoning pipeline:
1. **Source Normalization & Provenance:** Accepts URL, YouTube URL, uploaded file (PDF/DOCX/TXT/audio/video), pasted text, or manual LinkedIn inspiration item. Tags every claim as `verified_fact`, `source_opinion`, `user_perspective`, `hypothesis`, or `unknown_gap`.
2. **Brand & Voice Profile (`brand_profiles`):** Injects user's tone, audience, industry, forbidden clichés, and signature framing without overriding factual grounding.
3. **Editorial Strategy (`content_strategies`):** Generates 3 distinct angles, recommends best-fit formats (e.g., Text + Poster + 7-slide Carousel + 60s Story Video), and surfaces **factual gaps as user questions**—never inventing quotes, statistics, or personal anecdotes.
4. **Cross-Format Deliverable Generators:** All formats consume the **same approved `ContentStrategy` + verified `ResearchSource[]`**, maintaining a single project ID (`content_projects`) with per-deliverable revisions (`content_deliverables` & `content_revisions`) and independent publication statuses.

---

## 4. LinkedIn Inspiration Engine (Manual Only)

- **Inputs:** Pasted LinkedIn post text, LinkedIn post URL (stored as user-supplied metadata/reference—no automated scraping), uploaded screenshot/image (processed via existing Tesseract OCR + vision model), or uploaded PDF carousel.
- **Analysis:** Extracts hook archetype, narrative arc, formatting cadence, visual composition, CTA pattern, and engagement mechanism.
- **Original Synthesis:** Lets the user apply the *structural pattern* to their own verified topic/experience—enforcing originality checks so source phrasing is not plagiarized.
- **Library:** Searchable `inspiration_items` table with tags, format, and hook classification.

---

## 5. Production Engines

- **Visual Production Engine (PostCard V2 + Sharp + AI Backgrounds):**
  - Keep PostCard V2 (`lib/postcard/card-layout.ts`) as the deterministic, typography-safe SVG/PNG engine.
  - Expand templates for quote posters, stat cards, comparison matrices, timelines, process diagrams, and before/after graphics.
  - Wire `/api/ai/image` optionally as background artwork inside the `photo` theme (never overwriting text legibility).
- **Carousel & Document Engine (`pdf-lib`):**
  - Integrate `75a4a9e`'s Carousel Ideas discovery + PostCard V2's slide editor/PDF exporter into Studio's Carousels, Presentations, Guides, Playbooks, Checklists, and Reports generators.
- **Story Studio / Video Production Engine:**
  - Merge `8cab5c2`'s `/video` and `/visual-explainer` foundations with `docs/story-studio-implementation-spec.md`.
  - Offload TTS + FFmpeg rendering from Next.js request handlers to an **isolated background render worker** reading/writing private `postcraft-videos` storage via durable `render_jobs`.
