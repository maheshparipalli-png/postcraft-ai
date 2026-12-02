import { classifyIdea } from "./category-intelligence.mjs";

export const TOPIC_DEFINITIONS = [
  { id:"ai-coding-agents", name:"AI Coding Agents", aliases:["autonomous agents","ai agents","coding agents","software engineering agents","ai coding","agentic coding"], category:"Innovation" },
  { id:"ai-productivity", name:"AI Productivity", aliases:["ai productivity","ai improves productivity","ai productivity gains","copilot productivity","automation productivity"], category:"Productivity" },
  { id:"ai-workforce", name:"AI and the Workforce", aliases:["ai jobs","ai workforce","ai reshaping jobs","automation jobs","future of work","workforce automation","entry level jobs"], category:"Career" },
  { id:"ai-business-products", name:"AI Business Products", aliases:["ai product","ai products","ai platform","ai startup","generative ai product"], category:"Entrepreneurship" },
  { id:"startup-funding", name:"Startup Funding", aliases:["startup funding","fundraising","seed funding","seed round","series a","series b","venture capital"], category:"Entrepreneurship" },
  { id:"product-market-fit", name:"Product-Market Fit", aliases:["product market fit","customer discovery","customer validation","finding product market fit"], category:"Entrepreneurship" },
  { id:"business-models", name:"Business Models", aliases:["business model","business models","revenue model","monetization strategy"], category:"Entrepreneurship" },
  { id:"leadership-under-uncertainty", name:"Leadership Under Uncertainty", aliases:["leading through uncertainty","leadership under uncertainty","strategic decisions","decision making","executive decisions"], category:"Leadership" },
  { id:"organizational-change", name:"Organizational Change", aliases:["organizational change","organization change","change management","resistance to change","operating model"], category:"Management" },
  { id:"team-performance", name:"Team Performance", aliases:["team performance","team effectiveness","employee performance","performance management","team management"], category:"Management" },
  { id:"workflows-and-processes", name:"Workflows and Processes", aliases:["workflows","workflow","operating processes","operational efficiency","process design","standardize workflows"], category:"Management" },
  { id:"career-skills", name:"Career Skills", aliases:["career skills","professional skills","workplace skills","employability","skills employers want","reskilling"], category:"Career" },
  { id:"hiring-and-job-market", name:"Hiring and the Job Market", aliases:["hiring","hiring managers","job market","employment market","layoffs","job market"], category:"Career" },
  { id:"cognitive-bias", name:"Cognitive Bias", aliases:["cognitive bias","decision bias","biases","mental shortcuts","first impressions"], category:"Psychology" },
  { id:"memory-and-learning", name:"Memory and Learning", aliases:["memory formation","memory","remember","learning","encode and retrieve","information retention"], category:"Psychology" },
  { id:"behavior-change", name:"Behavior Change", aliases:["behavior change","human behavior","resist change","resistance","habit formation","changing behavior"], category:"Psychology" },
  { id:"deep-work-and-focus", name:"Deep Work and Focus", aliases:["deep work","focused work","focus","attention","context switching","distraction"], category:"Productivity" },
  { id:"time-and-task-management", name:"Time and Task Management", aliases:["time management","task management","prioritization","getting things done","task planning"], category:"Productivity" },
  { id:"habits-and-self-development", name:"Habits and Self-Development", aliases:["personal growth","self development","self-development","self awareness","self-awareness","personal development","habits"], category:"Personal Growth" },
  { id:"resilience-and-confidence", name:"Resilience and Confidence", aliases:["resilience","confidence","recover after failure","bounce back","self confidence"], category:"Personal Growth" },
  { id:"motivation-and-action", name:"Motivation and Action", aliases:["motivation","take action","action creates motivation","determination","persistence","refused to quit","never give up"], category:"Motivation" },
  { id:"brand-positioning", name:"Brand Positioning", aliases:["brand positioning","positioning","brand strategy","branding","brand awareness"], category:"Marketing" },
  { id:"content-and-customer-acquisition", name:"Content and Customer Acquisition", aliases:["content marketing","customer acquisition","growth marketing","conversion","lead generation"], category:"Marketing" },
  { id:"advertising-and-campaigns", name:"Advertising and Campaigns", aliases:["advertising","ad campaign","marketing campaign","campaign","creative campaign","messaging"], category:"Marketing" },
  { id:"scientific-breakthroughs", name:"Scientific Breakthroughs", aliases:["scientific breakthrough","research breakthrough","scientific discovery","breakthrough"], category:"Innovation" },
  { id:"new-technologies", name:"Emerging Technologies", aliases:["new technology","novel technology","innovative technology","new method","prototype","invention"], category:"Innovation" },
  { id:"health-and-aging-research", name:"Health and Aging Research", aliases:["aging research","aging","memory in aging","dementia","disease treatment","experimental treatment"], category:"Innovation" },
  { id:"cybersecurity-and-cryptography", name:"Cybersecurity and Cryptography", aliases:["cybersecurity","cyber security","cryptography","quantum-resistant","quantum resistant","encryption"], category:"Innovation" },
  { id:"economic-competitiveness", name:"Economic Competitiveness", aliases:["economic competitiveness","economic leadership","regional economy","economic growth","business competitiveness"], category:"Entrepreneurship" },
  { id:"cultural-phenomena", name:"Cultural Phenomena", aliases:["cultural phenomenon","cultural phenomena","viral phenomenon","cultural moment","human interest"], category:"Interesting Stories" },
  { id:"historical-curiosities", name:"Historical Curiosities", aliases:["forgotten invention","overlooked invention","historical curiosity","strange history","old archive"], category:"Interesting Stories" },
];

const TOPIC_MAP = new Map(TOPIC_DEFINITIONS.map((topic) => [topic.id, topic]));

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function countRelevantOccurrences(text, phrase) {
  let count = 0;
  let from = 0;
  while (true) {
    const index = text.indexOf(phrase, from);
    if (index === -1) return count;
    const context = text.slice(Math.max(0, index - 42), index);
    const negated = /(?:no|not|without|lack(?:s|ing)?|none)\s+(?:strong\s+)?(?:an?\s+)?(?:[a-z-]+\s+){0,3}$/.test(context);
    if (!negated) count += 1;
    from = index + phrase.length;
  }
}

function scoreTopic(text, topic) {
  const signals = [];
  let score = 0;
  for (const alias of topic.aliases) {
    const hits = countRelevantOccurrences(text, alias);
    if (!hits) continue;
    const contribution = Math.min(hits, 3) * (alias.includes(" ") ? 3 : 2);
    score += contribution;
    signals.push({ alias, contribution });
  }
  return { score, signals: signals.sort((a,b)=>b.contribution-a.contribution).slice(0,4) };
}

export function normalizeTopic(value) {
  const text = normalize(value);
  for (const topic of TOPIC_DEFINITIONS) {
    if (text === normalize(topic.id) || text === normalize(topic.name) || topic.aliases.some((alias) => text === normalize(alias))) {
      return topic.id;
    }
  }
  return null;
}

export function classifyTopics(input) {
  const text = normalize([input.title, input.description, input.insight].filter(Boolean).join(" "));
  const category = classifyIdea(input);
  const scored = TOPIC_DEFINITIONS
    .map((topic) => ({ ...topic, ...scoreTopic(text, topic) }))
    .filter((topic) => topic.score > 0)
    .sort((a,b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const total = scored.reduce((sum,item)=>sum+item.score,0);
  const margin = top ? top.score - (second?.score ?? 0) : 0;
  const normalizedTop = total ? top.score / total : 0;
  const confidence = top ? Math.min(0.99, Math.max(0.2, normalizedTop * 0.72 + Math.min(0.28, margin / 18))) : 0.2;

  const topics = scored.slice(0,3).map((topic) => ({
    id: topic.id,
    name: topic.name,
    category: topic.category,
    score: topic.score,
    confidence: Number(Math.min(0.99, Math.max(0.2, topic.score / Math.max(top.score || 1, 1))).toFixed(2)),
    signals: topic.signals,
  }));

  return {
    primaryTopic: top ? top.id : null,
    primaryTopicName: top?.name ?? null,
    confidence: Number(confidence.toFixed(2)),
    confidenceBand: confidence >= 0.8 ? "high" : confidence >= 0.6 ? "medium" : "low",
    category: category.primaryCategory,
    topics,
    topicCount: topics.length,
    reason: top
      ? "The strongest repeated subject signals identify the canonical topic; adjacent topic signals are retained for overlap."
      : "No canonical topic has enough evidence in the story text.",
  };
}

export function getTopicDefinition(topicId) {
  return TOPIC_MAP.get(topicId) ?? null;
}
