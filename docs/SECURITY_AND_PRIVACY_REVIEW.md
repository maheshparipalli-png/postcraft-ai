# Security & Privacy Review

**Audit Date:** 18 December 2026  
**Scope:** Static code review of `postcraft-ai` (`0fbd586`, `8cab5c2`, `75a4a9e`) and `freellmapi`. No secret values read or logged.

---

## 1. Critical & High-Priority Findings (Observed in Code)

| ID | Severity | Location | Finding | Required Remediation |
|---|---|---|---|---|
| **SEC-01** | **High** | `app/api/admin/ai-config/route.ts` (`validateInput`, `PUT`), `app/api/admin/ai-models/route.ts` (`GET`) | **SSRF + Stored API Key Exfiltration:** `validateInput()` accepts any `http://` or `https://` `baseUrl` with no private/loopback IP check. In `PUT /api/admin/ai-config` (lines 125–138), an `admin` supplying an attacker `baseUrl` with an empty `apiKey` causes the server to decrypt `runtime.apiKey` from `ai_provider_configs` and send it as `Authorization: Bearer` to that arbitrary URL. | Validate `baseUrl` with SSRF guard (`publicFetch` IP rules / explicit allowlist for local Ollama dev), and **never** reuse stored encrypted `runtime.apiKey` when `input.baseUrl` differs from the stored `config.base_url`. |
| **SEC-02** | **High** | `app/api/ai/route.ts`, `app/api/verify-source/route.ts` | **Missing Handler-Level Auth & Billing Checks:** Uncommitted diff removed `getBillingAccess()` from `app/api/ai/route.ts`; `app/api/verify-source/route.ts` has no auth/billing check. Both rely solely on `proxy.ts`. | Restore explicit `getBillingAccess()` + `supabase.auth.getUser()` inside both route handlers (defense-in-depth). |
| **SEC-03** | **Medium-High** | `lib/linkedin.ts:8` | **Secret Key Reuse Fallback:** `getKey()` falls back to `SUPABASE_SERVICE_ROLE_KEY` or `LINKEDIN_CLIENT_SECRET` if `LINKEDIN_COOKIE_SECRET` is missing. | Fail closed if `LINKEDIN_COOKIE_SECRET` is absent in production; enforce dedicated 32+ byte secret. |
| **SEC-04** | **Medium** | `20260930170000_postcraft_image_storage.sql`, `lib/postcard/image-storage.ts` | **Public Bucket & Raw Image Fetch:** `postcraft-images` is `public = true` (`FOR SELECT TO public`); `persistGeneratedImage()` fetches `input.image.url` with raw `fetch()` instead of SSRF-hardened `publicFetch`. | Route `input.image.url` downloads through `publicFetch` with byte limits; use private buckets (`postcraft-videos`, `postcraft-studio-private`) + signed URLs for all new Studio/Video assets. |
| **SEC-05** | **Medium** | `app/api/admin/audit/route.ts`, `app/admin/users/page.tsx` | **Admin PII & `listUsers` Pagination Bug:** `GET /api/admin/audit` exposes target user emails to non-super admins (inconsistent with `GET /api/admin/users/[id]`). Both files call `listUsers({ perPage: 1000 })` without pagination, silently dropping emails past 1,000 users. | Restrict target email visibility to `super_admin` consistently, and paginate `listUsers` or look up specific IDs. |
| **SEC-06** | **Medium** | `app/api/auto-post/draft/route.ts`, `app/api/admin/users/[id]/*.ts`, `app/api/postcard/*` | **Raw DB Error Leakage:** Several routes return raw Supabase/Postgres `error.message` / `details` / `hint` to callers. | Log detailed errors server-side (redacted) and return sanitized user-facing error messages. |
| **SEC-07** | **Medium** | `lib/supabase/proxy.ts`, `app/video/page.tsx` (`8cab5c2`) | **Inconsistent Route Protection:** `/visual-explainer` and `/video` are omitted from `isProtected()` in `proxy.ts`; `8cab5c2` `/video/page.tsx` renders client shell without server-side redirect; expired users are blocked (`402`) from `/api/linkedin/status`, `/api/linkedin/disconnect`, and `/api/auth/linkedin/callback`. | Add Studio/Video routes to `isProtected()` (or enforce server-component `getBillingAccess()`), and exempt `/api/linkedin/status` & `/api/linkedin/disconnect` (auth-only, no billing gate). |
| **SEC-08** | **Low-Medium** | `app/api/linkedin/publish/route.ts`, `app/api/linkedin/callback/route.ts` | Legacy `!isV2` path does not run `safeSourceUrl()` on `sourceUrl`; `catch` cleanup omits `.eq("user_id", user.id)`; `errorRedirect()` leaves `postcraft_linkedin_state` cookie behind. | Apply `safeSourceUrl()` uniformly, scope all updates with `.eq("user_id", user.id)`, and clear OAuth state cookie on error. |

---

## 2. Media Processing & File Upload Safety Controls (Required for Stage 2–5)

1. **Magic-byte & MIME validation:** Validate file signatures server-side (already done for PNG in `validatePostCardPng`, `%PDF-` in `publishDocument`, and `ftyp` in `8cab5c2` `render/route.ts`); extend to JPEG, WebM, MOV, WAV, MP3, DOCX, TXT.
2. **Resource & FFmpeg sandboxing:** Never interpolate user strings into shell commands (use `execFile` argument arrays only, as `8cab5c2` `render/route.ts` does). Run FFmpeg in an isolated worker with explicit CPU/memory limits, max duration (`120s`), max file size (`200 MB` LinkedIn limit / `500 MB` bucket cap), `ffprobe` pre-check, and guaranteed `finally` temp-dir cleanup.
3. **SSRF & URL Hygiene:** All outbound URL fetches must pass through `publicFetch` (`lib/research/public-fetch.ts`).
4. **Prompt Injection & Factuality Guardrails:** Keep untrusted user/article content delimited (`<POST>`, `<SOURCE>`) and run deterministic claim/anchor/quote verification (`preservesPublicationAnchors`, `isVerbatimEvidence`, no fabricated stats/quotes).
5. **Auditability & Data Ownership:** Maintain `admin_audit_logs` for privileged actions, keep user-private storage paths (`${userId}/...`), and support account closure/deletion cleanup for private buckets.
