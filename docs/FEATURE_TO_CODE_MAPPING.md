# Feature-to-Code Mapping & Migration Classification

Classification legend per Stage 1 instructions:
- **A. Reuse unchanged**
- **B. Improve** (fix bugs, harden security, or extend capabilities)
- **C. Integrate into unified navigation & Studio**
- **D. Build new**
- **E. Retire only after replacement is verified**

---

## 1. Core Infrastructure, Auth, Billing & Admin

| Module / File(s) | Class | Target Role & Required Changes |
|---|---|---|
| `proxy.ts`, `lib/supabase/proxy.ts`, `lib/supabase/{client,server,admin}.ts`, `app/auth/*`, `app/login/page.tsx` | **B** | Reuse auth/session refresh; add `/studio`, `/discover`, `/engage`, `/publish`, `/analyse`, `/video`, `/visual-explainer` to `isProtected()`; allow `/api/linkedin/status` and `/api/linkedin/disconnect` for expired users; fix missing-profile edge case. |
| `lib/billing/{access,access-policy,razorpay}.ts`, `app/billing/*`, `app/pricing/*`, `app/api/billing/*` | **A** | Keep Razorpay trial/grace/checkout-lock/webhook engine unchanged. |
| `lib/admin/access.ts`, `app/admin/*`, `app/api/admin/*` | **B** | Keep RBAC & user lifecycle (including untracked `delete/route.ts`). Fix SSRF + stored key leakage in `PUT /api/admin/ai-config` & `GET /api/admin/ai-models`; replace `listUsers({ perPage: 1000 })` with paginated lookup; remove queries to dropped `commentcraft_comments`/`commentcraft_posts`; add Usage & Storage admin views. |
| `lib/ai/{config,provider,anthropic,ollama,errors,json}.ts`, `lib/ai/openai-compatible.ts`, `lib/ai/response-quality.mjs`, `lib/ai/image*.ts` | **B** | Keep FreeLLMAPI integration & AES-256-GCM config. Fix `responseQualityIssue()` `minPostWords` vs non-JSON mismatch; fix `qualityRetryModel()` (`qwen3.8-27b` vs `qwen/qwen3.8-27b`); add usage/latency logging (`ai_usage_records`) and TTS/STT capability routing. |

---

## 2. Discover, Research & Inspiration

| Module / File(s) | Class | Target Role & Required Changes |
|---|---|---|
| `lib/research/{verify-source,public-fetch,article-content,youtube-transcript,youtube-discovery,youtube-freshness,rss-discovery,discovery,discovery-recency}.ts/.mjs` | **B** | Reuse SSRF-safe source verifier, JSON-LD extraction, YouTube transcript/ASR, and RSS discovery. Add auth/billing check to `/api/verify-source`; consolidate unused `lib/research/news.ts` or retire it. |
| `app/ideas/*`, `app/api/ideas/{route,refresh,trends,opportunity,social}.ts`, `lib/idea-radar/*` | **B + C** | Integrate into **DISCOVER**. Port `6c58deb` `"used"` filtering & publish auto-mark from `75a4a9e`; add unsave toggle; wire orphaned `angles` / `generate-post` UI; remove duplicate cluster grid in `app/ideas/page.tsx`; add "Send to Content Studio" alongside "Send to PostCard". |
| `app/page.tsx`, `app/home-client.tsx`, `app/api/discover/editorial/stream/route.ts` | **B + C** | Split marketing landing (`MarketingHome`) from authenticated **HOME** dashboard (`app/home/page.tsx`) and **DISCOVER** workspace. Fix empty `finally {}` in `discoverIdeas()`. |
| `app/api/discover/editorial/route.ts` | **E** | Duplicate non-stream editorial endpoint unused by UI; retire after verifying `/stream` and Studio intelligence endpoints. |
| LinkedIn Inspiration Engine (`/discover/inspiration`, `inspiration_items`) | **D** | New manual import (URL metadata, text, screenshot OCR, image, PDF), structural analysis, and searchable library. |

---

## 3. Unified Content Studio & Creation Formats

| Module / File(s) | Class | Target Role & Required Changes |
|---|---|---|
| Shared Content Intelligence Engine (`lib/studio/intelligence/*`) | **D** | Build shared reasoning layer unifying `lib/ai/editorial.ts`, `lib/idea-radar/ai.ts`, and `lib/postcard/commentary-visual.ts` with `brand_profiles`, claim provenance (`verified_fact` vs `opinion`/`gap`), and multi-format recommendations. |
| `app/create/page.tsx`, `app/api/ai/route.ts`, `lib/ai/write-refinement.mjs` | **B + C** | Integrate into **CREATE -> Unified Content Studio (Text)**. Restore handler-level `getBillingAccess()` on `/api/ai`; fix `continueToPostCard()` dropping `article`, `selectedAngle`, `cardPoints`; add project persistence. |
| `app/postcard-v2/composer.tsx`, `app/api/postcard-v2/*`, `lib/postcard/{card-layout,composer,png,carousel-pdf,commentary-visual,commentary-template,account-drafts,handoff,validate-image}.ts` | **B + C** | Core **Visual & Carousel Production Engine**. Keep SVG/PNG & `pdf-lib` pipelines; expand templates for infographics, stat cards, comparisons, timelines, process diagrams; wire `/api/ai/image` for optional backgrounds; link outputs to `content_projects` / `content_deliverables`. |
| `75a4a9e` Carousel Ideas (`app/carousel-ideas/*`, `app/api/carousel-ideas/route.ts`, `lib/postcard/carousel-quality.ts`) | **B + C** | Cherry-pick/merge from `75a4a9e`; fix `error_code: null` bug when empty, broaden candidate pool beyond top 12 when <2 pass, support YouTube transcript sources, and integrate under **CREATE -> Carousels**. |
| `app/postcard/*`, `app/visual-studio/*` (`_legacy/*`), `app/api/postcard/{quote,story}/*` | **B / E** | Retire `_legacy/LegacyPostCard.tsx` and `_legacy/LegacyVisualStudio.tsx` (**E**). Optionally integrate Quote/Story engines (**B**) as Studio prompt starters or retire if unused. |
| Long-Form & Knowledge Formats (Articles, Newsletters, Presentations, Guides, Polls, Discussions) | **D** | New deliverables under **CREATE** sharing `content_projects` + `content_strategies` + `pdf-lib` / Markdown / slide exports. |

---

## 4. Story Studio & Video Production

| Module / File(s) | Class | Target Role & Required Changes |
|---|---|---|
| `8cab5c2` Video Studio (`app/video/*`, `app/api/video/*`, `lib/video/free-providers.ts`) & local `app/visual-explainer/*` | **B + C** | Merge `8cab5c2` into unified branch, then refactor into **CREATE -> Videos (Story Studio)** per `docs/story-studio-implementation-spec.md`. Move FFmpeg + Kokoro/Piper rendering out of Next.js `/api/video/render` into an isolated background worker (`render_jobs`); add narrative variants, licensed music registry, subtitles, and `ffprobe` validation. |

---

## 5. Engage, Publish & Analyse

| Module / File(s) | Class | Target Role & Required Changes |
|---|---|---|
| `app/comment/*`, `app/api/commentcraft-ai-v2/route.ts`, `app/api/commentcraft-{queue,review,ocr}/*`, `lib/comment-intelligence-v2/*`, `supabase/functions/commentcraft-ai-v2/*` | **B + C** | Integrate under **ENGAGE**. Fix duplicate `AI_PROVIDER_TIMEOUT_MS` syntax error in `supabase/functions/commentcraft-ai-v2/index.ts`; add reply assistance, discussion summaries, and follow-up question workflows. |
| `app/commentcraft/*`, `app/commentcraft_old/*`, `app/api/commentcraft-ai/route.ts`, `supabase/functions/commentcraft-ai/*`, `CommentControls.tsx`, `CommentInput.tsx` | **E** | Retire legacy CommentCraft after verifying `/engage` parity (keep `/comment` & `/commentcraft` redirects). |
| `app/api/linkedin/*`, `lib/linkedin.ts`, `lib/linkedin/publication-state.ts`, `8cab5c2` `/api/video/linkedin-{upload,publish}` | **B + C** | Unify text, image, PDF, and video publishing under **PUBLISH** with idempotency reservations (`postcraft_publications` / `publishing_records`), Content Calendar, and Publishing History. |
| `app/workspace/page.tsx` | **C** | Surface unified `content_projects` + legacy `posts` in **HOME** and **PUBLISH -> Draft management**. |
| `app/auto-post/page.tsx`, `app/auto-publish/page.tsx`, `app/api/auto-post/draft/route.ts` | **E** | Retire broken `/auto-post` (calls missing `/api/auto-publish/run`) and `/auto-publish` redirect once **PUBLISH** + Content Calendar are verified. |
| Analytics Module (`/analyse`) | **D** | New performance dashboard, format/topic comparisons, hook analysis, and Studio feedback loop (strictly using authorized LinkedIn metrics or user-imported data). |
