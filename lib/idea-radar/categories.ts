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
    strong: ["business model", "operating model", "market share", "competitive advantage", "industry", "revenue", "profit", "acquisition", "merger", "earnings", "pricing", "supply chain", "economic growth", "company strategy", "cash optimization", "cash flow", "financial health", "financial stress", "capital allocation", "capital investment", "industrial companies", "manufacturers", "industry outlook", "consumer demand", "market demand", "cost pressure", "profit margin", "stock price", "shares", "investor", "central bank", "interest rate", "tariff", "regulation", "inflation", "oil price", "fuel price", "automotive", "car launch", "vehicle launch", "new model", "digital payment", "digital payments", "payment adoption", "consumer payments", "fintech", "financial inclusion", "digital economy"],
    weak: ["business", "market", "company", "economy", "strategy", "competition", "operations"],
    exclude: ["job search", "psychological", "therapy", "advertising campaign"],
  },
  Leadership: {
    strong: ["leadership", "leadership team", "executive leadership", "board governance", "boardroom", "governance", "organizational culture", "organizational leadership", "leadership decision", "change management", "succession", "leadership principles", "trust in leaders", "leadership transition"],
    weak: ["culture", "leadership decision", "decision", "manager", "team"],
    exclude: ["performance review", "project management", "customer acquisition"],
  },
  Entrepreneurship: {
    strong: ["startup", "founder", "entrepreneur", "venture capital", "funding round", "seed round", "series a", "series b", "bootstrapped", "founder led", "startup launch", "scale a startup"],
    weak: ["venture", "funding", "investor", "launch", "scale"],
    exclude: ["job", "employee", "advertising"],
  },
  "AI & Technology": {
    strong: ["artificial intelligence", "ai-assisted", "ai assisted", "fact-checking technology", "machine learning", "large language model", "generative ai", "ai agent", "ai model", "ai system", "ai research", "robotics", "semiconductor", "chip", "quantum computing", "software architecture", "algorithm", "technical breakthrough", "computer science", "cryptography", "encryption", "cybersecurity", "data center"],
    weak: ["ai", "software", "technology", "robot", "computing", "algorithm", "chip", "cloud"],
    exclude: ["ai marketing", "marketing automation", "ai job search", "ai hiring", "fund ai", "funding ai", "ai investment", "ai investments", "ai campaign", "ai advertising", "political campaign"],
  },
  Career: {
    strong: ["job market", "hiring", "layoffs", "salary", "compensation", "career transition", "career change", "job search", "employment", "professional skills", "workplace mobility", "recruitment", "recruitment exam", "government recruitment", "job notification", "exam notification"],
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
    strong: ["marketing", "advertising", "brand strategy", "branding", "customer acquisition", "content marketing", "demand generation", "go-to-market", "positioning", "campaign", "consumer behavior", "audience growth", "supporter engagement", "donor acquisition", "donor engagement", "volunteer engagement", "campaign engagement"],
    weak: ["brand", "content", "advertising", "campaign", "audience", "seo", "customer acquisition", "positioning", "social media", "demand"],
    exclude: ["job market", "market share", "financial market", "labor market"],
  },
  Management: {
    strong: ["management", "people management", "performance management", "delegation", "feedback", "one-on-one", "performance review", "team execution", "accountability", "resource allocation", "project management"],
    weak: ["manager", "management", "delegation", "feedback", "performance", "team", "process", "execution", "accountability"],
    exclude: ["senior leadership", "ceo", "customer acquisition"],
  },
  Innovation: {
    strong: ["innovation", "innovative", "invention", "prototype", "new scientific method", "new technical approach", "scientific breakthrough", "commercial breakthrough", "experimental technology", "novel technology"],
    weak: ["innovation", "breakthrough", "invention", "prototype", "experiment", "novel"],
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
      const sourcePrior = source === category ? 0.75 : 0;
      const titleSignal = strongTitle * 8 + weakTitle * 1;
      const summarySignal = strongSummary * 5 + weakSummary * 0.75;
      const exclusionPenalty = exclusions * 7;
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
  if (strongestContent < 3) {
    const fallbackIndex = ranked.findIndex((item) => item.category === "Interesting Stories");
    if (fallbackIndex >= 0) {
      const [fallbackItem] = ranked.splice(fallbackIndex, 1);
      ranked.unshift({ ...fallbackItem, score: 3, contentScore: 3, sourceFallback: true });
    }
  } else if (source === "Interesting Stories" && strongestContent < 5) {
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