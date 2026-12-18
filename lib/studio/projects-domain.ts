export const STUDIO_SOURCE_KINDS = [
  "idea_radar",
  "url",
  "youtube",
  "document",
  "text",
  "inspiration",
] as const;
export type StudioSourceKind = (typeof STUDIO_SOURCE_KINDS)[number];

export const STUDIO_PROJECT_STATUSES = [
  "intake",
  "analysing",
  "approved",
  "producing",
  "ready",
  "published",
  "archived",
] as const;
export type StudioProjectStatus = (typeof STUDIO_PROJECT_STATUSES)[number];

export const STUDIO_DELIVERABLE_FORMATS = [
  "text",
  "poster",
  "infographic",
  "carousel",
  "video",
  "article",
  "newsletter",
  "presentation",
  "guide",
  "poll",
  "discussion",
] as const;
export type StudioDeliverableFormat = (typeof STUDIO_DELIVERABLE_FORMATS)[number];

export type DeliverableFormatMeta = {
  format: StudioDeliverableFormat;
  label: string;
  shortDescription: string;
  launchHref: string;
  availableNow: boolean;
  stageTag: string;
};

export const DELIVERABLE_FORMAT_METADATA: DeliverableFormatMeta[] = [
  { format: "text", label: "LinkedIn Post", shortDescription: "Short-form editorial post grounded in verified facts.", launchHref: "/create", availableNow: true, stageTag: "Active" },
  { format: "poster", label: "PostCard Poster", shortDescription: "Branded single-frame quote, stat, or insight visual.", launchHref: "/postcard-v2", availableNow: true, stageTag: "Active" },
  { format: "carousel", label: "PDF Carousel", shortDescription: "Multi-slide deck exported as LinkedIn PDF.", launchHref: "/carousels", availableNow: true, stageTag: "Active" },
  { format: "video", label: "Story Video", shortDescription: "Scene-based script, narration & MP4 workflow.", launchHref: "/video", availableNow: true, stageTag: "Active" },
  { format: "infographic", label: "Infographic", shortDescription: "Timelines, comparisons, and structured process visuals.", launchHref: "/postcard-v2", availableNow: false, stageTag: "Stage 4" },
  { format: "article", label: "LinkedIn Article", shortDescription: "Long-form deep dive from your project evidence.", launchHref: "/studio", availableNow: false, stageTag: "Stage 4" },
  { format: "newsletter", label: "Newsletter Issue", shortDescription: "Recurring edition synthesized from verified angles.", launchHref: "/studio", availableNow: false, stageTag: "Stage 4" },
  { format: "presentation", label: "Presentation Deck", shortDescription: "Executive slide narrative built from approved strategy.", launchHref: "/carousels", availableNow: false, stageTag: "Stage 4" },
  { format: "guide", label: "Playbook / Guide", shortDescription: "Actionable checklist or practical how-to PDF.", launchHref: "/studio", availableNow: false, stageTag: "Stage 4" },
  { format: "poll", label: "Poll", shortDescription: "Focused audience question backed by editorial context.", launchHref: "/create", availableNow: false, stageTag: "Stage 4" },
  { format: "discussion", label: "Discussion Starter", shortDescription: "Conversation prompt paired with comment angles.", launchHref: "/comment", availableNow: false, stageTag: "Stage 4" },
];

export type NormalizedProjectInput = {
  title: string;
  topic: string;
  sourceKind: StudioSourceKind;
  summary: string;
  sourceUrl: string | null;
  sourceIdeaId: string | null;
};

export function normalizeSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Source URL must be a valid http:// or https:// URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Source URL must start with http:// or https://.");
  }
  return parsed.toString().slice(0, 2048);
}

export function normalizeProjectInput(body: unknown): NormalizedProjectInput {
  if (!body || typeof body !== "object") {
    throw new Error("Project payload must be an object.");
  }
  const raw = body as Record<string, unknown>;
  const rawTitle = typeof raw.title === "string" ? raw.title.trim() : "";
  const rawTopic = typeof raw.topic === "string" ? raw.topic.trim() : "";
  const rawSummary = typeof raw.summary === "string" ? raw.summary.trim() : "";
  const sourceUrl = normalizeSafeHttpUrl(raw.sourceUrl);
  const rawSourceKind = typeof raw.sourceKind === "string" ? raw.sourceKind.trim() : "";
  const inferredKind: StudioSourceKind =
    STUDIO_SOURCE_KINDS.includes(rawSourceKind as StudioSourceKind)
      ? (rawSourceKind as StudioSourceKind)
      : sourceUrl && /(youtube\.com|youtu\.be)/i.test(sourceUrl)
        ? "youtube"
        : sourceUrl
          ? "url"
          : "text";

  const derivedTitle =
    rawTitle ||
    rawTopic ||
    (rawSummary ? rawSummary.split(/\r?\n/)[0].slice(0, 90).trim() : "") ||
    (sourceUrl ? `Source: ${new URL(sourceUrl).hostname}` : "");

  if (!derivedTitle) {
    throw new Error("Enter a project title, idea summary, or source URL.");
  }

  const rawIdeaId = typeof raw.sourceIdeaId === "string" && raw.sourceIdeaId.trim() ? raw.sourceIdeaId.trim() : null;

  return {
    title: derivedTitle.slice(0, 240),
    topic: (rawTopic || derivedTitle).slice(0, 500),
    sourceKind: inferredKind,
    summary: rawSummary.slice(0, 8000),
    sourceUrl,
    sourceIdeaId: rawIdeaId,
  };
}

export type BrandProfileInput = {
  displayName: string;
  headline: string;
  handle: string;
  audience: string;
  industry: string;
  toneRules: {
    voice?: string;
    perspectiveStyle?: string;
    formattingPreference?: string;
  };
  voiceSamples: string[];
  forbiddenPhrases: string[];
};

export function normalizeBrandProfileInput(body: unknown): BrandProfileInput {
  if (!body || typeof body !== "object") {
    throw new Error("Brand profile payload must be an object.");
  }
  const raw = body as Record<string, unknown>;
  const displayName = typeof raw.displayName === "string" ? raw.displayName.trim().slice(0, 120) : "";
  if (!displayName) {
    throw new Error("Display name is required for your Brand & Voice profile.");
  }

  const toneRaw = raw.toneRules && typeof raw.toneRules === "object" ? (raw.toneRules as Record<string, unknown>) : {};
  const voiceSamples = Array.isArray(raw.voiceSamples)
    ? raw.voiceSamples
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .slice(0, 5)
        .map((item) => item.slice(0, 1500))
    : [];

  const forbiddenPhrases = Array.isArray(raw.forbiddenPhrases)
    ? raw.forbiddenPhrases
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .slice(0, 25)
        .map((item) => item.slice(0, 80))
    : [];

  return {
    displayName,
    headline: typeof raw.headline === "string" ? raw.headline.trim().slice(0, 240) : "",
    handle: typeof raw.handle === "string" ? raw.handle.trim().slice(0, 120) : "",
    audience: typeof raw.audience === "string" ? raw.audience.trim().slice(0, 500) : "",
    industry: typeof raw.industry === "string" ? raw.industry.trim().slice(0, 160) : "",
    toneRules: {
      voice: typeof toneRaw.voice === "string" ? toneRaw.voice.trim().slice(0, 240) : "",
      perspectiveStyle: typeof toneRaw.perspectiveStyle === "string" ? toneRaw.perspectiveStyle.trim().slice(0, 240) : "",
      formattingPreference: typeof toneRaw.formattingPreference === "string" ? toneRaw.formattingPreference.trim().slice(0, 240) : "",
    },
    voiceSamples,
    forbiddenPhrases,
  };
}

export function seedBrandProfileFromPostCard(legacy: { name?: string | null; handle?: string | null } | null): BrandProfileInput {
  return {
    displayName: legacy?.name?.trim() || "",
    headline: "",
    handle: legacy?.handle?.trim() || "",
    audience: "",
    industry: "",
    toneRules: { voice: "", perspectiveStyle: "", formattingPreference: "" },
    voiceSamples: [],
    forbiddenPhrases: [],
  };
}
