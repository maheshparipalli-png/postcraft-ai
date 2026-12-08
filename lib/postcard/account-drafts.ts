import { isSavedDraft, type ComposerDraft } from "./composer.ts";
export const ACCOUNT_DRAFT_LIMIT=100;
export type AccountDraftThumbnail={id:string;title:string;origin:string;status:"draft"|"published";revision:number;updatedAt:string};
export const validDraftId=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const validRevision=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<2147483647;
const bounded=(value:unknown,max:number)=>typeof value==="string"&&value.length<=max;
const optional=(value:unknown,max:number)=>value===undefined||bounded(value,max);
export function validateAccountDraft(input:unknown):ComposerDraft|null{
  if(!isSavedDraft(input))return null;
  const d=input,v=d.visual;
  if(!validDraftId(d.id)||!bounded(d.title,500)||!bounded(d.origin,100)||!bounded(d.commentary,12000)||!bounded(d.originalCommentary,12000)||!bounded(d.angle,1200)||!bounded(d.ideaId,150)||!bounded(d.evidenceLabel,500)||!["verified","limited","unverified","authored"].includes(d.evidence)||!(d.evidenceReviewed===undefined||typeof d.evidenceReviewed==="boolean")||!optional(d.workspacePostId,150)||!optional(d.publicationId,250)||!Number.isFinite(Date.parse(d.updatedAt))||d.sources.length>20)return null;
  if(d.sources.some(s=>!bounded(s.title,500)||!bounded(s.publisher,250)||!bounded(s.url,4000)||!bounded(s.summary,12000)||!optional(s.provenanceLabel,500)))return null;
  if(!["minimal","gradient","dark","abstract","ink","nature","photo"].includes(v.background)||!bounded(v.headline,2000)||v.points.length>10||v.points.some(p=>!bounded(p,2000))||!bounded(v.takeaway,2000)||!bounded(v.altText,1500)||!optional(v.sourceLabel,500))return null;
  if(d.carousel&&(!bounded(d.carousel.documentTitle,200)||d.carousel.slides.length<3||d.carousel.slides.length>20||d.carousel.slides.some(s=>!validDraftId(s.id)||!bounded(s.title,180)||!bounded(s.body,800)||!["cover","story","insight","takeaway"].includes(s.role)||s.imageUrl!==undefined&&(!bounded(s.imageUrl,2000)||!/^https:\/\//i.test(s.imageUrl))||s.imageAltText!==undefined&&!bounded(s.imageAltText,300)||s.illustrationReviewed!==undefined&&typeof s.illustrationReviewed!=="boolean")||d.carousel.format!==undefined&&!['explainer','news-insight','short-story'].includes(d.carousel.format)||d.carousel.template!==undefined&&!['editorial','infographic','illustrated'].includes(d.carousel.template)||d.carousel.accentColor!==undefined&&!/^#[0-9a-f]{6}$/i.test(d.carousel.accentColor)))return null;
  return {version:2,id:d.id,origin:d.origin,title:d.title,commentary:d.commentary,originalCommentary:d.originalCommentary,sources:d.sources.map(s=>({title:s.title,publisher:s.publisher,url:s.url,summary:s.summary,...(s.provenanceLabel!==undefined?{provenanceLabel:s.provenanceLabel}:{})})),evidence:d.evidence,evidenceLabel:d.evidenceLabel,angle:d.angle,ideaId:d.ideaId,...(d.workspacePostId?{workspacePostId:d.workspacePostId}:{}),visual:{enabled:v.enabled,layout:v.layout,format:v.format,background:v.background,headline:v.headline,points:v.points,takeaway:v.takeaway,altText:v.altText,reviewed:v.reviewed,...(v.sourceLabel!==undefined?{sourceLabel:v.sourceLabel}:{})},...(d.carousel?{carousel:{enabled:d.carousel.enabled,documentTitle:d.carousel.documentTitle,slides:d.carousel.slides.map(slide=>({...slide})),...(d.carousel.format?{format:d.carousel.format}:{}),...(d.carousel.template?{template:d.carousel.template}:{}),...(d.carousel.accentColor?{accentColor:d.carousel.accentColor}:{})}}:{}),appendSource:d.appendSource,evidenceReviewed:d.evidenceReviewed===true,status:d.status,...(d.publicationId?{publicationId:d.publicationId}:{}),updatedAt:d.updatedAt};
}
export function sameAccountDraft(a:ComposerDraft,b:ComposerDraft){
  const left=validateAccountDraft(a),right=validateAccountDraft(b);
  if(!left||!right)return false;
  return JSON.stringify({...left,updatedAt:""})===JSON.stringify({...right,updatedAt:""});
}
export function makeBrowserBackup(draft:ComposerDraft,id:string):ComposerDraft{
  const {accountRevision:_,...copy}=draft;
  return {...copy,id,title:(draft.title||"Untitled").slice(0,475)+" (browser copy)",updatedAt:new Date().toISOString()};
}
