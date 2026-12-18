# AI Provider & Video Infrastructure Plan

**Audit Date:** 18 December 2026  
**Local FreeLLMAPI Repo:** `C:\Users\mahes\Documents\freellmapi` (`main` @ `64b352d`)  
**Production FreeLLMAPI URL:** `https://freellmapi.ninety6ai.online` (live `/api/ping` `200 OK`)

---

## 1. FreeLLMAPI Audit & Existing Capabilities

### 1.1 Confirmed Architecture (`freellmapi`)
- Single-container Node + Express + React + SQLite (`better-sqlite3`) router (`Dockerfile`, `docker-compose.yml`), reverse-proxied behind Caddy (`via: 1.1 Caddy`) and Cloudflare (`Server: cloudflare`) on an Oracle Cloud Infrastructure VM.
- **Registered Provider Adapters (`server/src/providers/index.ts` & `server/src/services/media.ts`):**
  - **Chat / Text:** Google Gemini, Groq, Cerebras, NVIDIA NIM, Mistral, OpenRouter, GitHub Models, Cohere, Cloudflare Workers AI, Zhipu, plus 15+ additional gateways (`sail`, `aclide`, `speka`, `moondream`, `electronhub`, `experiential`, `router9`, `septor`, `clod`, `blaze`, `lucidity`, `airforce`, `dreamprompting`, `waterfall`, `logfare`, `bai`, `anyapi`, `radeon`).
  - **Image (`/v1/images/generations`):** `cloudflare` (Workers AI JSON & multipart FLUX.2), `nvidia`, `pollinations`, `siliconflow`, `custom`.
  - **Audio TTS (`/v1/audio/speech`):** `google` (Gemini TTS -> WAV), `cloudflare` (MeloTTS), `siliconflow`, `pollinations`, `speechify`, `custom` (OpenAI-compatible TTS endpoint such as self-hosted Kokoro/Piper!).
  - **Audio STT (`/v1/audio/transcriptions`):** `groq`, `cloudflare`, `custom` (faster-whisper / whisper.cpp).
  - **Video (`/v1/videos/generations`):** `pollinations`, `huggingface` (fal-ai router).
- **Catalog Snapshot (`postcraft-ai/freellmapi-models.json`):** 256 catalog entries, **58 `available: true`** at snapshot time (including `auto`, `fusion`, `claude-opus/sonnet/haiku-4-5` slots, `gemini-3.7-flash`, `gemini-3.6-flash`, `gemini-3.5-flash`, `gemma-4-31b-it`, `qwen3.8-27b`, `qwen-3.8-27b`, `llama-3.3-70b-fp8-fast`, `llama-4-scout`, `mistral-small-3.1-24b`, `llama-3.2-11b-vision`, `moondream-3.1-9b-a2b`).
- **Uncommitted `freellmapi` Changes (`64b352d` + 5 dirty files):** Fixes HTTP `413` diagnostics to distinguish `request_too_large` (TPM limit) from `context_length_exceeded`. Should be reviewed/tested before deploying to the OCI VM.

### 1.2 Confirmed Bugs in PostCraft's FreeLLMAPI Integration
1. **Model ID mismatch on quality retry (`lib/ai/response-quality.mjs:13`):** `qualityRetryModel` falls back from `auto` to `"qwen/qwen3.8-27b"`, whereas `freellmapi-models.json` lists `"qwen3.8-27b"` and `"qwen-3.8-27b"` (no `qwen/` prefix). Verify against FreeLLMAPI's router/normalization and align to verified IDs.
2. **Non-JSON `minPostWords` rejection (`lib/ai/editorial.ts:1480,1572` vs `lib/ai/response-quality.mjs:6-9`):** Passing `minPostWords: 100` without `format: "json"` causes `createOpenAICompatibleProvider` to reject valid plain-text posts because `responseQualityIssue()` checks `parseStructuredJsonObject(text)?.post`. Fix by checking plain word count when `options.format !== "json"`.
3. **Timeout vs Vercel Serverless Ceiling:** `openai-compatible.ts` uses `TOTAL_BUDGET_MS = 240_000` (`maxDuration = 300`). Long multi-pass editorial calls risk hitting gateway/browser timeouts; streaming progress events or background jobs should be used for multi-format Studio generation.

---

## 2. Target AI Orchestration Layer (`lib/ai/`)

Keep FreeLLMAPI as the primary gateway (provider-independent OpenAI-compatible interface), supplemented by optional direct keys (`ollama`, `anthropic`, `openai`, `google`, `custom`) configured in Admin:
- **Capability-based routing:** Separate logical slots for `reasoning_json`, `editorial_writing`, `vision_ocr`, `image_generation`, `tts_narration`, and `stt_transcription`.
- **Health checks & usage tracking:** Periodically probe `/api/health` / `/v1/models` with admin key; log every PostCraft AI call into `ai_usage_records` (tokens, latency, provider, model, failure kind) to feed **ADMIN -> Usage** and detect exhausted providers early.
- **Factuality enforcement:** All Studio intelligence calls preserve `ResearchSource` claim tags (`verified_fact` vs `opinion` vs `unknown_gap`) and run `post-output.mjs` / `editorial-perspective-validation.mjs` / `preservesPublicationAnchors()` gates before surfacing drafts.

---

## 3. Video Rendering & Self-Hosted TTS Infrastructure

### 3.1 Current Production Implementation (`8cab5c2`) & Limitations
- `8cab5c2` runs `ffmpeg-static` (`5.3.0`) and calls public Hugging Face ZeroGPU Gradio Spaces (`remsky-kokoro-tts-zero.hf.space` and `lightricks-ltx-video-distilled.hf.space`) **synchronously inside Next.js API routes** (`app/api/video/render/route.ts`, `app/api/video/generate-scene/route.ts`, `maxDuration = 300`).
- **Operational risks of current `8cab5c2` approach:**
  1. Public ZeroGPU Spaces have shared anonymous daily quotas, cold-start queues, no SLA, and send user scripts/prompts to third-party community Spaces.
  2. Vercel serverless functions have tight `/tmp` disk, memory, and 300s max execution limits—unsuitable for 60–120s 1080p FFmpeg renders with subtitles, transitions, and music mixing.
  3. Local `C:\ffmpeg\bin\ffmpeg.exe` is for local development/testing only.

### 3.2 Target Production Worker Architecture (Approval-Gated)
1. **Before selecting infrastructure (Phase 0/5 gate):** Inspect the existing OCI Always Free VM (RAM, vCPU, free disk, network egress) and verify whether it can co-host a lightweight **Render Worker** alongside FreeLLMAPI, or whether a dedicated free/low-cost worker container is needed. (ARM Ampere A1 Always Free offers up to 4 OCPUs / 24 GB RAM if provisioned, whereas AMD Micro E2.1.Micro offers only 1 GB RAM—too small for Kokoro + 1080p FFmpeg simultaneously.)
2. **TTS Evaluation (Kokoro vs Piper):**
   - **Piper (ONNX, MIT licence):** Extremely low CPU/RAM footprint (~100–300 MB RAM, fast CPU synthesis even on 1–2 vCPU), multiple English/global voices, ideal if VM RAM is constrained.
   - **Kokoro-82M (Apache 2.0 licence):** Higher natural prosody (~1–2 GB RAM in ONNX/PyTorch), suitable if VM has >= 4 GB RAM or dedicated worker.
   - **Integration advantage:** FreeLLMAPI *already* supports `platform: 'custom'` on `/v1/audio/speech` (`media.ts:617`)! Hosting Piper or Kokoro behind an internal OpenAI-compatible TTS endpoint lets FreeLLMAPI route TTS with fallback to Gemini TTS / Cloudflare MeloTTS.
3. **FFmpeg Render Worker:**
   - Isolated Node/Python worker container polling `render_jobs` (lease-based RPC), downloading authorized assets from private `postcraft-videos`, running pinned `ffmpeg` with `ulimit`/timeout guards, validating MP4 output with `ffprobe` (H.264 `yuv420p`, AAC audio, exact resolution `1080x1920` / `1080x1080` / `1920x1080`), uploading final MP4 to `postcraft-videos`, and cleaning `/tmp`.
   - Prioritizes still images, Ken Burns motion, typography/motion cards, user footage, subtitles (`mov_text` + burned-in captions option), and licensed/royalty-free music—never making paid generative video APIs a requirement.
