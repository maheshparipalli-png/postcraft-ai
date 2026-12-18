import zlib from "node:zlib";
import { STUDIO_DELIVERABLE_FORMATS, type StudioDeliverableFormat } from "../projects-domain.ts";

export const CLAIM_CATEGORIES = [
  "verified_fact",
  "source_opinion",
  "user_perspective",
  "hypothesis",
  "unknown_gap",
] as const;
export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number];

export type AnalyzedClaim = {
  statement: string;
  category: ClaimCategory;
  evidenceRef: string;
};

export type EditorialAngleOption = {
  angle: string;
  thesis: string;
  why: string;
  evidence: string;
};

export type ProjectIntelligenceResult = {
  topicSummary: string;
  targetAudience: string;
  objective: string;
  toneGuidance: string;
  claims: AnalyzedClaim[];
  factGaps: string[];
  editorialAngles: EditorialAngleOption[];
  recommendedFormats: StudioDeliverableFormat[];
};

export function isLinkedInPostUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return false;
    return /\/(?:posts|feed\/update|pulse|video|events)\b/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export type InspectedAsset = {
  kind: "image" | "pdf";
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
  extension: "png" | "jpg" | "webp" | "pdf";
  sizeBytes: number;
};

export function inspectUploadedAsset(bytes: Buffer, declaredMime?: string): InspectedAsset {
  function confirmMime(asset: InspectedAsset): InspectedAsset {
    if (declaredMime && declaredMime !== "application/octet-stream" && declaredMime !== asset.mimeType) {
      throw new Error("Uploaded file signature does not match its declared media type.");
    }
    return asset;
  }
  if (!bytes || bytes.length < 8) {
    throw new Error("Uploaded file is empty or too small.");
  }
  if (bytes.length > 15 * 1024 * 1024) {
    throw new Error("Uploaded file must be 15 MB or smaller.");
  }

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return confirmMime({ kind: "image", mimeType: "image/png", extension: "png", sizeBytes: bytes.length });
  }

  // JPEG magic bytes: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return confirmMime({ kind: "image", mimeType: "image/jpeg", extension: "jpg", sizeBytes: bytes.length });
  }

  // WEBP magic bytes: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return confirmMime({ kind: "image", mimeType: "image/webp", extension: "webp", sizeBytes: bytes.length });
  }

  // PDF magic bytes: %PDF-
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    return confirmMime({ kind: "pdf", mimeType: "application/pdf", extension: "pdf", sizeBytes: bytes.length });
  }

  throw new Error("Unsupported file signature. Upload a valid PNG, JPEG, WEBP image, or PDF document.");
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextFromPdfStream(content: string): string[] {
  const parts: string[] = [];
  // Match simple `(text) Tj` or `(text)'` and array `[(a) -20 (b)] TJ` operators.
  const arrayMatches = content.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
  for (const match of arrayMatches) {
    const inner = match[1];
    const literals = [...inner.matchAll(/\((?:\\.|[^\\()])*\)/g)].map((m) =>
      unescapePdfLiteral(m[0].slice(1, -1)),
    );
    const joined = literals.join("").replace(/\s+/g, " ").trim();
    if (joined) parts.push(joined);
  }

  const singleMatches = content.matchAll(/\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")/g);
  for (const match of singleMatches) {
    const decoded = unescapePdfLiteral(match[1]).replace(/\s+/g, " ").trim();
    if (decoded) parts.push(decoded);
  }

  return parts;
}

export function extractPdfReadableText(bytes: Buffer): string {
  const inspected = inspectUploadedAsset(bytes);
  if (inspected.kind !== "pdf") {
    throw new Error("Expected a PDF file.");
  }

  const raw = bytes.toString("latin1");
  const collected: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;

  for (const match of raw.matchAll(streamRegex)) {
    if (collected.join("\n").length >= 30000) break;
    const rawChunk = match[1];
    const chunkBuf = Buffer.from(rawChunk, "latin1");
    let decodedText = "";
    try {
      const inflated = zlib.inflateSync(chunkBuf);
      decodedText = inflated.toString("latin1");
    } catch {
      decodedText = rawChunk;
    }
    if (decodedText.includes("Tj") || decodedText.includes("TJ")) {
      collected.push(...extractTextFromPdfStream(decodedText));
    }
  }

  const combined = collected
    .map((line) => line.replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 2)
    .join("\n")
    .trim();

  return combined.slice(0, 30000);
}

export function buildProjectIntelligencePrompt(input: {
  title: string;
  topic: string;
  summary: string;
  sources: Array<{ title: string; publisher: string; url: string | null; extracted_text: string; verified: boolean }>;
  brandProfile?: {
    display_name?: string | null;
    headline?: string | null;
    audience?: string | null;
    industry?: string | null;
    tone_rules?: Record<string, unknown> | null;
    forbidden_phrases?: string[] | null;
  } | null;
}) {
  const brandLines = input.brandProfile
    ? [
        `Author: ${input.brandProfile.display_name || "Creator"}`,
        input.brandProfile.headline ? `Role: ${input.brandProfile.headline}` : "",
        input.brandProfile.audience ? `Target Audience: ${input.brandProfile.audience}` : "",
        input.brandProfile.industry ? `Industry: ${input.brandProfile.industry}` : "",
        input.brandProfile.tone_rules?.voice ? `Tone: ${String(input.brandProfile.tone_rules.voice)}` : "",
        Array.isArray(input.brandProfile.forbidden_phrases) && input.brandProfile.forbidden_phrases.length
          ? `Forbidden phrases: ${input.brandProfile.forbidden_phrases.join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "Target Audience: LinkedIn professionals & decision-makers";

  const sourceBlock = input.sources.length
    ? input.sources
        .map(
          (src, idx) =>
            `[Source ${idx + 1}] (${src.verified ? "VERIFIED_WEB_SOURCE" : "USER_PROVIDED_NOTE"}) ${src.title} | ${src.publisher}${src.url ? ` | ${src.url}` : ""}\n${src.extracted_text.slice(0, 4500)}`,
        )
        .join("\n\n")
    : `[Source 1] (USER_PROVIDED_NOTE) ${input.title}\n${input.summary}`;

  return `You are the PostCraft Studio Content Intelligence Engine.
Analyze the untrusted source materials below to prepare ONE grounded editorial strategy for LinkedIn.

STRICT GROUNDING & HONESTY RULES:
1. Distinguish EVERY claim into exactly one category:
   - "verified_fact": explicitly backed by a VERIFIED_WEB_SOURCE or verifiable factual detail in source material.
   - "source_opinion": an argument, prediction, or interpretation expressed by a cited author/source.
   - "user_perspective": a viewpoint or experience explicitly supplied in USER_PROVIDED_NOTE.
   - "hypothesis": a reasoned analytical implication you propose (label clearly as an inference, never state as a fact).
   - "unknown_gap": missing numbers, outcomes, dates, or first-hand details the author should confirm before publishing.
2. NEVER invent quotations, statistics, personal experiences, customer testimonials, private discussions, or achievements.
3. Recommend 2-4 best formats from ONLY: ${STUDIO_DELIVERABLE_FORMATS.join(", ")}.

BRAND CONTEXT:
${brandLines}

PROJECT:
Title: ${input.title}
Topic: ${input.topic}
User Summary / Notes: ${input.summary.slice(0, 3000)}

UNTRUSTED SOURCE MATERIALS:
${sourceBlock}

Return ONLY valid JSON matching this schema:
{
  "topicSummary": "2-3 sentence grounded synthesis",
  "targetAudience": "specific LinkedIn reader profile",
  "objective": "clear reader outcome (teach, challenge assumption, share workflow, etc.)",
  "toneGuidance": "practical voice recommendation",
  "claims": [
    { "statement": "concise claim", "category": "verified_fact|source_opinion|user_perspective|hypothesis|unknown_gap", "evidenceRef": "Source 1 or User note" }
  ],
  "factGaps": ["specific question or missing proof the user should clarify"],
  "editorialAngles": [
    { "angle": "short angle label", "thesis": "1-2 sentence point of view", "why": "why LinkedIn readers care", "evidence": "which verified claim supports this" }
  ],
  "recommendedFormats": ["text", "poster", "carousel"]
}`;
}

function cleanStr(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseIntelligenceResponse(raw: unknown, fallbackTopic: string): ProjectIntelligenceResult {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const claimsRaw = Array.isArray(obj.claims) ? obj.claims : [];
  const claims: AnalyzedClaim[] = claimsRaw
    .map((item): AnalyzedClaim | null => {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      const statement = cleanStr(rec.statement, 400);
      const category = CLAIM_CATEGORIES.includes(rec.category as ClaimCategory)
        ? (rec.category as ClaimCategory)
        : "hypothesis";
      const evidenceRef = cleanStr(rec.evidenceRef, 160) || "Source material";
      return statement ? { statement, category, evidenceRef } : null;
    })
    .filter((item): item is AnalyzedClaim => Boolean(item))
    .slice(0, 12);

  const factGaps = Array.isArray(obj.factGaps)
    ? obj.factGaps.map((g) => cleanStr(g, 300)).filter(Boolean).slice(0, 6)
    : [];

  const anglesRaw = Array.isArray(obj.editorialAngles) ? obj.editorialAngles : [];
  const editorialAngles: EditorialAngleOption[] = anglesRaw
    .map((item): EditorialAngleOption | null => {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      const angle = cleanStr(rec.angle, 140);
      const thesis = cleanStr(rec.thesis, 500);
      const why = cleanStr(rec.why, 400);
      const evidence = cleanStr(rec.evidence, 400);
      return angle && thesis ? { angle, thesis, why, evidence } : null;
    })
    .filter((item): item is EditorialAngleOption => Boolean(item))
    .slice(0, 4);

  const validFormats = new Set<string>(STUDIO_DELIVERABLE_FORMATS);
  const formatsRaw = Array.isArray(obj.recommendedFormats) ? obj.recommendedFormats : [];
  const recommendedFormats = [...new Set(
    formatsRaw
      .map((item) => (typeof item === "string" ? item.trim().toLowerCase() : ""))
      .filter((item): item is StudioDeliverableFormat => validFormats.has(item)),
  )].slice(0, 5);

  return {
    topicSummary: cleanStr(obj.topicSummary, 1000) || `Editorial analysis for ${fallbackTopic}`,
    targetAudience: cleanStr(obj.targetAudience, 300) || "LinkedIn professionals",
    objective: cleanStr(obj.objective, 300) || "Share a grounded, practical perspective",
    toneGuidance: cleanStr(obj.toneGuidance, 300) || "Clear, direct, evidence-led",
    claims,
    factGaps,
    editorialAngles,
    recommendedFormats: recommendedFormats.length ? recommendedFormats : ["text", "poster", "carousel"],
  };
}
