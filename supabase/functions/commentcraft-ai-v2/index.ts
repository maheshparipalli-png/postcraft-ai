import { createClient } from 'npm:@supabase/supabase-js@2';
import { runCommentIntelligenceV2 } from '../commentcraft-ai/intelligence-v2.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const MODEL = 'gemini-3.8-flash';
const FREE_LLM_BASE_URL = 'https://freellmapi.ninety6ai.online/v1';

type RequestBody = { post?: string; platform?: string; position?: string; style?: string; length?: string; voice?: Record<string, unknown> | null };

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
    if(!body || typeof body.post!=='string' || !body.post.trim()) return new Response(JSON.stringify({error:'A LinkedIn post is required.',request_id:requestId}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    if(body.post.length>60000) return new Response(JSON.stringify({error:'The post is too long.',request_id:requestId}),{status:413,headers:{...corsHeaders,'Content-Type':'application/json'}});
    const result=await runCommentIntelligenceV2({source:body.post.trim(),llmJson,voice:body.voice??null,position:body.position??'best',style:body.style??'Natural',length:body.length??'Standard',maxCandidates:8});
    return new Response(JSON.stringify(result),{status:200,headers:{...corsHeaders,'Content-Type':'application/json','X-Request-ID':requestId}});
  } catch(error) {
    console.error('Comment Intelligence V2 failed',{requestId,error:error instanceof Error?error.message:String(error)});
    return new Response(JSON.stringify({error:'Comment Intelligence V2 could not complete the analysis.',message:'Please try again. If the problem continues, the AI service may be temporarily unavailable.',request_id:requestId}),{status:500,headers:{...corsHeaders,'Content-Type':'application/json'}});
  }
});