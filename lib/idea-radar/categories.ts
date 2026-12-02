export const IDEA_CATEGORY_DEFINITIONS = {
  Business: "Company strategy, markets, economics, operations, competitive moves, business models, organizational performance, or major business developments.",
  Leadership: "How leaders make decisions, build trust, set direction, manage change, develop people, or handle responsibility and power.",
  Entrepreneurship: "Starting, building, funding, validating, scaling, or operating startups and founder-led ventures; entrepreneurial risk and opportunity.",
  "AI & Technology": "AI, software, computing, digital products, research technology, technical breakthroughs, or technology adoption as the primary subject.",
  Career: "Jobs, hiring, workplace mobility, career choices, professional skills, employability, compensation, or career transitions.",
  Psychology: "Human cognition, behavior, biases, emotions, relationships, decision-making, or psychological research.",
  Productivity: "How people or teams organize work, focus, prioritize, manage time, workflows, or get more done effectively.",
  "Personal Growth": "Self-development, identity, resilience, confidence, learning, habits, discipline, or becoming more capable as an individual.",
  Motivation: "What drives or reduces effort, persistence, ambition, engagement, meaning, intrinsic/extrinsic motivation, or sustained action.",
  Marketing: "Customer acquisition, positioning, branding, content, demand generation, advertising, audience behavior, or go-to-market communication.",
  Management: "Day-to-day management systems: delegation, feedback, performance, processes, meetings, team execution, and resource allocation.",
  Innovation: "New products, new methods, scientific or commercial breakthroughs, experimentation, invention, or meaningful changes to how something is done.",
  "Interesting Stories": "A genuinely unusual, surprising, human, historical, or cultural story where no professional category clearly dominates.",
} as const;
export type IdeaCategory = keyof typeof IDEA_CATEGORY_DEFINITIONS;
const CATEGORY_KEYWORDS: Record<IdeaCategory,string[]> = {
  Business:["market","company","business","revenue","profit","industry","economy","strategy","competition","acquisition"],
  Leadership:["leader","leadership","ceo","executive","trust","vision","culture","decision"],
  Entrepreneurship:["startup","founder","entrepreneur","venture","funding","seed","investor","scale","launch"],
  "AI & Technology":["ai","artificial intelligence","machine learning","software","model","robot","chip","computing","technology","algorithm","cloud","data"],
  Career:["career","job","jobs","hiring","employee","employment","salary","promotion","resume","skills","workplace","profession","layoff","remote work","job market"],
  Psychology:["psychology","behavior","behaviour","bias","cognitive","emotion","brain","memory","attention","personality","stress","experiment","mental health","social psychology"],
  Productivity:["productivity","focus","time management","workflow","prioritize","deep work","meeting","task","efficiency","distraction","automation","workload","organize"],
  "Personal Growth":["personal growth","self improvement","resilience","confidence","discipline","learning","mindset","identity"],
Motivation:["motivation","motivated","engagement","purpose","meaning","intrinsic","extrinsic","drive","persistence","ambition","incentive","goal","goals","reward","effort","determination","burnout","happiness","fulfillment","satisfaction"],
  Marketing:["marketing","brand","branding","content","advertising","campaign","audience","seo","customer acquisition","positioning","social media"],
  Management:["manager","management","delegation","feedback","performance","team","process","one-on-one","operations","execution"],
  Innovation:["innovation","innovative","breakthrough","invention","experiment","prototype","new method","discovery","scientific breakthrough"],
  "Interesting Stories":["unexpected","unusual","surprising","history","culture","human interest","mystery"],
};
function normalize(value:string){return value.toLowerCase().replace(/[^a-z0-9]+/g," ").replace(/\s+/g," ").trim();}
export function rankCategoryCandidates(input:{title:string;summary:string;sourceCategory?:string|null}){
  const text=normalize(`${input.title} ${input.summary}`); const source=input.sourceCategory as IdeaCategory|undefined;
Motivation:["motivation","motivated","engagement","purpose","meaning","intrinsic","extrinsic","drive","persistence","ambition","incentive","goal","goals","reward","effort","determination","burnout","happiness","fulfillment","satisfaction"],
}
export function normalizeIdeaCategory(value:string,fallback:string):IdeaCategory{
  const categories=Object.keys(IDEA_CATEGORY_DEFINITIONS) as IdeaCategory[];
  return categories.includes(value as IdeaCategory)?value as IdeaCategory:categories.includes(fallback as IdeaCategory)?fallback as IdeaCategory:"Interesting Stories";
}
