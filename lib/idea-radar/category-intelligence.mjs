export const IDEA_CATEGORIES = [
  "Leadership",
  "Entrepreneurship",
  "Career",
  "Psychology",
  "Productivity",
  "Personal Growth",
  "Motivation",
  "Marketing",
  "Management",
  "Innovation",
  "Interesting Stories",
];

const CATEGORY_RULES = {
  Leadership: {
    positive: [
      ["leader", 5], ["leading", 5], ["leadership", 6], ["ceo", 3], ["executive", 3], ["vision", 3],
      ["influence", 3], ["business leader", 5], ["team leader", 5], ["organizational leader", 5], ["decision-making", 2], ["decision making", 2], ["strategic decisions", 3], ["trust", 2],
      ["culture", 2], ["strategy", 2], ["strategic direction", 4], ["organizational direction", 4],
    ],
    negative: [["workflow", 2], ["task management", 2], ["campaign", 2]],
  },
  Entrepreneurship: {
    positive: [
      ["startup", 5], ["founder", 5], ["entrepreneur", 6], ["fundraising", 4],
      ["venture", 3], ["seed round", 4], ["series a", 4], ["series b", 4],
      ["business model", 3], ["scale", 2], ["customer discovery", 3],
      ["small business", 3], ["bootstrapped", 4], ["company behind", 2], ["industry", 2],
    ],
    negative: [["employee", 2], ["productivity", 2], ["advertising", 2]],
  },
  Career: {
    positive: [
      ["career", 6], ["job", 5], ["employment", 4], ["hiring", 4], ["hiring managers", 5], ["employers", 4],
      ["resume", 4], ["interview", 4], ["promotion", 4], ["career change", 6], ["professional skills", 3],
      ["workplace skills", 3], ["job market", 5], ["layoff", 4], ["reskilling", 4], ["employability", 4],
    ],
    negative: [["startup", 1], ["founder", 2]],
  },
  Psychology: {
    positive: [
      ["psychology", 6], ["behavior", 5], ["cognitive", 5], ["cognition", 5],
      ["bias", 4], ["emotion", 4], ["decision bias", 5], ["memory", 3],
      ["attention", 3], ["motivation", 2], ["mental model", 3], ["mental models", 4], ["human behavior", 6],
      ["first impressions", 4], ["resist change", 5], ["resistance", 3], ["encode", 3], ["retrieve", 3],
      ["psychological mechanisms", 5], ["fear", 3], ["treatment", 3], ["mechanism", 2],
    ],
    negative: [["productivity system", 3], ["startup", 1]],
  },
  Productivity: {
    positive: [
      ["productivity", 6], ["improve productivity", 6], ["productivity gains", 5], ["time management", 5], ["deep work", 5], ["focus", 4],
      ["workflow", 5], ["task", 4], ["prioritization", 5], ["context switching", 5],
      ["efficiency", 4], ["procrastination", 4], ["getting things done", 5],
      ["work faster", 3], ["starting a task", 4], ["first step", 4], ["friction", 3],
    ],
    negative: [["motivation", 2], ["career", 1], ["operating processes", 4], ["operational efficiency", 3]],
  },
  "Personal Growth": {
    positive: [
      ["personal growth", 6], ["self-awareness", 6], ["self development", 6],
      ["self-development", 6], ["resilience", 4], ["confidence", 4], ["mindset", 4],
      ["habit", 3], ["learning about yourself", 4], ["change your mind", 3], ["resistance and uncertainty", 4],
      ["personal development", 6], ["comparison", 4], ["progress", 3], ["changing a belief", 4],
    ],
    negative: [["productivity", 1], ["career", 1]],
  },
  Motivation: {
    positive: [
      ["motivation", 6], ["inspire", 5], ["inspiration", 5], ["overcoming failure", 5], ["inspirational", 7],
      ["take action", 4], ["never give up", 4], ["refused to quit", 5], ["determination", 5],
      ["motivational", 6], ["persistence", 4], ["setbacks", 3], ["forward motion", 4], ["progress can create motivation", 5], ["continue taking action", 4],
    ],
    negative: [["psychology", 1], ["personal growth", 2]],
  },
  Marketing: {
    positive: [
      ["marketing", 6], ["brand", 5], ["branding", 5], ["advertising", 5],
      ["campaign", 4], ["customer acquisition", 5], ["positioning", 4],
      ["audience", 3], ["conversion", 4], ["content marketing", 6], ["growth marketing", 6],
      ["cultural phenomenon", 4], ["messaging", 3],
    ],
    negative: [["management", 1], ["leadership", 1]],
  },
  Management: {
    positive: [
      ["management", 6], ["manager", 5], ["team management", 6], ["delegation", 5],
      ["feedback", 4], ["performance management", 6], ["operations", 4],
      ["process", 3], ["operating process", 5], ["operating processes", 5], ["standardizes workflows", 4],
      ["service quality", 3], ["operational efficiency", 4], ["meeting", 3], ["ownership", 3], ["execution", 4],
      ["project management", 6], ["operating model", 5],
    ],
    negative: [["leadership", 2], ["productivity", 1]],
  },
  Innovation: {
    positive: [
      ["innovation", 6], ["innovative", 5], ["innovative ai product", 6], ["breakthrough", 5], ["new technology", 5],
      ["new product", 4], ["prototype", 4], ["invention", 5], ["research breakthrough", 6],
      ["new method", 4], ["novel technology", 6], ["scientific discovery", 5],
      ["ai model", 3], ["ai chip", 5], ["semiconductor", 5], ["gpu", 4], ["chip technology", 5], ["robotics", 4], ["experimental treatment", 4], ["novel biological mechanism", 5],
      ["autonomous agents", 5], ["software engineering", 4],
    ],
    negative: [
      ["marketing campaign", 3], ["fundraising", 2], ["forgotten invention", 6],
      ["overlooked invention", 5], ["historical invention", 4],
    ],
  },
  "Interesting Stories": {
    positive: [
      ["unexpected", 2], ["unusual", 2], ["remarkable", 2], ["surprising", 2],
      ["hidden lesson", 3], ["curious", 2], ["story", 1], ["chain reaction", 4],
      ["local event", 3], ["forgotten invention", 6], ["overlooked invention", 5],
      ["historical curiosity", 4], ["cultural phenomenon", 6],
    ],
    negative: [],
  },
};

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function phrasePattern(phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const plural = /[a-z]$/i.test(phrase) && !/[sx]$/i.test(phrase) ? "s?" : "";
  return new RegExp(`(?<![a-z0-9])${escaped}${plural}(?![a-z0-9])`, "g");
}

function countOccurrences(text, phrase) {
  return Array.from(text.matchAll(phrasePattern(phrase))).length;
}

function countRelevantOccurrences(text, phrase) {
  let count = 0;
  for (const match of text.matchAll(phrasePattern(phrase))) {
    const index = match.index ?? 0;
    const context = text.slice(Math.max(0, index - 48), index);
    const politicalLeader = /(?:opposition|political|party|world|exiled|rebel|supreme|religious)\s+(?:[a-z-]+\s+){0,2}$/.test(context);
    const negated = /(?:no|not|without|lack(?:s|ing)?|none)\s+(?:strong\s+)?(?:an?\s+)?(?:[a-z-]+\s+){0,3}$/.test(context);
    if (!negated && !(phrase === "leader" && politicalLeader)) count += 1;
  }
  return count;
}

function scoreCategory(text, category) {
  const rules = CATEGORY_RULES[category];
  let score = 0;
  const signals = [];

  for (const [phrase, weight] of rules.positive) {
    const hits = countRelevantOccurrences(text, phrase);
    if (hits) {
      const contribution = Math.min(hits, 3) * weight;
      score += contribution;
      signals.push({ phrase, contribution });
    }
  }

  for (const [phrase, weight] of rules.negative) {
    const hits = countOccurrences(text, phrase);
    if (hits) score -= Math.min(hits, 2) * weight;
  }

  return { score: Math.max(0, score), signals };
}

export function classifyIdea(input) {
  const text = normalize([input.title, input.description, input.insight].filter(Boolean).join(" "));
  const scored = IDEA_CATEGORIES.map((category) => ({
    category,
    ...scoreCategory(text, category),
  })).sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const total = scored.reduce((sum, item) => sum + item.score, 0);
  const margin = top.score - (second?.score ?? 0);
  const normalizedTop = total ? top.score / total : 0;
  const confidence = Math.min(0.99, Math.max(0.2, normalizedTop * 0.75 + Math.min(0.25, margin / 40)));

  const lowSignal = top.score < 5;
  const ambiguous = margin < 2 || (second?.score ?? 0) >= top.score * 0.85;
  const primaryCategory = lowSignal || ambiguous ? "Interesting Stories" : top.category;

  return {
    primaryCategory,
    confidence: Number(confidence.toFixed(2)),
    confidenceBand: confidence >= 0.8 ? "high" : confidence >= 0.6 ? "medium" : "low",
    secondaryThemes: scored
      .filter((item) => item.category !== primaryCategory && (item.category === "Interesting Stories" ? item.score >= 6 : item.score >= Math.max(4, top.score * 0.4)))
      .slice(0, 2)
      .map((item) => item.category),
    reason: primaryCategory === "Interesting Stories"
      ? "No category has a sufficiently clear dominant signal."
      : "The dominant subject and intent signals outweigh adjacent category signals.",
    signals: top.signals.sort((a, b) => b.contribution - a.contribution).slice(0, 5),
    scores: Object.fromEntries(scored.map((item) => [item.category, item.score])),
  };
}
