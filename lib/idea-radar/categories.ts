export const IDEA_CATEGORY_DEFINITIONS = {
  Business: "Company strategy, markets, economics, operations, competitive moves, business models, organizational performance, or major business developments.",
  Leadership: "How leaders make decisions, build trust, set direction, manage change, develop people, or handle responsibility and power.",
  Entrepreneurship: "Starting, building, funding, validating, scaling, or operating startups and founder-led ventures; entrepreneurial risk and opportunity.",
  "AI & Technology": "AI, software, computing, digital products, research technology, technical breakthroughs, or technology adoption as the primary subject.",
  Career: "Jobs, hiring, workplace mobility, career choices, professional skills, employability, compensation, or career transitions.",
  Psychology: "Human cognition, behavior, biases, emotions, relationships, decision-making, experiments, or psychological research.",
  Productivity: "How people or teams organize work, focus, prioritize, manage time, workflows, or get more done effectively.",
  "Personal Growth": "Self-development, identity, resilience, confidence, learning, habits, discipline, or becoming more capable as an individual.",
  Motivation: "What drives or reduces effort, persistence, ambition, engagement, meaning, intrinsic/extrinsic motivation, goals, rewards, happiness, fulfillment, or sustained action.",
  Marketing: "Customer acquisition, positioning, branding, content, demand generation, advertising, audience behavior, or go-to-market communication.",
  Management: "Day-to-day management systems: delegation, feedback, performance, processes, meetings, team execution, and resource allocation.",
  Innovation: "New products, new methods, scientific or commercial breakthroughs, experimentation, invention, or meaningful changes to how something is done.",
  "Interesting Stories": "A genuinely unusual, surprising, human, historical, or cultural story where no professional category clearly dominates.",
} as const;
export type IdeaCategory = keyof typeof IDEA_CATEGORY_DEFINITIONS;

type CategoryRule = {
  strong: string[];
  weak: string[];
  exclude: string[];
};

const CATEGORY_RULES: Record<IdeaCategory, CategoryRule> = {
  Business: {
    strong: ["business model", "operating model", "market share", "competitive advantage", "industry", "revenue", "profit", "acquisition", "merger", "earnings", "pricing", "supply chain", "economic growth", "company strategy"],
    weak: ["business", "market", "company", "economy", "strategy", "competition", "operations"],
    exclude: ["job search", "psychological", "therapy", "advertising campaign"],
  },
  Leadership: {
    strong: ["leadership", "leader", "ceo", "chief executive", "executive", "senior executive", "board", "board member", "boardroom", "director", "governance", "trust", "organizational culture", "decision making", "change management", "succession", "power", "vision", "leadership principles"],
    weak: ["culture", "decision", "manager", "team"],
    exclude: ["performance review", "project management", "customer acquisition"],
  },
  Entrepreneurship: {
    strong: ["startup", "founder", "entrepreneur", "venture capital", "funding round", "seed round", "series a", "series b", "bootstrapped", "founder led", "startup launch", "scale a startup"],
    weak: ["venture", "funding", "investor", "launch", "scale"],
    exclude: ["job", "employee", "advertising"],
  },
  "AI & Technology": {
    strong: ["artificial intelligence", "machine learning", "large language model", "generative ai", "ai agent", "robotics", "semiconductor", "chip", "quantum computing", "software architecture", "algorithm", "technical breakthrough", "computer science", "cryptography", "encryption", "cybersecurity", "data center"],
    weak: ["ai", "software", "technology", "robot", "computing", "algorithm", "chip", "cloud"],
    exclude: ["ai marketing", "marketing automation", "ai job search", "ai hiring"],
  },
  Career: {
    strong: ["job market", "hiring", "layoffs", "salary", "compensation", "career transition", "career change", "job search", "employment", "professional skills", "workplace mobility", "recruitment"],
    weak: ["career", "job", "jobs", "employee", "workplace", "skills", "profession", "promotion"],
    exclude: ["customer", "advertising campaign", "team management"],
  },
  Psychology: {
    strong: ["psychology", "psychological study", "cognitive bias", "human behavior", "human behaviour", "behavioral experiment", "behavioral science", "cognitive science", "memory", "attention", "personality", "emotion", "social psychology", "decision making", "mental health"],
    weak: ["behavior", "behaviour", "bias", "cognitive", "emotion", "brain", "memory", "attention", "personality", "stress", "experiment"],
    exclude: ["business strategy", "marketing strategy", "performance management"],
  },
  Productivity: {
    strong: ["productivity", "time management", "deep work", "workflow", "workload", "task management", "focus", "prioritization", "meeting overload", "work automation"],
    weak: ["focus", "workflow", "prioritize", "efficiency", "distraction", "task", "meeting", "automation"],
    exclude: ["factory automation", "marketing automation", "software automation"],
  },
  "Personal Growth": {
    strong: ["personal growth", "self improvement", "self-development", "self awareness", "resilience", "confidence", "identity", "habit formation", "discipline", "lifelong learning"],
    weak: ["mindset", "learning", "habits", "discipline", "resilience", "confidence", "identity", "well-being"],
    exclude: ["employee training", "product training"],
  },
  Motivation: {
    strong: ["motivation", "intrinsic motivation", "extrinsic motivation", "employee engagement", "persistence", "reward system", "goal pursuit", "willingness to act", "effort", "ambition", "meaning and purpose"],
    weak: ["motivated", "engagement", "purpose", "meaning", "drive", "persistence", "ambition", "incentive", "goal", "reward", "effort", "determination", "fulfillment"],
    exclude: ["marketing incentive", "sales incentive", "employee compensation"],
  },
  Marketing: {
    strong: ["marketing", "advertising", "brand strategy", "branding", "customer acquisition", "content marketing", "demand generation", "go-to-market", "positioning", "campaign", "consumer behavior", "audience growth"],
    weak: ["brand", "content", "advertising", "campaign", "audience", "seo", "customer acquisition", "positioning", "social media", "demand"],
    exclude: ["job market", "market share", "financial market", "labor market"],
  },
  Management: {
    strong: ["management", "people management", "performance management", "delegation", "feedback", "one-on-one", "performance review", "team execution", "accountability", "resource allocation", "project management"],
    weak: ["manager", "management", "delegation", "feedback", "performance", "team", "process", "execution", "accountability"],
    exclude: ["senior leadership", "ceo", "customer acquisition"],
  },
  Innovation: {
    strong: ["innovation", "innovative", "invention", "prototype", "new method", "new approach", "scientific breakthrough", "commercial breakthrough", "experimental technology", "novel technology", "discovery"],
    weak: ["innovation", "breakthrough", "invention", "prototype", "experiment", "discovery", "novel"],
    exclude: ["routine product launch", "marketing campaign"],
  },
  "Interesting Stories": {
    strong: ["unexpected", "unusual", "surprising", "human interest", "mystery", "quirky", "remarkable", "historical discovery", "cultural phenomenon"],
    weak: ["unexpected", "unusual", "surprising", "history", "culture", "mystery", "quirky", "remarkable"],
    exclude: [],
  },
};

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function hasPhrase(text: string, phrase: string) {
  const normalized = normalize(phrase);
  return new RegExp(`(?:^| )${normalized.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}(?: |$)`).test(text);
}

function countMatches(text: string, terms: string[]) {
  return terms.reduce((score, term) => score + (hasPhrase(text, term) ? 1 : 0), 0);
}

export function rankCategoryCandidates(input: { title: string; summary: string; sourceCategory?: string | null }) {
  const title = normalize(input.title);
  const summary = normalize(input.summary);
  const text = `${title} ${summary}`.trim();
  const source = (input.sourceCategory || "") as IdeaCategory;

  const ranked = (Object.keys(IDEA_CATEGORY_DEFINITIONS) as IdeaCategory[])
    .map((category) => {
      const rule = CATEGORY_RULES[category];
      const strongTitle = countMatches(title, rule.strong);
      const strongSummary = countMatches(summary, rule.strong);
      const weakTitle = countMatches(title, rule.weak);
      const weakSummary = countMatches(summary, rule.weak);
      const exclusions = countMatches(text, rule.exclude);
      const sourcePrior = source === category ? 1.5 : 0;
      const titleSignal = strongTitle * 7 + weakTitle * 2;
      const summarySignal = strongSummary * 4 + weakSummary;
      const exclusionPenalty = exclusions * 5;
      const contentScore = Math.max(0, titleSignal + summarySignal - exclusionPenalty);
      return {
        category,
        score: contentScore + sourcePrior,
        contentScore,
        sourceFallback: false,
        signals: { strongTitle, strongSummary, weakTitle, weakSummary, exclusions },
      };
    })
    .sort((a, b) => b.score - a.score);

  const strongestContent = Math.max(...ranked.map((item) => item.contentScore));
  if (source === "Interesting Stories" && strongestContent < 5) {
    const sourceIndex = ranked.findIndex((item) => item.category === source);
    if (sourceIndex >= 0) {
      const [sourceItem] = ranked.splice(sourceIndex, 1);
      ranked.unshift({ ...sourceItem, score: Math.max(sourceItem.score, 5), sourceFallback: true });
    }
  }

  return ranked.slice(0, 6);
}
export function normalizeIdeaCategory(value: string, fallback: string): IdeaCategory {
  const categories = Object.keys(IDEA_CATEGORY_DEFINITIONS) as IdeaCategory[];
  return categories.includes(value as IdeaCategory)
    ? value as IdeaCategory
    : categories.includes(fallback as IdeaCategory)
      ? fallback as IdeaCategory
      : "Interesting Stories";
}

export const IDEA_CATEGORIES = Object.keys(IDEA_CATEGORY_DEFINITIONS) as IdeaCategory[];
