export const STUDIO_CALENDAR_STATUSES = [
  "planned",
  "ready",
  "approved",
  "published",
  "cancelled",
] as const;

export type StudioCalendarStatus = (typeof STUDIO_CALENDAR_STATUSES)[number];

export const STUDIO_CALENDAR_FORMATS = [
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

export type StudioCalendarFormat = (typeof STUDIO_CALENDAR_FORMATS)[number];

export const PUBLISHABLE_TEXT_DELIVERABLE_FORMATS = [
  "text",
  "discussion",
  "poll",
] as const;

export type PublishableTextDeliverableFormat =
  (typeof PUBLISHABLE_TEXT_DELIVERABLE_FORMATS)[number];

export type StudioCalendarItem = {
  id: string;
  user_id?: string;
  project_id: string | null;
  deliverable_id: string | null;
  title: string;
  format: StudioCalendarFormat;
  scheduled_date: string;
  scheduled_time: string;
  timezone: string;
  status: StudioCalendarStatus;
  notes: string;
  created_at?: string;
  updated_at?: string;
};

export type NormalizedCalendarInput = {
  projectId: string | null;
  deliverableId: string | null;
  title: string;
  format: StudioCalendarFormat;
  scheduledDate: string;
  scheduledTime: string;
  timezone: string;
  status: StudioCalendarStatus;
  notes: string;
};

export type DeliverablePublishSnapshot =
  | {
      supported: true;
      format: PublishableTextDeliverableFormat;
      title: string;
      commentary: string;
      summaryNote: string;
    }
  | {
      supported: false;
      format: string;
      reason: string;
      handoffLabel: string;
      handoffHref: string;
    };

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanOptionalId(value: unknown): string | null {
  const trimmed = cleanText(value);
  return trimmed.length > 0 ? trimmed : null;
}

export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

export function isValidCalendarTime(value: string): boolean {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export function normalizeCalendarInput(raw: Record<string, unknown>): NormalizedCalendarInput {
  const title = cleanText(raw.title).slice(0, 240);
  if (!title) {
    throw new Error("Calendar item title is required.");
  }

  const rawFormat = cleanText(raw.format || "text").toLowerCase();
  if (!STUDIO_CALENDAR_FORMATS.includes(rawFormat as StudioCalendarFormat)) {
    throw new Error(`Unsupported calendar format: ${rawFormat}`);
  }
  const format = rawFormat as StudioCalendarFormat;

  const scheduledDate = cleanText(raw.scheduledDate ?? raw.scheduled_date);
  if (!isValidCalendarDate(scheduledDate)) {
    throw new Error("scheduledDate must be a valid YYYY-MM-DD date.");
  }

  const scheduledTime = cleanText(raw.scheduledTime ?? raw.scheduled_time) || "09:00";
  if (!isValidCalendarTime(scheduledTime)) {
    throw new Error("scheduledTime must be in HH:MM 24-hour format.");
  }

  const timezone = cleanText(raw.timezone) || "Asia/Kolkata";
  if (timezone.length < 2 || timezone.length > 80) {
    throw new Error("timezone must be between 2 and 80 characters.");
  }

  const rawStatus = cleanText(raw.status || "planned").toLowerCase();
  if (!STUDIO_CALENDAR_STATUSES.includes(rawStatus as StudioCalendarStatus)) {
    throw new Error(`Unsupported calendar status: ${rawStatus}`);
  }
  const status = rawStatus as StudioCalendarStatus;

  const notes = cleanText(raw.notes).slice(0, 2000);

  return {
    projectId: cleanOptionalId(raw.projectId ?? raw.project_id),
    deliverableId: cleanOptionalId(raw.deliverableId ?? raw.deliverable_id),
    title,
    format,
    scheduledDate,
    scheduledTime,
    timezone,
    status,
    notes,
  };
}

export function groupCalendarByDate<T extends Pick<StudioCalendarItem, "scheduled_date" | "scheduled_time" | "created_at">>(
  items: T[],
): Array<{ date: string; items: T[] }> {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const date = item.scheduled_date || "unscheduled";
    const list = buckets.get(date);
    if (list) list.push(item);
    else buckets.set(date, [item]);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, groupItems]) => ({
      date,
      items: [...groupItems].sort((a, b) => {
        const timeCmp = (a.scheduled_time || "00:00").localeCompare(b.scheduled_time || "00:00");
        if (timeCmp !== 0) return timeCmp;
        return (a.created_at || "").localeCompare(b.created_at || "");
      }),
    }));
}

export function isSupportedDirectPublishFormat(
  format: string,
): format is PublishableTextDeliverableFormat {
  return PUBLISHABLE_TEXT_DELIVERABLE_FORMATS.includes(
    format as PublishableTextDeliverableFormat,
  );
}

export function buildDeliverablePublishSnapshot(
  format: string,
  payload: Record<string, unknown> | null | undefined,
  options?: { projectTitle?: string; projectId?: string; deliverableId?: string },
): DeliverablePublishSnapshot {
  const data = payload && typeof payload === "object" ? payload : {};
  const fallbackTitle = cleanText(options?.projectTitle) || "PostCraft Studio Deliverable";

  if (format === "text") {
    const hook = cleanText(data.hook);
    const body = cleanText(data.body);
    const cta = cleanText(data.cta);
    const commentary = [hook, body, cta].filter(Boolean).join("\n\n").trim();
    return {
      supported: true,
      format: "text",
      title: hook.slice(0, 120) || fallbackTitle,
      commentary,
      summaryNote: "LinkedIn text deliverable ready for human review & direct publish.",
    };
  }

  if (format === "discussion") {
    const prompt = cleanText(data.prompt);
    const context = cleanText(data.context);
    const questions = Array.isArray(data.followUpQuestions)
      ? data.followUpQuestions.map((item) => cleanText(item)).filter(Boolean).slice(0, 4)
      : [];
    const questionBlock =
      questions.length > 0
        ? `Discussion questions:\n${questions.map((q, idx) => `${idx + 1}. ${q}`).join("\n")}`
        : "";
    const commentary = [prompt, context, questionBlock].filter(Boolean).join("\n\n").trim();
    return {
      supported: true,
      format: "discussion",
      title: prompt.slice(0, 120) || fallbackTitle,
      commentary,
      summaryNote: "LinkedIn discussion starter formatted with prompt, context, and follow-up questions.",
    };
  }

  if (format === "poll") {
    const question = cleanText(data.question);
    const optionsList = Array.isArray(data.options)
      ? data.options.map((opt) => cleanText(opt)).filter(Boolean).slice(0, 4)
      : [];
    const companionPost = cleanText(data.companionPost);
    const optionsBlock =
      optionsList.length > 0
        ? optionsList.map((opt, idx) => `${idx + 1}) ${opt}`).join("\n")
        : "";
    const commentary = [companionPost, question, optionsBlock].filter(Boolean).join("\n\n").trim();
    return {
      supported: true,
      format: "poll",
      title: question.slice(0, 120) || fallbackTitle,
      commentary,
      summaryNote: "LinkedIn REST text publish posts the companion copy, poll question, and options as post text (native poll widgets are created inside LinkedIn's composer).",
    };
  }

  const projectHref = options?.projectId ? `/studio/${options.projectId}` : "/create";
  if (format === "poster" || format === "infographic") {
    return {
      supported: false,
      format,
      reason: "Visual graphics must be rendered to PNG in PostCard V2 before publishing with an image attachment.",
      handoffLabel: "Open PostCard V2",
      handoffHref: "/postcard-v2",
    };
  }
  if (format === "carousel" || format === "presentation") {
    return {
      supported: false,
      format,
      reason: "Multi-slide formats require PDF export before uploading as a LinkedIn document post.",
      handoffLabel: "Open Project PDF Export",
      handoffHref: projectHref,
    };
  }
  if (format === "video") {
    return {
      supported: false,
      format,
      reason: "Video deliverables render in Story Studio to MP4; LinkedIn native video upload is not yet wired to direct text publish.",
      handoffLabel: "Open Story Studio",
      handoffHref: "/video",
    };
  }

  return {
    supported: false,
    format,
    reason: `Long-form '${format}' deliverables export cleanly as Markdown/text rather than direct feed posts.`,
    handoffLabel: "Open in Studio",
    handoffHref: projectHref,
  };
}
