export type ReviewStatus = "new" | "needs-text" | "ready" | "reviewed" | "drafted" | "engaged" | "skipped";
export type ReviewAssessment = { summary: string; score: number; reason: string; angle: string; author: string; };
export type ReviewDraft = { comments: {id:string;comment_text:string;quality_score:number;why_it_works:string|null;is_favorite:boolean}[]; position:"Agree"|"Partially Agree"|"Disagree"|"Add a Different Perspective"|"Challenge the Assumption"|"Ask a Question"; style:"Natural"|"Thought-Provoking"|"Bold"|"Witty"|"Storytelling"|"Crunchy"|"Rhyming"|"Satirical"; length:"Quick"|"Standard"|"Thoughtful" };
export type ReviewItem = { id:string; url:string; author:string; text:string; status:ReviewStatus; assessment?:ReviewAssessment; historyId?:string; draft?:ReviewDraft; error?:string; addedAt:string; source:"pasted"|"public"|"link"; };
export const MAX_QUEUE=40;
export function normalizeLinkedInUrl(value:string):string {
  try {
    const url=new URL(value.trim());
    if(url.protocol!=="https:"||url.username||url.password||url.port||!(url.hostname==="linkedin.com"||url.hostname.endsWith(".linkedin.com")))return "";
    if(!/^\/(?:posts\/[^/]+|feed\/update\/[^/]+|pulse\/[^/]+)\/?$/i.test(url.pathname))return "";
    return "https://www.linkedin.com"+url.pathname.replace(/\/$/,"");
  }catch{return "";}
}
export function parseReviewLinks(input:string):string[]{
  return [...new Set(input.split(/[\s,;]+/).map(v=>normalizeLinkedInUrl(v.replace(/[),.;!?]+$/,""))).filter(Boolean))];
}
export function appendReviewLinks(queue:ReviewItem[], urls:string[], makeId:()=>string, now:string):ReviewItem[]{
  const seen=new Set(queue.map(item=>item.url).filter(Boolean));
  const added:ReviewItem[]=[];
  for(const raw of urls){const url=normalizeLinkedInUrl(raw);if(!url||seen.has(url)||queue.length+added.length>=MAX_QUEUE)continue;seen.add(url);added.push({id:makeId(),url,author:"",text:"",status:"new",addedAt:now,source:"link"});}
  return [...queue,...added];
}
export function updateReviewSource(item:ReviewItem,text:string,author:string):ReviewItem{
  const clean=text.trim();
  return {...item,text:clean,author:author.trim(),source:clean?"pasted":"link",status:clean?"ready":"new",assessment:undefined,historyId:undefined,draft:undefined,error:undefined};
}
export function normalizeAssessment(value:unknown):ReviewAssessment|null{
  if(!value||typeof value!=="object")return null;
  const a=value as Record<string,unknown>;
  const text=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
  const summary=text(a.summary,700),reason=text(a.reason,500),angle=text(a.angle,300),author=text(a.author,100);
  const score=typeof a.score==="string"&&/^\d{1,3}$/.test(a.score)?Number(a.score):a.score;
  return summary&&reason&&angle&&typeof score==="number"&&Number.isFinite(score)&&score>=0&&score<=100?{summary,reason,angle,author,score:Math.round(score)}:null;
}
export function sortReviewItems(items:ReviewItem[]):ReviewItem[]{
  return [...items].sort((a,b)=>{const closed=(i:ReviewItem)=>i.status==="engaged"||i.status==="skipped";return Number(closed(a))-Number(closed(b))||(b.assessment?.score??-1)-(a.assessment?.score??-1)||a.addedAt.localeCompare(b.addedAt);});
}
