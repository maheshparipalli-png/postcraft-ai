import { STUDIO_DELIVERABLE_FORMATS, type StudioDeliverableFormat } from "../projects-domain.ts";

export type VisualCardStyle =
  | "news"
  | "insights"
  | "stat"
  | "comparison"
  | "timeline"
  | "process"
  | "before_after"
  | "infographic"
  | "data"
  | "trend"
  | "perspective"
  | "headline";

export type StudioSlideItem = {
  id: string;
  role: "cover" | "story" | "insight" | "takeaway";
  title: string;
  body: string;
  speakerNote?: string;
};

export type DeliverablePayload =
  | { format: "text"; hook: string; body: string; cta: string }
  | {
      format: "poster" | "infographic";
      visualStyle: VisualCardStyle;
      cardFormat: "portrait" | "square" | "landscape";
      background: "minimal" | "gradient" | "dark" | "photo" | "abstract" | "ink" | "nature";
      headline: string;
      points: string[];
      takeaway: string;
      sourceLabel: string;
    }
  | {
      format: "carousel" | "presentation";
      documentTitle: string;
      template: "editorial" | "infographic" | "illustrated";
      accentColor: string;
      slides: StudioSlideItem[];
    }
  | {
      format: "article";
      headline: string;
      subtitle: string;
      intro: string;
      sections: Array<{ heading: string; body: string }>;
      keyTakeaways: string[];
    }
  | {
      format: "newsletter";
      subjectLine: string;
      previewText: string;
      intro: string;
      sections: Array<{ heading: string; body: string }>;
      closingQuestion: string;
    }
  | {
      format: "guide";
      title: string;
      overview: string;
      steps: Array<{ title: string; action: string; checklist: string[] }>;
      summaryChecklist: string[];
    }
  | {
      format: "poll";
      question: string;
      options: string[];
      companionPost: string;
    }
  | {
      format: "discussion";
      prompt: string;
      context: string;
      followUpQuestions: string[];
    }
  | {
      format: "video";
      title: string;
      aspectRatio: "9:16" | "16:9" | "1:1";
      hook: string;
      scenes: Array<{ narration: string; visualCue: string; durationSec: number }>;
    };

const VISUAL_STYLES: VisualCardStyle[] = [
  "news",
  "insights",
  "stat",
  "comparison",
  "timeline",
  "process",
  "before_after",
  "infographic",
  "data",
  "trend",
  "perspective",
  "headline",
];

function cleanStr(value: unknown, max: number, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
}

function cleanStrArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => cleanStr(item, maxLen)).filter(Boolean).slice(0, maxItems);
}

export function isValidDeliverableFormat(value: unknown): value is StudioDeliverableFormat {
  return typeof value === "string" && STUDIO_DELIVERABLE_FORMATS.includes(value as StudioDeliverableFormat);
}

export function buildDeliverablePrompt(input: {
  format: StudioDeliverableFormat;
  project: { title: string; topic: string; summary: string };
  sources: Array<{ title: string; publisher: string; extracted_text: string; verified: boolean }>;
  strategy?: { selected_angle?: string; fact_gaps?: unknown; editorial_angles?: unknown } | null;
  brandProfile?: {
    display_name?: string | null;
    headline?: string | null;
    audience?: string | null;
    tone_rules?: Record<string, unknown> | null;
    forbidden_phrases?: string[] | null;
    voice_samples?: unknown;
  } | null;
  customInstruction?: string;
}): string {
  const brandLines = input.brandProfile
    ? [
        `Author: ${input.brandProfile.display_name || "Creator"}`,
        input.brandProfile.headline ? `Role: ${input.brandProfile.headline}` : "",
        input.brandProfile.audience ? `Audience: ${input.brandProfile.audience}` : "",
        input.brandProfile.tone_rules?.voice ? `Tone: ${String(input.brandProfile.tone_rules.voice)}` : "",
        Array.isArray(input.brandProfile.forbidden_phrases) && input.brandProfile.forbidden_phrases.length
          ? `NEVER use forbidden phrases: ${input.brandProfile.forbidden_phrases.join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "Audience: LinkedIn professionals";

  const sourceBlock = input.sources.length
    ? input.sources
        .map(
          (src, idx) =>
            `[Source ${idx + 1}] (${src.verified ? "VERIFIED" : "USER_NOTE"}) ${src.title} (${src.publisher})\n${src.extracted_text.slice(0, 3500)}`,
        )
        .join("\n\n")
    : `[Source 1] ${input.project.title}\n${input.project.summary.slice(0, 3500)}`;

  const schemaByFormat: Record<StudioDeliverableFormat, string> = {
    text: `Return JSON ONLY: {"hook":"1-2 opening lines","body":"complete LinkedIn post (under 2400 chars, plain text, no markdown ** or # headings)","cta":"1 closing discussion prompt"}`,
    poster: `Return JSON ONLY: {"visualStyle":"insights|stat|comparison|timeline|process|before_after|news|trend|perspective|headline","headline":"crisp <=12 word title","points":["point 1","point 2","point 3"],"takeaway":"1 crisp concluding line","sourceLabel":"attribution label"}`,
    infographic: `Return JSON ONLY: {"visualStyle":"infographic|timeline|process|comparison|before_after|stat","headline":"crisp <=12 word infographic title","points":["step/comparison 1","step/comparison 2","step/comparison 3"],"takeaway":"1 summary line","sourceLabel":"attribution label"}`,
    carousel: `Return JSON ONLY: {"documentTitle":"carousel PDF title","template":"editorial|infographic|illustrated","slides":[{"role":"cover","title":"cover headline","body":"1-2 line deck premise"},{"role":"story","title":"slide 2 title","body":"2 concise lines"},{"role":"insight","title":"slide 3 title","body":"2 concise lines"},{"role":"insight","title":"slide 4 title","body":"2 concise lines"},{"role":"takeaway","title":"Final takeaway","body":"clear closing insight & prompt"}]}`,
    presentation: `Return JSON ONLY: {"documentTitle":"presentation title","slides":[{"role":"cover","title":"title","body":"subtitle","speakerNote":"opening context"},{"role":"story","title":"problem or context","body":"key point","speakerNote":"note"},{"role":"insight","title":"core analysis","body":"evidence","speakerNote":"note"},{"role":"insight","title":"application","body":"practical steps","speakerNote":"note"},{"role":"takeaway","title":"summary","body":"next steps","speakerNote":"closing"}]}`,
    article: `Return JSON ONLY: {"headline":"article title","subtitle":"1 sentence framing","intro":"2 paragraph opening","sections":[{"heading":"section 1","body":"2-3 paragraphs"},{"heading":"section 2","body":"2-3 paragraphs"},{"heading":"section 3","body":"2-3 paragraphs"}],"keyTakeaways":["takeaway 1","takeaway 2","takeaway 3"]}`,
    newsletter: `Return JSON ONLY: {"subjectLine":"compelling email subject","previewText":"1 sentence inbox preview","intro":"short opening note","sections":[{"heading":"main insight","body":"grounded narrative"},{"heading":"practical lens","body":"actionable takeaway"}],"closingQuestion":"reader reply prompt"}`,
    guide: `Return JSON ONLY: {"title":"playbook or checklist title","overview":"who this is for and what problem it solves","steps":[{"title":"Step 1","action":"what to do","checklist":["check 1","check 2"]},{"title":"Step 2","action":"what to do","checklist":["check 1","check 2"]},{"title":"Step 3","action":"what to do","checklist":["check 1","check 2"]}],"summaryChecklist":["final check 1","final check 2"]}`,
    poll: `Return JSON ONLY: {"question":"LinkedIn poll question <=140 chars","options":["Option A <=30 chars","Option B <=30 chars","Option C <=30 chars","Other / explain"],"companionPost":"short framing post inviting votes and rationale"}`,
    discussion: `Return JSON ONLY: {"prompt":"sharp discussion opener <=200 chars","context":"2 short paragraphs explaining the trade-off","followUpQuestions":["question 1","question 2","question 3"]}`,
    video: `Return JSON ONLY: {"title":"video title","aspectRatio":"9:16","hook":"spoken 0-4s hook","scenes":[{"narration":"spoken line","visualCue":"on-screen graphic or shot","durationSec":8},{"narration":"spoken line","visualCue":"visual cue","durationSec":10},{"narration":"closing line","visualCue":"visual cue","durationSec":8}]}`,
  };

  return `You are PostCraft Studio producing ONE cohesive deliverable format (${input.format}) for a unified project.

STRICT GROUNDING RULES:
- Use ONLY verified facts, cited viewpoints, and explicit user-provided context below.
- NEVER fabricate statistics, customer quotes, interviews, or fake personal experiences.
- Stay coherent with the project's chosen editorial angle.

BRAND PROFILE:
${brandLines}

PROJECT & STRATEGY:
Title: ${input.project.title}
Topic: ${input.project.topic}
Selected Angle: ${input.strategy?.selected_angle || "Use the strongest grounded perspective from the source"}
${input.customInstruction ? `User Instruction: ${input.customInstruction.slice(0, 600)}` : ""}

SOURCE MATERIAL:
${sourceBlock}

OUTPUT FORMAT REQUIREMENT (${input.format}):
${schemaByFormat[input.format]}`;
}

function normalizeSlides(rawSlides: unknown, fallbackTitle: string): StudioSlideItem[] {
  const list = Array.isArray(rawSlides) ? rawSlides : [];
  const parsed: StudioSlideItem[] = list
    .map((item, idx): StudioSlideItem | null => {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      const roleRaw = cleanStr(rec.role, 20);
      const role: StudioSlideItem["role"] =
        roleRaw === "cover" || roleRaw === "story" || roleRaw === "insight" || roleRaw === "takeaway"
          ? roleRaw
          : idx === 0
            ? "cover"
            : idx === list.length - 1
              ? "takeaway"
              : "insight";
      const title = cleanStr(rec.title, 180);
      const body = cleanStr(rec.body, 800);
      if (!title && !body) return null;
      const speakerNote = cleanStr(rec.speakerNote, 600);
      return {
        id: `slide-${idx + 1}`,
        role,
        title: title || `Slide ${idx + 1}`,
        body: body || title,
        ...(speakerNote ? { speakerNote } : {}),
      };
    })
    .filter((item): item is StudioSlideItem => Boolean(item))
    .slice(0, 12);

  if (parsed.length >= 3) return parsed;
  return [
    { id: "slide-1", role: "cover", title: fallbackTitle, body: "Grounded LinkedIn carousel summary." },
    { id: "slide-2", role: "story", title: "Core Context", body: parsed[0]?.body || "Key background and observation." },
    { id: "slide-3", role: "takeaway", title: "Takeaway", body: parsed[1]?.body || "Review and refine before export." },
  ];
}

export function parseDeliverablePayload(
  format: StudioDeliverableFormat,
  raw: unknown,
  fallbackTitle: string,
): DeliverablePayload {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  switch (format) {
    case "text":
      return {
        format: "text",
        hook: cleanStr(obj.hook, 400),
        body: cleanStr(obj.body, 2800, fallbackTitle),
        cta: cleanStr(obj.cta, 400),
      };
    case "poster":
    case "infographic": {
      const defaultStyle: VisualCardStyle = format === "infographic" ? "infographic" : "insights";
      const rawStyle = cleanStr(obj.visualStyle, 40) as VisualCardStyle;
      const visualStyle = VISUAL_STYLES.includes(rawStyle) ? rawStyle : defaultStyle;
      const cardFormat = obj.cardFormat === "square" || obj.cardFormat === "landscape" ? obj.cardFormat : "portrait";
      const background = ["minimal", "gradient", "dark", "photo", "abstract", "ink", "nature"].includes(String(obj.background))
        ? (obj.background as "minimal" | "gradient" | "dark" | "photo" | "abstract" | "ink" | "nature")
        : "minimal";
      const points = cleanStrArray(obj.points, 5, 240);
      return {
        format,
        visualStyle,
        cardFormat,
        background,
        headline: cleanStr(obj.headline, 200, fallbackTitle),
        points: points.length ? points : [fallbackTitle],
        takeaway: cleanStr(obj.takeaway, 260),
        sourceLabel: cleanStr(obj.sourceLabel, 140, "PostCraft Studio"),
      };
    }
    case "carousel": {
      const tpl = obj.template === "infographic" || obj.template === "illustrated" ? obj.template : "editorial";
      const accent = /^#[0-9a-f]{6}$/i.test(String(obj.accentColor || "")) ? String(obj.accentColor) : "#175c49";
      return {
        format: "carousel",
        documentTitle: cleanStr(obj.documentTitle, 200, fallbackTitle),
        template: tpl,
        accentColor: accent,
        slides: normalizeSlides(obj.slides, fallbackTitle),
      };
    }
    case "presentation":
      return {
        format: "presentation",
        documentTitle: cleanStr(obj.documentTitle, 200, fallbackTitle),
        template: "editorial",
        accentColor: "#175c49",
        slides: normalizeSlides(obj.slides, fallbackTitle),
      };
    case "article": {
      const sections = Array.isArray(obj.sections)
        ? obj.sections
            .map((sec) => {
              if (!sec || typeof sec !== "object") return null;
              const rec = sec as Record<string, unknown>;
              const heading = cleanStr(rec.heading, 180);
              const body = cleanStr(rec.body, 4000);
              return heading || body ? { heading: heading || "Section", body } : null;
            })
            .filter((s): s is { heading: string; body: string } => Boolean(s))
            .slice(0, 8)
        : [];
      return {
        format: "article",
        headline: cleanStr(obj.headline, 220, fallbackTitle),
        subtitle: cleanStr(obj.subtitle, 400),
        intro: cleanStr(obj.intro, 2000),
        sections,
        keyTakeaways: cleanStrArray(obj.keyTakeaways, 6, 300),
      };
    }
    case "newsletter": {
      const sections = Array.isArray(obj.sections)
        ? obj.sections
            .map((sec) => {
              if (!sec || typeof sec !== "object") return null;
              const rec = sec as Record<string, unknown>;
              const heading = cleanStr(rec.heading, 180);
              const body = cleanStr(rec.body, 3000);
              return heading || body ? { heading: heading || "Highlight", body } : null;
            })
            .filter((s): s is { heading: string; body: string } => Boolean(s))
            .slice(0, 6)
        : [];
      return {
        format: "newsletter",
        subjectLine: cleanStr(obj.subjectLine, 200, fallbackTitle),
        previewText: cleanStr(obj.previewText, 240),
        intro: cleanStr(obj.intro, 1500),
        sections,
        closingQuestion: cleanStr(obj.closingQuestion, 300),
      };
    }
    case "guide": {
      const steps = Array.isArray(obj.steps)
        ? obj.steps
            .map((step, i) => {
              if (!step || typeof step !== "object") return null;
              const rec = step as Record<string, unknown>;
              const title = cleanStr(rec.title, 180, `Step ${i + 1}`);
              const action = cleanStr(rec.action, 800);
              const checklist = cleanStrArray(rec.checklist, 6, 200);
              return { title, action, checklist };
            })
            .filter((s): s is { title: string; action: string; checklist: string[] } => Boolean(s))
            .slice(0, 10)
        : [];
      return {
        format: "guide",
        title: cleanStr(obj.title, 200, fallbackTitle),
        overview: cleanStr(obj.overview, 1000),
        steps,
        summaryChecklist: cleanStrArray(obj.summaryChecklist, 8, 200),
      };
    }
    case "poll": {
      const rawOptions = cleanStrArray(obj.options, 4, 30);
      const options = rawOptions.length >= 2 ? rawOptions : ["Strongly agree", "Depends on context", "Disagree"];
      return {
        format: "poll",
        question: cleanStr(obj.question, 140, fallbackTitle.slice(0, 140)),
        options,
        companionPost: cleanStr(obj.companionPost, 2200),
      };
    }
    case "discussion":
      return {
        format: "discussion",
        prompt: cleanStr(obj.prompt, 240, fallbackTitle),
        context: cleanStr(obj.context, 2000),
        followUpQuestions: cleanStrArray(obj.followUpQuestions, 5, 240),
      };
    case "video": {
      const ratio = obj.aspectRatio === "16:9" || obj.aspectRatio === "1:1" ? obj.aspectRatio : "9:16";
      const scenes = Array.isArray(obj.scenes)
        ? obj.scenes
            .map((scene) => {
              if (!scene || typeof scene !== "object") return null;
              const rec = scene as Record<string, unknown>;
              const narration = cleanStr(rec.narration, 600);
              const visualCue = cleanStr(rec.visualCue, 300);
              const durationSec = Math.max(3, Math.min(45, Math.round(Number(rec.durationSec) || 8)));
              return narration || visualCue ? { narration, visualCue, durationSec } : null;
            })
            .filter((s): s is { narration: string; visualCue: string; durationSec: number } => Boolean(s))
            .slice(0, 12)
        : [];
      return {
        format: "video",
        title: cleanStr(obj.title, 200, fallbackTitle),
        aspectRatio: ratio,
        hook: cleanStr(obj.hook, 400),
        scenes,
      };
    }
  }
}

export function deliverableToMarkdown(title: string, payload: DeliverablePayload): string {
  switch (payload.format) {
    case "text":
      return [payload.hook, payload.body, payload.cta].filter(Boolean).join("\n\n");
    case "poster":
    case "infographic":
      return [
        `# ${payload.headline}`,
        `Style: ${payload.visualStyle} (${payload.cardFormat})`,
        "",
        ...payload.points.map((p, i) => `${i + 1}. ${p}`),
        "",
        payload.takeaway ? `Takeaway: ${payload.takeaway}` : "",
        `Source: ${payload.sourceLabel}`,
      ]
        .filter(Boolean)
        .join("\n");
    case "carousel":
    case "presentation":
      return [
        `# ${payload.documentTitle || title}`,
        "",
        ...payload.slides.flatMap((s, i) => [
          `## Slide ${i + 1} (${s.role.toUpperCase()}): ${s.title}`,
          s.body,
          s.speakerNote ? `Speaker note: ${s.speakerNote}` : "",
          "",
        ]),
      ]
        .filter(Boolean)
        .join("\n");
    case "article":
      return [
        `# ${payload.headline}`,
        payload.subtitle,
        "",
        payload.intro,
        "",
        ...payload.sections.flatMap((sec) => [`## ${sec.heading}`, sec.body, ""]),
        payload.keyTakeaways.length ? "## Key Takeaways\n" + payload.keyTakeaways.map((t) => `- ${t}`).join("\n") : "",
      ]
        .filter(Boolean)
        .join("\n");
    case "newsletter":
      return [
        `Subject: ${payload.subjectLine}`,
        payload.previewText ? `Preview: ${payload.previewText}` : "",
        "",
        payload.intro,
        "",
        ...payload.sections.flatMap((sec) => [`## ${sec.heading}`, sec.body, ""]),
        payload.closingQuestion ? `---\n${payload.closingQuestion}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    case "guide":
      return [
        `# ${payload.title}`,
        payload.overview,
        "",
        ...payload.steps.flatMap((step, i) => [
          `## ${i + 1}. ${step.title}`,
          step.action,
          ...step.checklist.map((c) => `- [ ] ${c}`),
          "",
        ]),
        payload.summaryChecklist.length
          ? "## Summary Checklist\n" + payload.summaryChecklist.map((c) => `- [ ] ${c}`).join("\n")
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    case "poll":
      return [
        `Poll Question: ${payload.question}`,
        ...payload.options.map((opt, i) => `${i + 1}. ${opt}`),
        "",
        payload.companionPost,
      ]
        .filter(Boolean)
        .join("\n");
    case "discussion":
      return [
        `## ${payload.prompt}`,
        "",
        payload.context,
        "",
        ...payload.followUpQuestions.map((q) => `- ${q}`),
      ]
        .filter(Boolean)
        .join("\n");
    case "video":
      return [
        `# ${payload.title} (${payload.aspectRatio})`,
        `Hook: ${payload.hook}`,
        "",
        ...payload.scenes.map(
          (s, i) => `Scene ${i + 1} (${s.durationSec}s)\nNarration: ${s.narration}\nVisual: ${s.visualCue}\n`,
        ),
      ]
        .filter(Boolean)
        .join("\n");
  }
}
