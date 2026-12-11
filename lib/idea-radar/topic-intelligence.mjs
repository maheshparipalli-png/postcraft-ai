import { classifyIdea } from "./category-intelligence.mjs";

export const TOPIC_DEFINITIONS = [
  { id:"ai-coding-agents", name:"AI Coding Agents", aliases:["autonomous agents","ai agents","coding agents","software engineering agents","ai coding","agentic coding","agentic software","ai software engineering","code generation","coding automation"], category:"Innovation" },
  { id:"ai-productivity", name:"AI Productivity", aliases:["ai productivity","ai improves productivity","ai productivity gains","copilot productivity","automation productivity","productivity gains","reduce repetitive work","ai assistants","productivity","productive","efficiency","work efficiency","workplace automation","ai-assisted work","ai enabled work","ai modernization","ai-assisted fact-checking","ai-enabled work","automate repetitive work","compute allocation"], category:"Productivity" },
  { id:"ai-workforce", name:"AI and the Workforce", aliases:["ai jobs","ai workforce","ai reshaping jobs","ai could reshape","ai takes priority","automation jobs","ai job market","jobs face disruption","future of work","workforce automation","entry level jobs","entry-level jobs","employment","workers","workforce","skills and pathways","future jobs","job roles","jobs and skills","early-career workers","early career workers","roles and skills"], category:"Career" },
  { id:"ai-business-products", name:"AI Business Products", aliases:["ai product","ai products","ai platform","ai startup","generative ai product","ai solution","ai solutions","ai service","ai services","enterprise ai","ai offering","product launch","ai business","business with ai","ai investments","ai investment","ai economics","ai asset","ai costs","model choice","tools compare"], category:"Entrepreneurship" },
  { id:"startup-funding", name:"Startup Funding", aliases:["startup funding","fundraising","seed funding","seed round","series a","series b","venture capital","raised funding","raises funding","funding round","capital raise","investment round"], category:"Entrepreneurship" },
  { id:"product-market-fit", name:"Product-Market Fit", aliases:["product market fit","customer discovery","customer validation","finding product market fit","validate demand","market validation","customer problem","customer value","test an idea","test ideas","product idea","founder-market fit","product assumptions","experiments","small experiments","test assumptions","big assumptions"], category:"Entrepreneurship" },
  { id:"business-models", name:"Business Models", aliases:["business model","business models","revenue model","monetization strategy","monetization","revenue strategy","how the business makes money","business economics"], category:"Entrepreneurship" },
  { id:"leadership-under-uncertainty", name:"Leadership Under Uncertainty", aliases:["leading through uncertainty","leadership under uncertainty","strategic decisions","decision making","executive decisions","leadership","leaders","leader","strategic leadership","executive leadership","leaders need","leaders solving","authority and influence","tolerate uncertainty","better questions","turning ai into growth","leaders turning ai into growth","chief executive","business head","ceo outlook","ai readiness"], category:"Leadership" },
  { id:"organizational-change", name:"Organizational Change", aliases:["organizational change","organization change","change management","resistance to change","operating model","operating model change","transformation","business transformation","organizational transformation","agentic supply chain","change the organization","change how the company operates","research partnership"], category:"Management" },
  { id:"team-performance", name:"Team Performance", aliases:["team performance","team effectiveness","employee performance","performance management","team management","team execution","team productivity","feedback systems","manager feedback","delegation","feedback"], category:"Management" },
  { id:"workflows-and-processes", name:"Workflows and Processes", aliases:["workflows","workflow","operating processes","operational efficiency","process design","standardize workflows","operating process","operating system","systems and processes","everyday systems","management system","decision clarity","clarity is a management skill","reduce tasks","simple systems","supply chain optimization","claims processing","end-to-end claims processing","automated claims processing","insurance automation","decision clarity","meetings"], category:"Management" },
  { id:"career-skills", name:"Career Skills", aliases:["career skills","professional skills","workplace skills","employability","skills employers want","what employers want","ai skills","reskilling","career","career game","career ladder","job skills","workplace capability","future skills","skills should employees learn","skills employees learn","skills employers need","skills and pathways","future jobs"], category:"Career" },
  { id:"hiring-and-job-market", name:"Hiring and the Job Market", aliases:["hiring","hiring managers","job market","employment market","layoffs","job market","employment conditions","job cuts","cuts jobs","cuts more jobs","cut roles","jobs take a hit","hiring conditions","job openings","recruiting","recruitment"], category:"Career" },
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
  { id:"health-and-aging-research", name:"Health and Aging Research", aliases:["aging research","aging","memory in aging","dementia","disease treatment","experimental treatment","depression treatment","brain health","health research","medical research","treatment","clinical research","aging-related","adhd","anxiety","psilocybin","depression","gene therapy","genetic diseases","pathology","small molecules","brain aging","radiology","drug discovery","pharmaceutical research","pharma industry","drug industry","drug development","pharmaceutical industry"], category:"Innovation" },
  { id:"cybersecurity-and-cryptography", name:"Cybersecurity and Cryptography", aliases:["cybersecurity","cyber security","cyber defense","cyber-test","cryptography","quantum-resistant","quantum resistant","encryption","security","securing the enterprise","enterprise security","ai detection and response","secure networks","network security","cyber threats","cyber detection","cyber defense","quantum attacks","permissions"], category:"Innovation" },
  { id:"economic-competitiveness", name:"Economic Competitiveness", aliases:["economic competitiveness","economic leadership","regional economy","economic growth","business competitiveness","industrial competitiveness","economic growth","competitiveness","growth economy","regional growth","economic growth","next era of growth","permitting bill","trade and investment","industrial growth","economic dynamism"], category:"Entrepreneurship" },
  { id:"cultural-phenomena", name:"Cultural Phenomena", aliases:["cultural phenomenon","cultural phenomena","viral phenomenon","cultural moment","human interest","widely discussed","social media users","public reaction","cultural conversation"], category:"Interesting Stories" },
  { id:"historical-curiosities", name:"Historical Curiosities", aliases:["forgotten invention","overlooked invention","historical curiosity","strange history","old archive","history","historical","forgotten history","mystery of","from the past"], category:"Interesting Stories" },
  { id:"ai-hardware-and-semiconductors", name:"AI Hardware and Semiconductors", aliases:["ai hardware","ai chips","ai chip","semiconductor","semiconductors","gpu","gpus","accelerator chips","chip smuggling","ai processor","ai processors","chip export controls"], category:"Innovation" },
  { id:"ai-marketing-and-customer-experience", name:"AI Marketing and Customer Experience", aliases:["ai marketing","ai shopping","ai is changing the way consumers shop","customer experience","marketing transformation","marketing functions","campaign-centric marketing","cmo readiness","personalized shopping","consumer shopping"], category:"Marketing" },
  { id:"ai-drug-discovery", name:"AI in Drug Discovery and Pharmaceuticals", aliases:["drug discovery","pharmaceutical research","pharma industry","drug industry","drug development","ai drug discovery","ai in pharma","pharmaceutical industry"], category:"Innovation" },
  { id:"human-ai-collaboration", name:"Human-AI Collaboration", aliases:["human in the loop","human-ai collaboration","ai assistance","ai autonomy","ai authority","ai agent autonomy","human oversight of ai","human oversight","ai work modes","ai and human judgment","human judgment in ai","human judgment","purpose in the ai era","ai and purpose","human work in the ai era","human decision making with ai","people working with ai","ai changes human work","human role in ai","human agency in ai","ai","purpose","human work","judgment","judgement","people determine","purpose matters"], category:"Innovation" },
];


const TOPIC_GATES = {
  "ai-coding-agents": {
    requiredGroups: [
      ["ai agents","autonomous agents","coding agents","agentic coding","ai coding","ai software engineering"],
      ["software engineering","coding","code generation","software","programming"],
    ],
  },
  "ai-productivity": {
    requiredGroups: [
      ["artificial intelligence","ai ","ai-assisted","ai enabled","ai-enabled","copilot","automation"],
      ["productivity","productive","efficiency","repetitive work","work efficiency","workplace automation"],
    ],
    negative: ["productivity hack", "productivity tip"],
  },
  "ai-workforce": {
    requiredGroups: [
      ["ai ","artificial intelligence","automation"],
      ["jobs","job market","workforce","workers","employment","roles","skills","future of work","entry-level"],
    ],
  },
  "ai-business-products": {
    requiredGroups: [
      ["ai ","artificial intelligence","generative ai","enterprise ai"],
      ["product","platform","solution","service","startup","business","enterprise","offering","launch","ai economics","ai asset","ai costs","model choice"],
    ],
  },
  "startup-funding": {
    requiredGroups: [
      ["funding","fundraising","seed round","series a","series b","venture capital","capital raise","investment round"],
      ["startup","founder","venture","company","business"],
    ],
  },
  "product-market-fit": {
    alternatives: [
      [
        ["small experiments","experiments","test assumptions","big assumptions"],
        ["product","customer","market","demand","assumptions"],
      ],
      [
        ["customer discovery","customer validation","market validation","product market fit","validate demand"],
        ["startup","founder","product","customer","business model"],
      ],
    ],
  },
  "business-models": {
    requiredGroups: [
      ["business model","revenue model","monetization strategy","monetization","revenue strategy","how the business makes money","business economics"],
    ],
  },
  "leadership-under-uncertainty": {
    requiredGroups: [
      ["leadership","leader","leaders","executive","ceo","chief executive","business head","authority and influence"],
      ["uncertainty","strategic","strategy","decision","incomplete information","ai readiness","turning ai into growth","leaders turning ai into growth","better questions"],
    ],
    negative: ["sports leader", "team leader in", "market leader"],
  },
  "organizational-change": {
    requiredGroups: [
      ["organizational change","organization change","change management","transformation","operating model","change the organization","change how the company operates"],
      ["resistance","process","operating","organization","transformation","change"],
    ],
    negative: ["agentic supply chain"],
  },
  "team-performance": {
    requiredGroups: [
      ["team performance","team effectiveness","employee performance","performance management","team management","team execution","team productivity","manager feedback","delegation","feedback systems"],
      ["team","manager","employee","performance","feedback","execution","delegation"],
    ],
  },
  "workflows-and-processes": {
    alternatives: [
      [
        ["workflow","workflows","operating process","operating processes","process design","standardize workflows","systems and processes","everyday systems","management system","supply chain optimization","claims processing","end-to-end claims processing","automated claims processing","insurance automation"],
        ["process","processing","efficiency","tasks","workflow","operations","service quality","systems","claims","insurance"],
      ],
      [
        ["clarity is a management skill","decision clarity"],
        ["clarity","management","decision"],
      ],
    ],
  },
  "career-skills": {
    requiredGroups: [
      ["career skills","professional skills","workplace skills","employability","reskilling","job skills","workplace capability","future skills","skills employers need","skills employers want","what employers want","ai skills","career ladder","skills employees learn","skills and pathways","future jobs"],
      ["career","workplace","job","employer","employee","professional","skills"],
    ],
    negative: ["in exile", "steve jobs in exile"],
  },
  "hiring-and-job-market": {
    requiredGroups: [
      ["hiring","hiring managers","job market","employment market","layoffs","job cuts","cuts more jobs","cut roles","jobs take a hit","hiring conditions","job openings","recruiting","recruitment"],
      ["jobs","employment","employers","workers","market","openings","layoffs","hiring"],
    ],
  },
  "cognitive-bias": {
    requiredGroups: [
      ["cognitive bias","decision bias","biases","mental shortcuts","cognitive","judgment","judgement"],
      ["decision","judgment","judgement","first impressions","mental shortcuts","bias"],
    ],
  },
  "memory-and-learning": {
    alternatives: [
      [
        ["memory formation","information retention","encode and retrieve","memory system","remembering"],
        ["memory","brain","cognitive","psychology","research","learning"],
      ],
      [
        ["memory"],
        ["formation","encode","retrieve","retention","brain","cognitive","research","psychology"],
      ],
    ],
    negative: ["learning from", "learn from", "lessons from", "takeaways from", "learning from people"],
  },
  "behavior-change": {
    requiredGroups: [
      ["behavior change","changing behavior","change behavior","habit formation","human behavior","behaviour","resist change","resistance","why people","people respond"],
      ["behavior","behaviour","change","resistance","psychological","people","uncertainty","habits"],
    ],
  },
  "deep-work-and-focus": {
    requiredGroups: [
      ["deep work","focused work","context switching","concentration","focused time","protect focused time"],
      ["focus","attention","distraction","work","concentration","time"],
    ],
  },
  "time-and-task-management": {
    requiredGroups: [
      ["time management","task management","prioritization","task planning","managing time","prioritize tasks","manage time","manage tasks","task list","task load"],
      ["time","task","tasks","prioritize","planning","focus","doing too much","reduce tasks"],
    ],
  },
  "habits-and-self-development": {
    requiredGroups: [
      ["personal growth","self development","self-development","self awareness","self-awareness","personal development","self improvement","habit tracker","habit scorecard","journaling","atomic habits"],
      ["self","personal","habits","mindset","development","goals","progress","growth"],
    ],
  },
  "resilience-and-confidence": {
    requiredGroups: [
      ["resilience","confidence","recover after failure","bounce back","self confidence","setbacks","overcome failure","after failure"],
      ["self","personal","failure","setback","confidence","emotional","mental","recover","adaptation"],
    ],
    negative: ["supply chain resilience","business resilience","operational resilience","system resilience","infrastructure resilience","climate resilience"],
  },
  "motivation-and-action": {
    requiredGroups: [
      ["motivation","take action","action creates motivation","determination","persistence","refused to quit","never give up","starting is harder","keep going","discipline","purpose"],
      ["action","momentum","persistence","determination","discipline","starting","keep going","effort"],
    ],
  },
  "brand-positioning": {
    requiredGroups: [
      ["brand positioning","positioning","brand strategy","branding","brand awareness","repositioned","repositioning","market positioning","brand identity"],
      ["brand","positioning","market","strategy","identity","reposition"],
    ],
  },
  "content-and-customer-acquisition": {
    requiredGroups: [
      ["content marketing","customer acquisition","growth marketing","lead generation","customer growth","acquire customers","attract customers","content strategy","answer engine optimization","aeo","ai visibility","ai search","thought leadership"],
      ["content","customer","customers","marketing","conversion","leads","acquisition","search","visibility"],
    ],
  },
  "advertising-and-campaigns": {
    requiredGroups: [
      ["advertising","ad campaign","marketing campaign","campaign","creative campaign","viral campaign"],
      ["audience","creative","messaging","marketing","campaign","response","cultural moment"],
    ],
  },
  "scientific-breakthroughs": {
    requiredGroups: [
      ["scientific breakthrough","research breakthrough","scientific discovery","breakthrough","scientists discover","researchers discover","major discovery","new finding","research finds","scientists find"],
      ["research","scientific","scientists","discovery","finding","breakthrough"],
    ],
  },
  "new-technologies": {
    requiredGroups: [
      ["new technology","novel technology","innovative technology","new method","prototype","invention","technology innovation","frontier model","open-weight ai model","physical ai","robotics","foundation model","digital payment"],
      ["technology","method","prototype","invention","product","industry","model","robotics","ai"],
    ],
    negative: ["research system"],
  },
  "health-and-aging-research": {
    requiredGroups: [
      ["aging research","aging","memory in aging","dementia","disease treatment","experimental treatment","depression treatment","brain health","health research","medical research","treatment","clinical research","aging-related","adhd","anxiety","psilocybin","depression","gene therapy","genetic diseases","pathology","small molecules","brain aging","radiology"],
      ["health","medical","treatment","disease","clinical","brain","aging","therapy","gene","pathology","radiology","drug","pharmaceutical","pharma","medicine","discovery","development"],
    ],
  },
  "cybersecurity-and-cryptography": {
    requiredGroups: [
      ["cybersecurity","cyber security","cyber defense","cyber-test","cryptography","quantum-resistant","quantum resistant","encryption","network security","cyber threats","cyber detection","quantum attacks","securing the enterprise","enterprise security","ai detection and response"],
      ["security","cyber","encryption","cryptography","network","quantum","permissions","detection and response","secure","access controls"],
    ],
    negative: ["national security policy", "security deposit"],
  },
  "economic-competitiveness": {
    requiredGroups: [
      ["economic competitiveness","economic leadership","regional economy","economic growth","business competitiveness","industrial competitiveness","growth economy","regional growth","next era of growth","trade and investment","industrial growth","economic dynamism"],
      ["economy","economic","industry","industrial","trade","investment","region","competitiveness","growth"],
    ],
  },
  "cultural-phenomena": {
    requiredGroups: [
      ["cultural phenomenon","cultural phenomena","viral phenomenon","cultural moment","human interest","widely discussed","social media users","public reaction","cultural conversation"],
      ["cultural","culture","social media","public reaction","human interest","widely discussed","conversation","viral"],
    ],
  },
  "ai-hardware-and-semiconductors": {
    requiredGroups: [
      ["ai hardware","ai chips","ai chip","semiconductor","semiconductors","gpu","accelerator chips","ai processor","ai processors"],
      ["chip","chips","semiconductor","semiconductors","gpu","processor","processors","hardware","export controls","smuggling"],
    ],
  },
  "ai-marketing-and-customer-experience": {
    requiredGroups: [
      ["ai marketing","ai shopping","artificial intelligence","ai is changing the way consumers shop"],
      ["marketing","customer","customers","consumer","consumers","shopping","cmo","campaign"],
    ],
  },
  "ai-drug-discovery": {
    requiredGroups: [
      ["drug discovery","pharmaceutical research","pharma industry","drug industry","drug development","ai drug discovery","ai in pharma","pharmaceutical industry"],
      ["drug","pharmaceutical","pharma","medicine","medical","discovery","development","research"],
    ],
  },
  "human-ai-collaboration": {
    requiredGroups: [
      ["human in the loop","human-ai collaboration","ai assistance","ai autonomy","ai authority","human oversight of ai","human oversight","ai work modes","ai and human judgment","human judgment in ai","human judgment","purpose in the ai era","ai and purpose","human work in the ai era","human decision making with ai","people working with ai","ai changes human work","human role in ai","human agency in ai","artificial intelligence","ai "],
      ["human in the loop","human-ai collaboration","human oversight","human judgment","human work","ai assistance","ai autonomy","ai authority","ai work modes","employees","workforce","human agency","human decision making","people working with ai","human role in ai"],
    ],
  },
  "historical-curiosities": {
    requiredGroups: [
      ["forgotten invention","overlooked invention","historical curiosity","strange history","old archive","forgotten history","mystery of","from the past","historical"],
      ["invention","history","past","curiosity","archive","forgotten","overlooked","mystery"],
    ],
  },
};

const TOPIC_MAP = new Map(TOPIC_DEFINITIONS.map((topic) => [topic.id, topic]));

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function countRelevantOccurrences(text, phrase) {
  const needle = normalize(phrase);
  if (!needle) return 0;

  let count = 0;
  let from = 0;
  while (true) {
    const index = text.indexOf(needle, from);
    if (index === -1) return count;

    const before = index > 0 ? text[index - 1] : "";
    const after = text[index + needle.length] || "";
    const boundaryViolation = /[a-z0-9]/.test(before) || /[a-z0-9]/.test(after);

    if (!boundaryViolation) {
      const context = text.slice(Math.max(0, index - 42), index);
      const negated = /(?:no|not|without|lack(?:s|ing)?|none)\s+(?:strong\s+)?(?:an?\s+)?(?:[a-z-]+\s+){0,3}$/.test(context);
      if (!negated) count += 1;
    }

    from = index + needle.length;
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


function phraseMatches(text, phrase) {
  return countRelevantOccurrences(text, phrase) > 0;
}

function groupMatches(text, group) {
  return group.some((phrase) => phraseMatches(text, phrase));
}

function evaluateTopicGate(text, topic) {
  const gate = TOPIC_GATES[topic.id];
  if (!gate) {
    return { pass: true, matchedGroups: 0, requiredGroups: 0, negativeMatches: [] };
  }

  const negativeMatches = (gate.negative || []).filter((phrase) => phraseMatches(text, phrase));
  if (negativeMatches.length) {
    return {
      pass: false,
      matchedGroups: 0,
      requiredGroups: gate.requiredGroups?.length || 0,
      negativeMatches,
    };
  }

  const evaluateGroups = (groups) => {
    const matched = groups.filter((group) => groupMatches(text, group)).length;
    return { pass: matched === groups.length, matched };
  };

  if (gate.alternatives?.length) {
    const results = gate.alternatives.map(evaluateGroups);
    const winner = results.find((result) => result.pass);
    return {
      pass: Boolean(winner),
      matchedGroups: winner?.matched ?? Math.max(0, ...results.map((result) => result.matched)),
      requiredGroups: winner?.matched ?? Math.max(1, ...results.map((result) => result.matched)),
      negativeMatches: [],
    };
  }

  const groups = gate.requiredGroups || [];
  const result = evaluateGroups(groups);
  return {
    pass: result.pass,
    matchedGroups: result.matched,
    requiredGroups: groups.length,
    negativeMatches: [],
  };
}

function calculateConfidence({ top, second, gate, category }) {
  const scoreStrength = Math.min(0.10, top.score / 40);
  const marginStrength = Math.min(0.15, Math.max(0, top.score - (second?.score ?? 0)) / 40);
  const gateStrength = gate.requiredGroups
    ? 0.20 * Math.min(1, gate.matchedGroups / gate.requiredGroups)
    : 0.12;
  const signalStrength = Math.min(0.12, top.specificSignalCount * 0.04);
  const categoryAlignment = top.category === category.primaryCategory ? 0.10 : 0.02;
  const confidence = 0.30 + scoreStrength + marginStrength + gateStrength + signalStrength + categoryAlignment;
  return Number(Math.min(0.92, Math.max(0.25, confidence)).toFixed(2));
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
        ? "Strong evidence satisfies the topic's semantic gate and is safe for trend intelligence."
        : "Sufficient evidence satisfies the topic's semantic gate, with some ambiguity retained.",
    };
  }
  if (primaryTopic) {
    return {
      decision: "REVIEW",
      label: "Needs Review",
      reason: "A gated topic candidate exists, but confidence is too low for automatic trend attribution.",
    };
  }
  return {
    decision: "NO_TOPIC",
    label: "No Canonical Topic",
    reason: category === "Interesting Stories"
      ? "The story is interesting but does not have enough evidence for a canonical topic."
      : "No topic satisfies the required semantic signals without triggering a negative constraint.",
  };
}

export function classifyTopics(input) {
  const title = normalize(input.title);
  const text = normalize([input.title, input.description, input.insight].filter(Boolean).join(" "));
  const category = classifyIdea(input);

  const scored = TOPIC_DEFINITIONS
    .map((topic) => {
      const gate = evaluateTopicGate(text, topic);
      if (!gate.pass) return null;

      const bodyScore = scoreTopic(text, topic);
      const titleScore = title
        ? scoreTopic(title, topic, 2)
        : { score: 0, signals: [], specificSignalCount: 0 };
      const rawScore = bodyScore.score + titleScore.score;
      const specificSignalCount = bodyScore.specificSignalCount + titleScore.specificSignalCount;
      const signals = [
        ...titleScore.signals.map((signal) => ({ ...signal, title: true })),
        ...bodyScore.signals,
      ].sort((a, b) => b.contribution - a.contribution).slice(0, 4);

      return {
        ...topic,
        score: rawScore,
        specificSignalCount,
        signals,
        gate,
      };
    })
    .filter(Boolean)
    .filter((topic) => topic.score > 0)
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const minimumScore = 2.5;

  if (!top || top.score < minimumScore) {
    const decision = decideTopicDisposition({
      primaryTopic: null,
      confidence: 0.25,
      category: category.primaryCategory,
    });
    return {
      primaryTopic: null,
      primaryTopicName: null,
      confidence: 0.25,
      confidenceBand: "low",
      category: category.primaryCategory,
      topics: [],
      topicCount: 0,
      decision,
      reason: "No canonical topic satisfies the required semantic signals.",
      evidence: {
        gatedCandidateCount: scored.length,
        rejectedGenericMatches: true,
      },
    };
  }

  const confidence = calculateConfidence({ top, second, gate: top.gate, category });
  const topics = scored.slice(0, 3).map((topic) => ({
    id: topic.id,
    name: topic.name,
    category: topic.category,
    score: Number(topic.score.toFixed(2)),
    confidence: Number(
      Math.min(0.92, Math.max(0.25, 0.45 + (topic.score / Math.max(top.score, 1)) * 0.47)).toFixed(2),
    ),
    signals: topic.signals,
  }));

  const decision = decideTopicDisposition({
    primaryTopic: top.id,
    confidence,
    category: category.primaryCategory,
  });

  return {
    primaryTopic: top.id,
    primaryTopicName: top.name,
    confidence,
    confidenceBand: confidence >= 0.8 ? "high" : confidence >= 0.6 ? "medium" : "low",
    category: category.primaryCategory,
    topics,
    topicCount: topics.length,
    decision,
    reason: "The strongest candidate passed its required semantic signals and negative constraints; confidence is calibrated from evidence strength, gate coverage, signal specificity, and margin.",
    evidence: {
      requiredSignalGroups: top.gate.matchedGroups,
      requiredSignalGroupCount: top.gate.requiredGroups,
      negativeConstraintsTriggered: top.gate.negativeMatches,
      categoryAligned: top.category === category.primaryCategory,
    },
  };
}

export function getTopicDefinition(topicId) {
  return TOPIC_MAP.get(topicId) ?? null;
}
