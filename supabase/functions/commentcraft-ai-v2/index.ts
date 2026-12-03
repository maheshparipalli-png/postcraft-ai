import { createClient } from 'npm:@supabase/supabase-js@2';
import { runCommentIntelligenceV2 } from '../_shared/comment-intelligence-v2-runtime.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const MODEL = 'gemini-3.8-flash';
const FREE_LLM_BASE_URL = 'https://freellmapi.ninety6ai.online/v1';

type RequestBody = { post?: string; platform?: string; position?: string; style?: string; length?: string; voice?: Record<string, unknown> | null; imageDataUrl?: string };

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
  const {data,error}=await client.from('ai_provider_configs').select('base_url,model,encrypted_api_key,last_test_status,is_active').eq('provider','freellmapi').maybeSingle();
  if (error || !data?.encrypted_api_key || data.last_test_status!=='success' || data.is_active!==true) return null;
  const baseUrl=typeof data.base_url==='string' ? data.base_url.replace(/\/$/,'') : FREE_LLM_BASE_URL;
  if (baseUrl!==FREE_LLM_BASE_URL) return null;
  return {baseUrl,model:typeof data.model==='string'&&data.model.trim()?data.model.trim():'auto:smart',apiKey:await decrypt(data.encrypted_api_key,secret)};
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

async function callGeminiSource(parts: Array<Record<string, unknown>>, tools?: Array<Record<string, unknown>>) {
  const apiKey=Deno.env.get('GEMINI_API_KEY'); if(!apiKey) throw new Error('AI service is not configured for image/link input.');
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent?key='+apiKey,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts}],tools,generationConfig:{temperature:.1,maxOutputTokens:5000}})});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new Error(data?.error?.message||'Gemini source reading failed with status '+response.status);
  const text=data?.candidates?.[0]?.content?.parts?.map((part: {text?:string})=>part?.text||'').join(' ').trim();
  if(!text) throw new Error('Gemini could not read content from the supplied source.');
  return text;
}

function extractUrls(value: string) {
  return Array.from(value.matchAll(/https?:\/\/[^\s<>()]+/gi)).map(match=>match[0].replace(/[),.;!?]+$/,'')).filter((url,index,all)=>all.indexOf(url)===index).slice(0,3);
}

async function resolveExternalSource(post: string, imageDataUrl?: string) {
  let source=post.trim();
  if(imageDataUrl) {
    const match=imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/i);
    if(!match) throw new Error('The attached image format is not supported.');
    const extracted=await callGeminiSource([
      {text:'Read this image as a source document. Transcribe all visible post text accurately, preserving paragraphs and punctuation. Ignore browser chrome, buttons, profile navigation, and decorative elements. Return only the visible post content.'},
      {inline_data:{mime_type:match[1],data:match[2]}}
    ]);
    source=source ? source+'\\n\\n[Image source]\\n'+extracted : extracted;
  }
  const urls=extractUrls(source);
  if(urls.length) {
    const resolved=[];
    for(const url of urls) {
      const extracted=await callGeminiSource([
        {text:'Read the public webpage at this URL and extract the main post/article content that a user would want Comment Intelligence to analyze. Ignore navigation, cookie banners, ads, comments, and unrelated sidebar content. Preserve the author’s actual wording as closely as possible. If the page cannot be accessed, say URL_ACCESS_FAILED only.'},
        {text:url}
      ],[{url_context:{}}]);
      if(extracted.trim()==='URL_ACCESS_FAILED') throw new Error('We could not read that link. If it requires login or is not publicly accessible, paste the post text or an image instead.');
      resolved.push('[Linked source: '+url+']\\n'+extracted);
    }
    source=source+'\\n\\n'+resolved.join('\\n\\n');
  }
  return source.trim();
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
    if(!body || typeof body!=='object') return new Response(JSON.stringify({error:'Invalid request.',request_id:requestId}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    const post=typeof body.post==='string' ? body.post : '';
    const imageDataUrl=typeof body.imageDataUrl==='string' ? body.imageDataUrl : '';
    if(!post.trim() && !imageDataUrl) return new Response(JSON.stringify({error:'A LinkedIn post, public link, or image is required.',request_id:requestId}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    if(post.length>60000) return new Response(JSON.stringify({error:'The post is too long.',request_id:requestId}),{status:413,headers:{...corsHeaders,'Content-Type':'application/json'}});
    if(imageDataUrl.length>5000000) return new Response(JSON.stringify({error:'The image is too large.',request_id:requestId}),{status:413,headers:{...corsHeaders,'Content-Type':'application/json'}});
    const source=await resolveExternalSource(post,imageDataUrl||undefined);
    const result=await runCommentIntelligenceV2({source,llmJson,voice:body.voice??null,position:body.position??'best',style:body.style??'Natural',length:body.length??'Standard',maxCandidates:8});
    return new Response(JSON.stringify(result),{status:200,headers:{...corsHeaders,'Content-Type':'application/json','X-Request-ID':requestId}});
  } catch(error) {
    console.error('Comment Intelligence V2 failed',{requestId,error:error instanceof Error?error.message:String(error)});
    return new Response(JSON.stringify({error:'Comment Intelligence V2 could not complete the analysis.',message:'Please try again. If the problem continues, the AI service may be temporarily unavailable.',request_id:requestId}),{status:500,headers:{...corsHeaders,'Content-Type':'application/json'}});
  }
});