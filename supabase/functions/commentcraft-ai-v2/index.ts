import { createClient } from 'npm:@supabase/supabase-js@2';
import { runCommentIntelligenceV2 } from '../commentcraft-ai/intelligence-v2.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const MODEL = 'gemini-3.8-flash';
const FREE_LLM_BASE_URL = 'https://freellmapi.ninety6ai.online/v1';

type RequestBody = { post?: string; platform?: string; position?: string; style?: string; length?: string; voice?: Record<string, unknown> | null; imageDataUrl?: string; sourceUrl?: string };

function b64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }

async function decrypt(value: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', b64(secret), {name:'AES-GCM'}, false, ['decrypt']);
  const [iv, ciphertext] = value.split('.');
  if (!iv || !ciphertext) throw new Error('Stored FreeLLMAPI credential is invalid.');
  const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(iv)}, key, b64(ciphertext));
  return new TextDecoder().decode(clear);
}

async function getProvider() {
  const url=Deno.env.get('SUPABASE_URL'), serviceRoleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), secret=Deno.env.get('FREELLMAPI_ENCRYPTION_KEY');
  if (!url || !serviceRoleKey || !secret) return null;
  const client=createClient(url,serviceRoleKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.from('ai_provider_configs').select('base_url,model,encrypted_api_key,is_active').eq('provider','freellmapi').maybeSingle();
  if (error || !data?.encrypted_api_key || data.is_active!==true) return null;
  const baseUrl=typeof data.base_url==='string' ? data.base_url.replace(/\/$/,'') : FREE_LLM_BASE_URL;
  if (baseUrl!==FREE_LLM_BASE_URL) return null;
  return {baseUrl,model:typeof data.model==='string'&&data.model.trim()?data.model.trim():'auto:smart',apiKey:await decrypt(data.encrypted_api_key,secret)};
}

function normalizeCommentPunctuation(value: string) {
  return value
    .replace(/\\u2014/g, '-')
    .replace(/\\u2013/g, '-')
    .replace(/—/g, ',')
    .replace(/–/g, '-');
}

function parseJson(text: string) {
  const cleaned=text.replace(/^\s*\`\`\`(?:json)?\s*/i,'').replace(/\s*\`\`\`\s*$/i,'').trim();
  const start=cleaned.search(/[\[{]/); if(start<0) throw new Error('AI response did not contain JSON.');
  const opening=cleaned[start], closing=opening==='{'?'}':']'; let depth=0,inString=false,escaped=false;
  for(let i=start;i<cleaned.length;i++){const c=cleaned[i];if(inString){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')inString=false;continue;}if(c==='"'){inString=true;continue;}if(c===opening)depth++;else if(c===closing&&--depth===0)return JSON.parse(cleaned.slice(start,i+1));}
  throw new Error('AI response contained incomplete JSON.');
}

async function callGemini(prompt:string) {
  const apiKey=Deno.env.get('GEMINI_API_KEY'); if(!apiKey) throw new Error('AI service is not configured.');
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent?key='+apiKey,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',temperature:.35,maxOutputTokens:3000}})});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new Error(data?.error?.message||'Gemini request failed with status '+response.status);
  return parseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text??'');
}

async function extractImageText(imageDataUrl:string) {
  const apiKey=Deno.env.get('GEMINI_API_KEY'); if(!apiKey) throw new Error('AI service is not configured.');
  const match=imageDataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if(!match) throw new Error('The pasted image could not be read.');
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent?key='+apiKey,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      contents:[{parts:[
        {text:'Read this image as a source document for a social-media comment assistant. Transcribe all visible post text accurately and in reading order. Preserve meaningful punctuation, line breaks, names, hashtags, and numbers. Ignore browser chrome, buttons, icons, and unrelated UI. Return only the transcribed source text, with no commentary.'},
        {inline_data:{mime_type:match[1],data:match[2]}}
      ]}],
      generationConfig:{temperature:0,maxOutputTokens:5000}
    })
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data?.error?.message||'Image text extraction failed.');
  const text=data?.candidates?.[0]?.content?.parts?.map((part:any)=>part?.text||'').join(' ').trim();
  if(!text) throw new Error('No readable post text was found in the image.');
  return text;
}

function allowedSourceUrl(value:string) {
  try {
    const url=new URL(value);
    if(!['http:','https:'].includes(url.protocol)) return false;
    const host=url.hostname.toLowerCase();
    if(host==='localhost' || host==='::1' || host==='0.0.0.0' || host.endsWith('.localhost')) return false;
    if(/^127\\./.test(host) || /^10\\./.test(host) || /^192\\.168\\./.test(host)) return false;
    const private172=host.match(/^172\\.(\\d+)\\./);
    if(private172 && Number(private172[1])>=16 && Number(private172[1])<=31) return false;
    return true;
  } catch { return false; }
}

function decodeHtml(value:string) {
  return value
    .replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&')
    .replace(/&quot;/gi,'"')
    .replace(/&#39;/gi,"'")
    .replace(/&lt;/gi,'<')
    .replace(/&gt;/gi,'>');
}

function htmlToSource(html:string) {
  const meta=[];
  for(const match of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]+content=["']([^"']+)["'][^>]*>/gi)) meta.push(decodeHtml(match[1]));
  const title=html.match(/<title[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1]||'';
  const body=html.replace(/<script[\\s\\S]*?<\\/script>/gi,' ').replace(/<style[\\s\\S]*?<\\/style>/gi,' ').replace(/<noscript[\\s\\S]*?<\\/noscript>/gi,' ').replace(/<[^>]+>/g,' ');
  const cleaned=decodeHtml(body).replace(/\\s+/g,' ').trim();
  const candidates=[...meta,title,cleaned].map(v=>v.replace(/\\s+/g,' ').trim()).filter(v=>v.length>40);
  return candidates.sort((a,b)=>b.length-a.length)[0]?.slice(0,30000)||'';
}

async function fetchSourceUrl(sourceUrl:string) {
  if(!allowedSourceUrl(sourceUrl)) throw new Error('Only public http or https links can be used as a source.');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(sourceUrl,{signal:controller.signal,headers:{'User-Agent':'PostCraft Comment Intelligence/2.0'}});
    if(!response.ok) throw new Error('The source link returned HTTP '+response.status+'.');
    const contentType=response.headers.get('content-type')||'';
    if(!contentType.includes('text/html')) throw new Error('The source link is not a readable web page.');
    const html=await response.text();
    const text=htmlToSource(html);
    if(!text) throw new Error('No readable text was found at the source link.');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

async function callFreeLLM(prompt:string) {
  const provider=await getProvider(); if(!provider) return null;
  const response=await fetch(provider.baseUrl+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+provider.apiKey},body:JSON.stringify({model:provider.model,messages:[{role:'system',content:'Return only complete valid JSON. No Markdown fences. Do not invent facts.'},{role:'user',content:prompt}],max_tokens:3000,temperature:.35})});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new Error('FreeLLMAPI returned HTTP '+response.status+'.');
  return parseJson(data?.choices?.[0]?.message?.content??'');
}

async function llmJson(prompt:string) {
  try { const result=await callFreeLLM(prompt); if(result) return result; }
  catch(error) { console.error('FreeLLMAPI V2 stage failed; using Gemini:',error instanceof Error?error.message:error); if(!Deno.env.get('GEMINI_API_KEY')) throw error; }
  return callGemini(prompt);
}

Deno.serve(async request => {
  if(request.method==='OPTIONS') return new Response(null,{status:200,headers:corsHeaders});
  if(request.method!=='POST') return new Response(JSON.stringify({error:'Only POST requests are supported.'}),{status:405,headers:{...corsHeaders,'Content-Type':'application/json'}});
  const requestId=crypto.randomUUID();
  try {
    const body=await request.json() as RequestBody;
    if(!body || typeof body!=='object') return new Response(JSON.stringify({error:'Invalid request body.',request_id:requestId}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    let source=typeof body.post==='string' ? body.post.trim() : '';
    if(body.sourceUrl) {
      try {
        const linked=await fetchSourceUrl(body.sourceUrl);
        source=source && source!=='Image source' ? source+'\\n\\nSource link content:\\n'+linked : linked;
      } catch(error) {
        if(!source || source==='Image source') throw error;
        console.error('Source link fetch failed; using pasted text instead:',error instanceof Error?error.message:error);
      }
    }
    if(body.imageDataUrl) {
      const extracted=await extractImageText(body.imageDataUrl);
      source=source && source!=='Image source' ? source+'\\n\\nImage source text:\\n'+extracted : extracted;
    }
    if(!source) return new Response(JSON.stringify({error:'A post, image, or public link is required.',request_id:requestId}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    if(source.length>60000) source=source.slice(0,60000);
    const result=await runCommentIntelligenceV2({source,llmJson,voice:body.voice??null,position:body.position??'best',style:body.style??'Natural',length:body.length??'Standard',maxCandidates:8});
    if (Array.isArray(result?.comments)) {
      result.comments = result.comments.map((comment:any) => ({...comment, comment_text: typeof comment?.comment_text === 'string' ? normalizeCommentPunctuation(comment.comment_text) : comment?.comment_text}));
    }
    return new Response(JSON.stringify(result),{status:200,headers:{...corsHeaders,'Content-Type':'application/json','X-Request-ID':requestId}});
  } catch(error) {
    console.error('Comment Intelligence V2 failed',{requestId,error:error instanceof Error?error.message:String(error)});
    return new Response(JSON.stringify({error:'Comment Intelligence V2 could not complete the analysis.',message:'Please try again. If the problem continues, the AI service may be temporarily unavailable.',request_id:requestId}),{status:500,headers:{...corsHeaders,'Content-Type':'application/json'}});
  }
});