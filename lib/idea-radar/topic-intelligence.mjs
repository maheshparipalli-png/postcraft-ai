import { classifyIdea } from "./category-intelligence.mjs";

export const TOPIC_DEFINITIONS = [
  { id:"ai-coding-agents", name:"AI Coding Agents", aliases:["autonomous agents","ai agents","coding agents","software engineering agents","ai coding","agentic coding","agentic software","ai software engineering","code generation","coding automation"], category:"Innovation" },
  { id:"ai-productivity", name:"AI Productivity", aliases:["ai productivity","ai improves productivity","ai productivity gains","copilot productivity","automation productivity","productivity gains","reduce repetitive work","ai assistants","productivity","productive","efficiency","work efficiency","workplace automation","ai-assisted work","ai enabled work","ai modernization","ai-assisted fact-checking","ai-enabled work","automate repetitive work","compute allocation"], category:"Productivity" },
  { id:"ai-workforce", name:"AI and the Workforce", aliases:["ai jobs","ai workforce","ai reshaping jobs","automation jobs","ai job market","jobs face disruption","future of work","workforce automation","entry level jobs","entry-level jobs","employment","workers","workforce","skills and pathways","future jobs","job roles","jobs and skills","early-career workers","early career workers","roles and skills"], category:"Career" },
  { id:"ai-business-products", name:"AI Business Products", aliases:["ai product","ai products","ai platform","ai startup","generative ai product","ai solution","ai solutions","ai service","ai services","enterprise ai","ai offering","product launch","ai business","business with ai","ai investments","ai investment","ai economics","ai asset","tools compare"], category:"Entrepreneurship" },
  { id:"startup-funding", name:"Startup Funding", aliases:["startup funding","fundraising","seed funding","seed round","series a","series b","venture capital","raised funding","raises funding","funding round","capital raise","investment round"], category:"Entrepreneurship" },
  { id:"product-market-fit", name:"Product-Market Fit", aliases:["product market fit","customer discovery","customer validation","finding product market fit","validate demand","market validation","customer problem","customer value","test an idea","test ideas","product idea","founder-market fit","product assumptions","experiments","small experiments","test assumptions","big assumptions"], category:"Entrepreneurship" },
  { id:"business-models", name:"Business Models", aliases:["business model","business models","revenue model","monetization strategy","monetization","revenue strategy","how the business makes money","business economics"], category:"Entrepreneurship" },
  { id:"leadership-under-uncertainty", name:"Leadership Under Uncertainty", aliases:["leading through uncertainty","leadership under uncertainty","strategic decisions","decision making","executive decisions","leadership","leaders","leader","strategic leadership","executive leadership","leaders need","leaders solving","authority and influence","tolerate uncertainty","better questions","turning ai into growth","leaders turning ai into growth","chief executive","business head","ceo outlook","ai readiness"], category:"Leadership" },
  { id:"organizational-change", name:"Organizational Change", aliases:["organizational change","organization change","change management","resistance to change","operating model","operating model change","transformation","business transformation","organizational transformation","agentic supply chain","change the organization","change how the company operates","research partnership"], category:"Management" },
  { id:"team-performance", name:"Team Performance", aliases:["team performance","team effectiveness","employee performance","performance management","team management","team execution","team productivity","feedback systems","manager feedback","delegation","feedback"], category:"Management" },
  { id:"workflows-and-processes", name:"Workflows and Processes", aliases:["workflows","workflow","operating processes","operational efficiency","process design","standardize workflows","operating process","operating system","systems and processes","everyday systems","management system","decision clarity","clarity is a management skill","reduce tasks","simple systems","supply chain optimization","decision clarity","meetings"], category:"Management" },
  { id:"career-skills", name:"Career Skills", aliases:["career skills","professional skills","workplace skills","employability","skills employers want","reskilling","career","in exile","career game","career ladder","job skills","workplace capability","future skills","skills should employees learn","skills employees learn","skills employers need"], category:"Career" },
  { id:"hiring-and-job-market", name:"Hiring and the Job Market", aliases:["hiring","hiring managers","job market","employment market","layoffs","job market","employment conditions","job cuts","cuts jobs","hiring conditions","job openings","recruiting","recruitment"], category:"Career" },
  { id:"cognitive-bias", name:"Cognitive Bias", aliases:["cognitive bias","decision bias","biases","mental shortcuts","first impressions","cognitive","judgment","judgement","decision making bias"], category:"Psychology" },
  { id:"memory-and-learning", name:"Memory and Learning", aliases:["memory formation","memory","remember","learning","encode and retrieve","information retention","learn","learning from","learn from ai","what we learn","memory system","remembering"], category:"Psychology" },
  { id:"behavior-change", name:"Behavior Change", aliases:["behavior change","human behavior","resist change","resistance","habit formation","changing behavior","behavior","behaviour","why people","people respond","respond to change","change behavior"], category:"Psychology" },
  { id:"deep-work-and-focus", name:"Deep Work and Focus", aliases:["deep work","focused work","focus","attention","context switching","distraction","concentration","concentrate","protect focused time","focused time","busy work","making progress"], category:"Productivity" },
  { id:"time-and-task-management", name:"Time and Task Management", aliases:["time management","task management","prioritization","getting things done","task planning","managing time","prioritize tasks","protect focused time","reduce tasks","manage time","manage tasks","task list","task load","doing too much"], category:"Productivity" },
  { id:"habits-and-self-development", name:"Habits and Self-Development", aliases:["personal growth","self development","self-development","self awareness","self-awareness","personal development","habits","mindset","self improvement","personal change","meaningful goals","progress","own progress","habit tracker","habit scorecard","journaling","atomic habits","creativity"], category:"Personal Growth" },
  { id:"resilience-and-confidence", name:"Resilience and Confidence", aliases:["resilience","confidence","recover after failure","bounce back","self confidence","setbacks","failure","recover","adaptation","overcome failure","after failure"], category:"Personal Growth" },
  { id:"motivation-and-action", name:"Motivation and Action", aliases:["motivation","take action","action creates motivation","determination","persistence","refused to quit","never give up","starting is harder","keep going","momentum","discipline","purpose","effort","starting"], category:"Motivation" },
  { id:"brand-positioning", name:"Brand Positioning", aliases:["brand positioning","positioning","brand strategy","branding","brand awareness","repositioned","repositioning","market positioning","brand identity","customer-first"], category:"Marketing" },
  { id:"content-and-customer-acquisition", name:"Content and Customer Acquisition", aliases:["content marketing","customer acquisition","growth marketing","conversion","lead generation","customer growth","acquire customers","attract customers","customer demand","marketing growth","content strategy","aeo","thought leadership","data thought leadership","answer engine optimization","ai visibility","ai search","thought leadership","data thought leadership","answer engine optimization","ai visibility","ai search"], category:"Marketing" },
  { id:"advertising-and-campaigns", name:"Advertising and Campaigns", aliases:["advertising","ad campaign","marketing campaign","campaign","creative campaign","messaging","audience response","viral campaign","campaign becomes","cultural moment"], category:"Marketing" },
  { id:"scientific-breakthroughs", name:"Scientific Breakthroughs", aliases:["scientific breakthrough","research breakthrough","scientific discovery","breakthrough","scientists discover","researchers discover","major discovery","new finding","research finds","scientists find","math problem","super el niño"], category:"Innovation" },
  { id:"new-technologies", name:"Emerging Technologies", aliases:["new technology","novel technology","innovative technology","new method","prototype","invention","technology","technology changes","technology innovation","water awards","water beauty","digital payment","defense manufacturing","fashion industry","frontier model","open-weight ai model","physical ai","robotics","foundation model"], category:"Innovation" },
  { id:"health-and-aging-research", name:"Health and Aging Research", aliases:["aging research","aging","memory in aging","dementia","disease treatment","experimental treatment","depression treatment","brain health","health research","medical research","treatment","clinical research","aging-related","adhd","anxiety","psilocybin","depression","gene therapy","genetic diseases","pathology","small molecules","brain aging","radiology"], category:"Innovation" },
  { id:"cybersecurity-and-cryptography", name:"Cybersecurity and Cryptography", aliases:["cybersecurity","cyber security","cyber defense","cyber-test","cryptography","quantum-resistant","quantum resistant","encryption","security","secure networks","network security","cyber threats","cyber detection","cyber defense","quantum attacks"], category:"Innovation" },
  { id:"economic-competitiveness", name:"Economic Competitiveness", aliases:["economic competitiveness","economic leadership","regional economy","economic growth","business competitiveness","industrial competitiveness","economic growth","competitiveness","growth economy","regional growth","economic growth","next era of growth","permitting bill","trade and investment","industrial growth","economic dynamism"], category:"Entrepreneurship" },
  { id:"cultural-phenomena", name:"Cultural Phenomena", aliases:["cultural phenomenon","cultural phenomena","viral phenomenon","cultural moment","human interest","widely discussed","social media users","public reaction","cultural conversation"], category:"Interesting Stories" },
  { id:"historical-curiosities", name:"Historical Curiosities", aliases:["forgotten invention","overlooked invention","historical curiosity","strange history","old archive","history","historical","forgotten history","mystery of","from the past"], category:"Interesting Stories" },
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

const GENERIC_ALIAS_PENALTIES = new Map([
  ["focus", 0.15],
  ["leader", 0.2],
  ["leaders", 0.2],
  ["effort", 0.15],
  ["technology", 0.2],
]);

function aliasWeight(alias) {
  return GENERIC_ALIAS_PENALTIES.get(alias) ?? 1;
}

function scoreTopic(text, topic, weight = 1) {
  if (topic.id === "new-technologies" && text.includes("research system") && !/(?:new technology|novel technology|innovative technology|prototype|invention|technology innovation|digital payment|defense manufacturing|climate tech)/.test(text)) {
    return { score: 0, specificSignalCount: 0, signals: [] };
  }
  const signals = [];
  let score = 0;
  let specificSignalCount = 0;
  for (const alias of topic.aliases) {
    const hits = countRelevantOccurrences(text, alias);
    if (!hits) continue;
    const baseContribution = Math.min(hits, 3) * (alias.includes(" ") ? 3 : 2);
    const contribution = baseContribution * aliasWeight(alias);
    score += contribution * weight;
    if (aliasWeight(alias) >= 0.75) specificSignalCount += 1;
    signals.push({ alias, contribution: Number(contribution.toFixed(2)) });
  }
  return {
    score,
    specificSignalCount,
    signals: signals.sort((a,b)=>b.contribution-a.contribution).slice(0,4),
  };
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

export function decideTopicDisposition({ primaryTopic, confidence, category }) {
  if (primaryTopic && confidence >= 0.6) {
    return {
      decision: "ASSIGNED",
      label: "Canonical Topic",
      reason: confidence >= 0.8
        ? "Strong enough evidence to use this topic for trend intelligence."
        : "Sufficient evidence to use this topic, with some ambiguity retained.",
    };
  }
  if (primaryTopic) {
    return {
      decision: "REVIEW",
      label: "Needs Review",
      reason: "A topic candidate exists, but confidence is too low for automatic trend attribution.",
    };
  }
  if (category === "Interesting Stories") {
    return {
      decision: "GENERAL_INTEREST",
      label: "General Interest",
      reason: "The story is interesting but does not have enough evidence for a canonical topic.",
    };
  }
  return {
    decision: "UNKNOWN",
    label: "Unknown Topic",
    reason: "The story has category context but not enough evidence for a canonical topic.",
  };
}

export function classifyTopics(input) {
  const title = normalize(input.title);
  const text = normalize([input.title, input.description, input.insight].filter(Boolean).join(" "));
  const category = classifyIdea(input);
  const scored = TOPIC_DEFINITIONS
    .map((topic) => {
      const bodyScore = scoreTopic(text, topic);
      const titleScore = title ? scoreTopic(title, topic, 2) : { score: 0, signals: [], specificSignalCount: 0 };
      const rawScore = bodyScore.score + titleScore.score;
      const specificSignalCount = bodyScore.specificSignalCount + titleScore.specificSignalCount;
      const score = rawScore;
      const signals = [...titleScore.signals.map((signal) => ({ ...signal, title: true })), ...bodyScore.signals]
        .sort((a, b) => b.contribution - a.contribution)
        .slice(0, 4);
      return { ...topic, score, specificSignalCount, signals };
    })
    .filter((topic) => topic.score > 0)
    .sort((a,b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const minimumScore = 1.5;
  if (!top || top.score < minimumScore || (top.specificSignalCount === 0 && top.score < 3)) {
    return {
      primaryTopic: null,
      primaryTopicName: null,
      confidence: 0.2,
      confidenceBand: "low",
      category: category.primaryCategory,
      topics: [],
      topicCount: 0,
      decision: decideTopicDisposition({ primaryTopic: null, confidence: 0.2, category: category.primaryCategory }),
      reason: "No canonical topic has enough specific evidence in the story text.",
    };
  }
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
    decision: decideTopicDisposition({ primaryTopic: top ? top.id : null, confidence, category: category.primaryCategory }),
    reason: top
      ? "The strongest specific subject signals identify the canonical topic; generic keyword matches are down-weighted."
      : "No canonical topic has enough evidence in the story text.",
  };
}

export function getTopicDefinition(topicId) {
  return TOPIC_MAP.get(topicId) ?? null;
}
