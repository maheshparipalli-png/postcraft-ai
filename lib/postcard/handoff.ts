import { normalizeHandoff, type ComposerDraft } from "./composer.ts";

export function sendToPostCard(payload: Record<string, unknown>) {
  const id = crypto.randomUUID();
  const draft = normalizeHandoff(payload, id);
  if (!draft) throw new Error("No content was available to send to PostCard.");
  window.sessionStorage.setItem("postcraft-v2-handoff:" + id, JSON.stringify(draft));
  return "/postcard-v2?import=" + encodeURIComponent(id);
}
export function sendToCarouselStudio(payload: Record<string, unknown>) {
  const id = crypto.randomUUID();
  const draft = normalizeHandoff(payload, id);
  if (!draft) throw new Error("No content was available to send to Carousel Studio.");
  window.sessionStorage.setItem("postcraft-v2-handoff:" + id, JSON.stringify(draft));
  return "/carousels?import=" + encodeURIComponent(id) + (payload.autoBuildCarousel === true ? "&build=1" : "");
}
export function readPostCardHandoff(id: string): ComposerDraft | null {
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(id)) return null;
  const value = window.sessionStorage.getItem("postcraft-v2-handoff:" + id);
  if (!value) return null;
  try { return JSON.parse(value) as ComposerDraft; } catch { return null; }
}
export function readLegacyPostCardHandoff(fields:Record<string,string>):{draft:ComposerDraft;fromSession:boolean}|null {
  let payload:Record<string,unknown>|null=null;
  try{const old=window.sessionStorage.getItem("postcraft-idea-radar-postcard");if(old){const value=JSON.parse(old);if(value&&typeof value==="object"&&!Array.isArray(value))payload=value;}}catch{}
  const fromSession=!!payload;
  if(!payload&&[fields.headline,fields.body,fields.closing].some(Boolean))payload={...fields,origin:"legacy",headline:fields.headline||"Imported classic visual"};
  if(!payload)return null;
  const draft=normalizeHandoff(payload,crypto.randomUUID());if(!draft)return null;
  if(!draft.visual.enabled&&typeof payload.body==="string"&&payload.body.trim()){
    draft.visual={...draft.visual,enabled:true,headline:draft.visual.headline||draft.title,points:payload.body.split(/\n+/).map(value=>value.trim().slice(0,2000)).filter(Boolean).slice(0,10),takeaway:typeof payload.closing==="string"?payload.closing.slice(0,2000):"",reviewed:false};
  }
  return {draft,fromSession};
}
export function consumeLegacyPostCardHandoff(){window.sessionStorage.removeItem("postcraft-idea-radar-postcard");}
export function consumePostCardHandoff(id: string) {
  window.sessionStorage.removeItem("postcraft-v2-handoff:" + id);
}
