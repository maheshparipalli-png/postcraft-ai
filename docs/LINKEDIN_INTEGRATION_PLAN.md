# LinkedIn Integration Plan

**Audit Date:** 18 December 2026  
**Compliance Mandate:** Official LinkedIn APIs & user-approved actions only. Zero unauthorized scraping, zero auto-publishing, zero auto-commenting.

---

## 1. Current Verified State

### 1.1 OAuth & Session (`lib/linkedin.ts`, `app/api/linkedin/{connect,callback,status,disconnect}`)
- Requests OpenID Connect + publishing scopes: `openid profile w_member_social`.
- Exchanges auth code at `https://www.linkedin.com/oauth/v2/accessToken`, resolves `urn:li:person:${profile.sub}` via `/v2/userinfo`.
- Stores AES-256-GCM encrypted cookie `postcraft_linkedin` (`httpOnly`, `sameSite: "lax"`, `secure` in prod, maxAge from `expires_in`, typically 60 days).
- Duplicate callback route `app/api/auth/linkedin/callback/route.ts` re-exports `app/api/linkedin/callback/route.ts`.

### 1.2 Publishing Capabilities
- **Local `0fbd586` (`app/api/linkedin/publish/route.ts`):**
  - **Text posts:** `POST https://api.linkedin.com/rest/posts` (`Linkedin-Version: 202601`).
  - **Single Image:** `POST /rest/images?action=initializeUpload` -> `PUT` PNG/JPEG (<= 10 MB; V2 validated <= 5 MB via `sharp`) -> `rest/posts`.
  - **PDF Carousel Documents (V2):** `POST /rest/documents?action=initializeUpload` -> `PUT` PDF (<= 20 MB, 3–20 pages via `pdf-lib`) -> poll `/rest/documents/{urn}` until `AVAILABLE` -> `rest/posts`.
  - **Idempotency & Uncertainty Guard:** Inserts `'publishing'` reservation in `postcraft_publications` backed by partial unique indexes (`content_hash` and normalized `source_url`), transitions 408/5xx/network errors to `'uncertain'` so duplicates are never retried blindly.
- **Production `8cab5c2` (`app/api/video/linkedin-upload/route.ts` & `linkedin-publish/route.ts`):**
  - Adds two-step Video upload (`POST /rest/videos?action=initializeUpload`, chunked `PUT` up to 64 parts / 200 MB, `finalizeUpload`, `video_publications` table) + explicit `confirm: true` publish checking `/rest/videos/{urn}` `AVAILABLE` status before `POST /rest/posts`.
  - **Gap:** Not merged into `0fbd586`, and `video_publications` is separate from `postcraft_publications` (should be unified or linked cleanly).
- **`6c58deb` (`75a4a9e`):** Automatically marks `idea_radar_user_actions` (`action = "used"`) when `ideaId` is published via `/api/linkedin/publish` (missing in `0fbd586`).

---

## 2. Target LinkedIn Integration Enhancements

### 2.1 Unify Publishing Pipeline (`PUBLISH` Section)
1. **Merge & unify video publishing:** Bring `8cab5c2`'s chunked `/rest/videos` upload + processing check into unified publishing service (`lib/linkedin/publish.ts`) while enforcing `postcraft_publications` / `publishing_records` idempotency, Idea Radar `"used"` auto-marking, and deliverable status updates.
2. **Support LinkedIn Polls & Articles/Newsletters safely:**
   - Verify current LinkedIn Posts API schema & app product permissions before enabling native `Poll` payloads (otherwise allow copy-ready Poll export).
   - Articles & Newsletters do not have a general self-serve publishing API on standard `w_member_social` apps—provide structured rich-text/Markdown copy + export for LinkedIn Articles/Newsletters rather than claiming unsupported API publishing.
3. **Content Calendar & Draft Management (`/publish`, `/publish/calendar`, `/publish/history`):**
   - Visual calendar of planned/approved deliverables (`scheduled_for` is a user planning target; when due, prompt/remind user to review and click Publish—**never** auto-publish unattended unless an explicit future rule changes).
   - Unified publishing history combining text, image, carousel PDF, and video posts with `published` / `uncertain` / `failed` state badges and direct LinkedIn URN links.

### 2.2 Session & Security Hardening
- Require dedicated `LINKEDIN_COOKIE_SECRET` in production (remove fallback to `SUPABASE_SERVICE_ROLE_KEY` in `lib/linkedin.ts:8`).
- Allow expired/trial-ended users to check `/api/linkedin/status` and `/api/linkedin/disconnect` (plus clear `postcraft_linkedin_state` on `errorRedirect()`).
- Ensure `POST /api/linkedin/publish` validates `safeSourceUrl()` on all paths and scopes failure recovery updates with `.eq("user_id", user.id)`.

### 2.3 Analytics & Engagement Boundaries
- **Analytics (`ANALYSE`):** Verify which LinkedIn API products/scopes are approved on the LinkedIn Developer App (e.g. Community Management API / Member Post Analytics vs standard `w_member_social`). Where LinkedIn API metrics are unavailable on the app tier, provide structured **manual metrics import / CSV paste** (`analytics_snapshots`)—never fabricate engagement counts.
- **Engagement (`ENGAGE`):** CommentCraft generates comment/reply drafts and discussion summaries from user-supplied post text, URLs, or screenshots; user copies and posts manually on LinkedIn unless official, authorized LinkedIn comment APIs are explicitly approved and confirmed per action.
