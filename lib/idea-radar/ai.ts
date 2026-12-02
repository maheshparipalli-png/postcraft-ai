import { getAIProvider } from "@/lib/ai/provider";
import { parseJsonObject } from "@/lib/ai/json";
import { IDEA_CATEGORY_DEFINITIONS, normalizeIdeaCategory, rankCategoryCandidates } from "@/lib/idea-radar/categories";

export type IdeaAnalysis = {
  keep: boolean;
  title: string;
  description: string;
  whyInteresting: string;
  insight: string;
  category: string;
  categoryConfidence: number;
  angles: { angle: string; why: string; evidence: string }[];
};

export async function analyzeIdea(input: {
  title: string;
  summary: string;
  source: string;
  url: string;
  category: string;
}) {
  const provider = await getAIProvider();
  const categoryCandidates = rankCategoryCandidates({ title: input.title, summary: input.summary, sourceCategory: input.category });
  const categoryGuide = categoryCandidates.map((item) => `${item.category}: ${IDEA_CATEGORY_DEFINITIONS[item.category]}`).join("\n");
  const prompt = `You are the Idea Radar intelligence layer inside PostCraft AI.

The source is inspiration and factual context, not text to copy.

SOURCE
Title: ${input.title}
Source: ${input.source}
URL: ${input.url}
Summary:
${input.summary}

Determine whether this item contains a genuine LinkedIn-worthy insight for a professional audience.

The goal is a DYNAMIC IDEA RADAR, not a library of generic advice. Prefer fresh developments, research findings, unusual stories, practical lessons, meaningful changes, surprising evidence, and counterintuitive observations. Do not turn every story into the same generic "why this matters" idea.

Reject items that are repetitive, trivial, purely promotional, clickbait, unsupported, or impossible to turn into a meaningful insight. Do not optimize for outrage or controversy.

If it is promising:
1. Explain what actually happened.
2. Explain why it is interesting.
3. Identify the broader insight beneath the story.
4. Generate 3 genuinely different LinkedIn angles.
5. Choose exactly one category using this category guide. The publisher category is only a weak prior; classify the actual story. Classify the primary subject and actual development, not the credentials of people mentioned. Ignore incidental words such as founder, CEO, investor, AI, market, or leadership when they only describe a person or company rather than what the story is about. Never choose Motivation merely because a story is inspirational, and never choose AI & Technology merely because AI is mentioned in passing.

CATEGORY GUIDE:
${categoryGuide}

Angles must be materially different, not five rewrites of the same thought. Vary the idea type: surprising finding, tension, practical implication, human behavior, business lesson, future implication, counterintuitive observation, or useful question. Do not manufacture a lesson when the source does not support one.

Use this category-specific editorial lens after selecting the category:
Business: market shifts, business models, competitive consequences, or operating lessons.
Leadership: leadership decisions, trade-offs, trust, culture, or change management.
Entrepreneurship: founder risk, validation, resource constraints, scaling, funding, or opportunity recognition.
AI & Technology: technical change, adoption, limitations, or second-order effects.
Career: workers, skills, hiring, career choices, or employability.
Psychology: human behavior, cognitive mechanisms, evidence, surprising findings, or limitations.
Productivity: how work gets organized, focused, automated, prioritized, or measured.
Personal Growth: habits, resilience, learning, identity, or self-development.
Motivation: effort, persistence, engagement, goals, rewards, meaning, or willingness to act.
Marketing: customer behavior, positioning, messaging, acquisition, brand, or go-to-market.
Management: delegation, feedback, accountability, team systems, or execution.
Innovation: what is genuinely new, experimentation, adoption barriers, or why the novelty matters.
Interesting Stories: the unusual human or cultural detail that makes the story worth discussing without forcing a professional lesson.

Do not invent facts, numbers, quotes, motives, examples, or personal experiences.
Use only the supplied material.

Return ONLY JSON:
{
  "keep": true,
  "title": "short idea title",
  "description": "brief factual description",
  "whyInteresting": "why a LinkedIn audience might care",
  "insight": "the broader insight hiding beneath the story",
  "category": "one category",
  "categoryConfidence": 0.0,
  "angles": [
    {"angle":"...","why":"...","evidence":"..."}
  ]
}

If it is not suitable, return:
{"keep":false,"title":"","description":"","whyInteresting":"","insight":"","category":"","angles":[]}`;

  let parsed: Record<string, unknown>;
  try {
    const raw = await provider.generateText(prompt, { temperature: 0.2, numPredict: 600 });
    parsed = parseJsonObject(raw, "Idea Radar analysis");
  } catch (firstError) {
    try {
      const retryPrompt = prompt + "\\n\\nRETRY CONTRACT: Your previous response was unusable. Return one compact valid JSON object only. Do not add markdown, commentary, or text before/after the JSON. Keep the angles short.";
      const raw = await provider.generateText(retryPrompt, { temperature: 0.05, numPredict: 600 });
      parsed = parseJsonObject(raw, "Idea Radar analysis retry");
    } catch (retryError) {
      const fallbackCategory = categoryCandidates[0]?.category ?? normalizeIdeaCategory(input.category, "Interesting Stories");
      const fallbackAngles = [
        { angle: `What changed in ${input.title}?`, why: "Start with the concrete development and why it is worth noticing.", evidence: input.summary || input.title },
        { angle: `The less obvious implication of ${input.title}`, why: "Look for a second-order consequence grounded in the reported development.", evidence: input.summary || input.title },
        { angle: `What this could change next`, why: "Explore the practical consequence without inventing facts or predictions.", evidence: input.summary || input.title },
      ];
      return {
        keep: Boolean(input.title || input.summary),
        title: input.title.trim(),
        description: input.summary.trim() || input.title.trim(),
        whyInteresting: input.summary.trim() || "A current development worth examining.",
        insight: `The useful question is what this development changes for ${fallbackCategory}.`,
        category: fallbackCategory,
        categoryConfidence: 0,
        angles: fallbackAngles,
        analysisFallback: true,
      };
    }
  }  return {
    keep: parsed.keep === true,
    title: typeof parsed.title === "string" ? parsed.title.trim() : input.title,
    description: typeof parsed.description === "string" ? parsed.description.trim() : input.summary,
    whyInteresting: typeof parsed.whyInteresting === "string" ? parsed.whyInteresting.trim() : "",
    insight: typeof parsed.insight === "string" ? parsed.insight.trim() : "",
    category: normalizeIdeaCategory(typeof parsed.category === "string" ? parsed.category.trim() : "", input.category),
    categoryConfidence: typeof parsed.categoryConfidence === "number" ? Math.max(0, Math.min(1, parsed.categoryConfidence)) : 0,
    angles: Array.isArray(parsed.angles) ? parsed.angles.map((x) => ({
      angle: typeof x?.angle === "string" ? x.angle.trim() : "",
      why: typeof x?.why === "string" ? x.why.trim() : "",
      evidence: typeof x?.evidence === "string" ? x.evidence.trim() : "",
    })).filter((x) => x.angle && x.why).slice(0,5) : [],
  } satisfies IdeaAnalysis;
}
