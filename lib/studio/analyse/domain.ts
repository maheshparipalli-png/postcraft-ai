export const ANALYTICS_FORMATS = [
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

export type AnalyticsFormat = (typeof ANALYTICS_FORMATS)[number];

export const ANALYTICS_SOURCES = [
  "user_import",
  "linkedin_export",
  "linkedin_api",
] as const;

export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[number];

export const HOOK_STYLES = [
  "contrarian_claim",
  "concrete_data",
  "personal_lesson",
  "how_to_framework",
  "open_question",
  "news_reaction",
] as const;

export type AnalyticsSnapshotInput = {
  publicationId: string | null;
  deliverableId: string | null;
  projectId: string | null;
  title: string;
  format: AnalyticsFormat;
  topic: string;
  hookStyle: string;
  source: AnalyticsSource;
  impressions: number;
  reactions: number;
  comments: number;
  reposts: number;
  clicks: number;
  audienceNotes: string;
  capturedAt: string;
};

export type AnalyticsSnapshotRow = {
  id: string;
  publication_id: string | null;
  deliverable_id: string | null;
  project_id: string | null;
  title: string;
  format: AnalyticsFormat;
  topic: string;
  hook_style: string;
  source: AnalyticsSource;
  impressions: number;
  reactions: number;
  comments: number;
  reposts: number;
  clicks: number;
  audience_notes: string;
  captured_at: string;
  created_at?: string;
};

export type DimensionAggregate = {
  key: string;
  snapshotCount: number;
  impressions: number;
  reactions: number;
  comments: number;
  reposts: number;
  clicks: number;
  totalEngagements: number;
  engagementRatePct: number | null;
};

export type AnalyticsSummary = {
  totals: {
    snapshotCount: number;
    impressions: number;
    reactions: number;
    comments: number;
    reposts: number;
    clicks: number;
    totalEngagements: number;
    engagementRatePct: number | null;
  };
  byFormat: DimensionAggregate[];
  byTopic: DimensionAggregate[];
  byHookStyle: DimensionAggregate[];
  topPosts: Array<AnalyticsSnapshotRow & { engagementRatePct: number | null; totalEngagements: number }>;
  audienceSignals: Array<{ id: string; title: string; format: string; notes: string; capturedAt: string }>;
};

export type AnalyticsRecommendationsOutput = {
  executiveReadout: string;
  doubleDownTopics: string[];
  formatGuidance: string[];
  hookExperiments: string[];
  nextWeekFocus: string;
};

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanOptionalUuid(value: unknown): string | null {
  const s = cleanStr(value, 64);
  if (!s) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    throw new Error("Linked record id must be a valid UUID.");
  }
  return s;
}

function parseNonNegativeInt(value: unknown, label: string): number {
  if (value === undefined || value === null || value === "") return 0;
  const text = typeof value === "string" ? value.trim() : "";
  const num = typeof value === "number" ? value
    : /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text) ? Number(text.replace(/,/g, "")) : NaN;
  if (!Number.isInteger(num) || num < 0 || num > 2147483647) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
  return num;
}

export function computeEngagementRatePct(
  impressions: number,
  reactions: number,
  comments: number,
  reposts: number,
  clicks: number,
): number | null {
  if (!Number.isFinite(impressions) || impressions <= 0) return null;
  const engagements = reactions + comments + reposts + clicks;
  return Number(((engagements / impressions) * 100).toFixed(2));
}

export function normalizeAnalyticsSnapshotInput(
  raw: Record<string, unknown>,
): AnalyticsSnapshotInput {
  const title = cleanStr(raw.title, 240);
  if (!title) {
    throw new Error("Snapshot title is required.");
  }

  const rawFormat = cleanStr(raw.format || "text", 40).toLowerCase();
  const format = ANALYTICS_FORMATS.includes(rawFormat as AnalyticsFormat)
    ? (rawFormat as AnalyticsFormat)
    : (() => {
        throw new Error(`Unsupported format '${rawFormat}'.`);
      })();

  const rawSource = cleanStr(raw.source || "user_import", 40).toLowerCase();
  const source: AnalyticsSource = ANALYTICS_SOURCES.includes(rawSource as AnalyticsSource)
    ? (rawSource as AnalyticsSource)
    : "user_import";

  const capturedRaw = cleanStr(raw.capturedAt ?? raw.captured_at, 64);
  let capturedAt = new Date().toISOString();
  if (capturedRaw) {
    const parsed = new Date(capturedRaw);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error("capturedAt must be a valid ISO or YYYY-MM-DD date.");
    }
    capturedAt = parsed.toISOString();
  }

  return {
    publicationId: cleanOptionalUuid(raw.publicationId ?? raw.publication_id),
    deliverableId: cleanOptionalUuid(raw.deliverableId ?? raw.deliverable_id),
    projectId: cleanOptionalUuid(raw.projectId ?? raw.project_id),
    title,
    format,
    topic: cleanStr(raw.topic, 160),
    hookStyle: cleanStr(raw.hookStyle ?? raw.hook_style, 120),
    source,
    impressions: parseNonNegativeInt(raw.impressions, "impressions"),
    reactions: parseNonNegativeInt(raw.reactions, "reactions"),
    comments: parseNonNegativeInt(raw.comments, "comments"),
    reposts: parseNonNegativeInt(raw.reposts, "reposts"),
    clicks: parseNonNegativeInt(raw.clicks, "clicks"),
    audienceNotes: cleanStr(raw.audienceNotes ?? raw.audience_notes, 2000),
    capturedAt,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (inQuotes) throw new Error("CSV contains an unclosed quoted field.");
  fields.push(current.trim());
  return fields;
}

export function parseLinkedinMetricsCsv(csvText: string): AnalyticsSnapshotInput[] {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("Provide a header row plus at least one metrics data row.");
  }

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, "_"));

  const colIndex = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));
  const titleIdx = colIndex(["title", "post_title", "post", "name"]);
  const formatIdx = colIndex(["format", "post_format", "content_type"]);
  const topicIdx = colIndex(["topic", "category", "theme"]);
  const hookIdx = colIndex(["hook_style", "hook", "hookstyle"]);
  const impressionsIdx = colIndex(["impressions", "views"]);
  const reactionsIdx = colIndex(["reactions", "likes", "engagements_likes"]);
  const commentsIdx = colIndex(["comments"]);
  const repostsIdx = colIndex(["reposts", "shares"]);
  const clicksIdx = colIndex(["clicks", "link_clicks"]);
  const dateIdx = colIndex(["captured_at", "date", "published_date", "created_at"]);
  const notesIdx = colIndex(["audience_notes", "notes", "feedback"]);

  if (titleIdx === -1 || impressionsIdx === -1) {
    throw new Error("CSV header must include 'title' (or 'post_title') and 'impressions' columns.");
  }

  if (lines.length > 51) throw new Error("Import at most 50 metrics rows at a time.");
  const items: AnalyticsSnapshotInput[] = [];
  for (let r = 1; r < lines.length && items.length < 50; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const title = cols[titleIdx] ?? "";
    if (cols.length !== headers.length || !title || !cols[impressionsIdx]) {
      throw new Error(`CSV row ${r + 1} must contain every column, a title and impressions.`);
    }
    const rawFormat = formatIdx >= 0 ? (cols[formatIdx] || "text").toLowerCase() : "text";
    const normalizedFormat = ANALYTICS_FORMATS.includes(rawFormat as AnalyticsFormat)
      ? rawFormat
      : "text";

    items.push(
      normalizeAnalyticsSnapshotInput({
        title,
        format: normalizedFormat,
        topic: topicIdx >= 0 ? cols[topicIdx] : "",
        hookStyle: hookIdx >= 0 ? cols[hookIdx] : "",
        source: "linkedin_export",
        impressions: cols[impressionsIdx],
        reactions: reactionsIdx >= 0 ? cols[reactionsIdx] : 0,
        comments: commentsIdx >= 0 ? cols[commentsIdx] : 0,
        reposts: repostsIdx >= 0 ? cols[repostsIdx] : 0,
        clicks: clicksIdx >= 0 ? cols[clicksIdx] : 0,
        audienceNotes: notesIdx >= 0 ? cols[notesIdx] : "",
        capturedAt: dateIdx >= 0 ? cols[dateIdx] : "",
      }),
    );
  }

  if (items.length === 0) {
    throw new Error("No valid metrics rows were found in the supplied CSV.");
  }

  return items;
}

function buildDimensionBuckets(
  rows: AnalyticsSnapshotRow[],
  keyFn: (row: AnalyticsSnapshotRow) => string,
): DimensionAggregate[] {
  const map = new Map<
    string,
    {
      snapshotCount: number;
      impressions: number;
      reactions: number;
      comments: number;
      reposts: number;
      clicks: number;
    }
  >();

  for (const row of rows) {
    const key = keyFn(row).trim();
    if (!key) continue;
    const bucket = map.get(key) ?? {
      snapshotCount: 0,
      impressions: 0,
      reactions: 0,
      comments: 0,
      reposts: 0,
      clicks: 0,
    };
    bucket.snapshotCount += 1;
    bucket.impressions += row.impressions;
    bucket.reactions += row.reactions;
    bucket.comments += row.comments;
    bucket.reposts += row.reposts;
    bucket.clicks += row.clicks;
    map.set(key, bucket);
  }

  return Array.from(map.entries())
    .map(([key, b]) => {
      const totalEngagements = b.reactions + b.comments + b.reposts + b.clicks;
      return {
        key,
        ...b,
        totalEngagements,
        engagementRatePct: computeEngagementRatePct(
          b.impressions,
          b.reactions,
          b.comments,
          b.reposts,
          b.clicks,
        ),
      };
    })
    .sort((a, b) => b.impressions - a.impressions || b.totalEngagements - a.totalEngagements);
}

export function aggregateAnalyticsSnapshots(rows: AnalyticsSnapshotRow[]): AnalyticsSummary {
  let impressions = 0;
  let reactions = 0;
  let comments = 0;
  let reposts = 0;
  let clicks = 0;

  for (const row of rows) {
    impressions += row.impressions;
    reactions += row.reactions;
    comments += row.comments;
    reposts += row.reposts;
    clicks += row.clicks;
  }

  const totalEngagements = reactions + comments + reposts + clicks;
  const enriched = rows.map((row) => {
    const rowEng = row.reactions + row.comments + row.reposts + row.clicks;
    return {
      ...row,
      totalEngagements: rowEng,
      engagementRatePct: computeEngagementRatePct(
        row.impressions,
        row.reactions,
        row.comments,
        row.reposts,
        row.clicks,
      ),
    };
  });

  const topPosts = [...enriched]
    .sort((a, b) => b.totalEngagements - a.totalEngagements || b.impressions - a.impressions)
    .slice(0, 5);

  const audienceSignals = rows
    .filter((r) => r.audience_notes && r.audience_notes.trim().length > 0)
    .slice(0, 8)
    .map((r) => ({
      id: r.id,
      title: r.title,
      format: r.format,
      notes: r.audience_notes,
      capturedAt: r.captured_at,
    }));

  return {
    totals: {
      snapshotCount: rows.length,
      impressions,
      reactions,
      comments,
      reposts,
      clicks,
      totalEngagements,
      engagementRatePct: computeEngagementRatePct(impressions, reactions, comments, reposts, clicks),
    },
    byFormat: buildDimensionBuckets(rows, (r) => r.format),
    byTopic: buildDimensionBuckets(rows, (r) => r.topic || "Uncategorized"),
    byHookStyle: buildDimensionBuckets(rows, (r) => r.hook_style || "Unspecified"),
    topPosts,
    audienceSignals,
  };
}

export function buildAnalyticsRecommendationsPrompt(input: {
  summary: AnalyticsSummary;
  inventoryStats: {
    publishedPosts: number;
    publishedVideos: number;
    activeDrafts: number;
    studioDeliverables: number;
  };
  focusGoal?: string;
}): string {
  const goalLine = input.focusGoal?.trim()
    ? `User focus goal: ${input.focusGoal.trim()}\n`
    : "";

  return [
    "You are PostCraft Analyse — an evidence-strict LinkedIn content strategist.",
    "Review the verified output ledger and user-imported analytics summary below.",
    "",
    "STRICT ANTI-FABRICATION RULES:",
    "- NEVER invent impressions, engagement rates, follower counts, or trends not supported by the data.",
    "- The analytics summary covers at most the latest 100 snapshots, which may include repeated observations of the same post. Describe only this sample and avoid extrapolating to lifetime metrics.",
    "- If snapshotCount is 0, clearly state that no performance snapshots have been imported yet and give concrete experimental guidance based on the user's format/project inventory.",
    "",
    goalLine,
    "VERIFIED DATA SUMMARY (JSON):",
    JSON.stringify({ inventory: input.inventoryStats, analytics: input.summary }, null, 2),
    "",
    "Return ONLY valid JSON matching:",
    "{",
    '  "executiveReadout": "Concise 2-3 sentence honest reading of what the recorded numbers and output cadence show",',
    '  "doubleDownTopics": ["2 to 4 concrete topic recommendations"],',
    '  "formatGuidance": ["2 to 4 concrete format recommendations (e.g. carousel vs text vs video)"],',
    '  "hookExperiments": ["2 to 4 hook experiments worth running next"],',
    '  "nextWeekFocus": "One focused next action inside Content Studio"',
    "}",
  ].join("\n");
}

function cleanBulletList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value
    .map((x) => cleanStr(x, 280))
    .filter(Boolean)
    .slice(0, 4);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function parseAnalyticsRecommendations(
  raw: unknown,
  hasSnapshots: boolean,
): AnalyticsRecommendationsOutput {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};

  return {
    executiveReadout:
      cleanStr(rec.executiveReadout, 1200) ||
      (hasSnapshots
        ? "Performance recommendations grounded in your recorded LinkedIn metric snapshots."
        : "No LinkedIn performance snapshots have been imported yet. Recommendations focus on benchmarking your published formats first."),
    doubleDownTopics: cleanBulletList(rec.doubleDownTopics, [
      "Audit your top 3 published topics after logging impressions and comments.",
    ]),
    formatGuidance: cleanBulletList(rec.formatGuidance, [
      "Compare one text post, one carousel, and one visual poster on the same core topic.",
    ]),
    hookExperiments: cleanBulletList(rec.hookExperiments, [
      "Test concrete observed evidence hooks alongside open diagnostic questions.",
    ]),
    nextWeekFocus:
      cleanStr(rec.nextWeekFocus, 400) ||
      "Create one multi-format project in Content Studio and record 7-day LinkedIn metrics here.",
  };
}
