import { MAX_QUEUE, normalizeLinkedInUrl, normalizeAssessment, type ReviewItem, type ReviewDraft, type ReviewStatus } from "./review-queue.ts";
export type QueueSnapshot={items:ReviewItem[];interests:string;revision:number;updatedAt?:string};
const statuses:ReviewStatus[]=["new","needs-text","ready","reviewed","drafted","engaged","skipped"];
const idValid=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const record=(v:unknown):Record<string,unknown>|null=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
function draftValue(value:unknown):ReviewDraft|null{
  const d=record(value);if(!d||!Array.isArray(d.comments)||!d.comments.length||d.comments.length>5||!["Agree","Partially Agree","Disagree","Add a Different Perspective","Challenge the Assumption","Ask a Question"].includes(String(d.position))||!["Natural","Thought-Provoking","Bold","Witty","Storytelling","Crunchy","Rhyming","Satirical"].includes(String(d.style))||!["Quick","Standard","Thoughtful"].includes(String(d.length)))return null;
  const comments=d.comments.map(raw=>{const c=record(raw);if(!c||!idValid(c.id)||typeof c.comment_text!=="string"||!c.comment_text.trim()||c.comment_text.length>2500||typeof c.quality_score!=="number"||!Number.isFinite(c.quality_score)||c.quality_score<0||c.quality_score>100)return null;return {id:c.id,comment_text:c.comment_text,quality_score:c.quality_score,why_it_works:typeof c.why_it_works==="string"?c.why_it_works.slice(0,500):null,is_favorite:false};});
  if(comments.some(c=>!c))return null;
  return {comments:comments as ReviewDraft["comments"],position:d.position as ReviewDraft["position"],style:d.style as ReviewDraft["style"],length:d.length as ReviewDraft["length"]};
}
export function validateQueueSnapshot(value:unknown):QueueSnapshot|null{
  const data=record(value);
  if(!data||!Array.isArray(data.items)||data.items.length>MAX_QUEUE||typeof data.interests!=="string"||data.interests.length>500||typeof data.revision!=="number"||!Number.isSafeInteger(data.revision)||data.revision<0||data.revision>=2147483647)return null;
  const ids=new Set<string>(),urls=new Set<string>(),items:ReviewItem[]=[];
  for(const raw of data.items){
    const i=record(raw);
    if(!i||!idValid(i.id)||ids.has(i.id)||typeof i.url!=="string"||typeof i.author!=="string"||i.author.length>100||typeof i.text!=="string"||i.text.length>12000||typeof i.addedAt!=="string"||!Number.isFinite(Date.parse(i.addedAt))||!statuses.includes(i.status as ReviewStatus)||!["pasted","public","link"].includes(String(i.source)))return null;
    const url=i.url?normalizeLinkedInUrl(i.url):"";
    if(i.url&&!url||url&&urls.has(url))return null;
    ids.add(i.id);if(url)urls.add(url);
    const assessment=i.assessment===undefined?undefined:normalizeAssessment(i.assessment);
    const draft=i.draft===undefined?undefined:draftValue(i.draft);
    if(assessment===null||draft===null)return null;
    items.push({id:i.id,url,author:i.author,text:i.text,status:i.status as ReviewStatus,source:i.source as ReviewItem["source"],addedAt:i.addedAt,...(assessment?{assessment}:{}),...(draft?{draft}:{}),...(idValid(i.historyId)?{historyId:i.historyId}:{}),...(typeof i.error==="string"?{error:i.error.slice(0,500)}:{})});
  }
  return {items,interests:data.interests,revision:data.revision,...(typeof data.updatedAt==="string"?{updatedAt:data.updatedAt}:{})};
}
// Preserve both sets of unique posts; account copy wins on duplicate (including its status/draft).
export function mergeAccountQueue(local:ReviewItem[],account:ReviewItem[]):ReviewItem[]|null{
  const ids=new Set(account.map(i=>i.id));const urls=new Set(account.map(i=>i.url).filter(Boolean));
  const merged=[...account,...local.filter(i=>!ids.has(i.id)&&(!i.url||!urls.has(i.url)))];
  return merged.length<=MAX_QUEUE?merged:null;
}
