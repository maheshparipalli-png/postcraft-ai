import { createClient } from 'npm:@supabase/supabase-js@2';
import { runBatchedCommentIntelligenceV2 } from '../_shared/comment-intelligence-v2/runtime.mjs';
import { CommentProviderError, classifyHttpFailure, createRecoveryLlm, publicFailure } from '../_shared/comment-intelligence-v2/provider-recovery.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const MODEL = 'gemini-3.5-flash-lite';
const ALTERNATE_MODEL = 'gemini-3.5-flash';
const FREE_LLM_BASE_URL = 'https://freellmapi.ninety6ai.online/v1';

type RequestBody = { post?: string; platform?: string; position?: string; style?: string; length?: string; voice?: string | Record<string, unknown> | null; imageDataUrl?: string };

const MAX_REQUEST_BYTES = 4_000_000;
const MAX_POST_CHARS = 60_000;
const MAX_IMAGE_DATA_CHARS = 3_500_000;
const MAX_VOICE_CHARS = 2_500;
type AttemptOptions = {signal:AbortSignal; repair:boolean; contract:{stage?:string;schema?:Record<string,unknown>;repairInstruction?:string}};
const positions = new Set(['best', 'Agree', 'Partially Agree', 'Disagree', 'Add a Different Perspective', 'Challenge the Assumption', 'Ask a Question']);
const styles = new Set(['Natural', 'Thought-Provoking', 'Bold', 'Witty', 'Storytelling', 'Crunchy']);
const lengths = new Set(['Quick', 'Standard', 'Thoughtful']);

function b64(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

async function decrypt(value: string, secret: string) {
  const [ivText, tagText, ciphertextText, extra] = value.split('.');
  if (!ivText || !tagText || !ciphertextText || extra !== undefined) {
    throw new Error('Stored FreeLLMAPI credential is invalid.');
  }
  const keyBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret.trim()));
  const key = await crypto.subtle.importKey('raw', keyBytes, {name:'AES-GCM'}, false, ['decrypt']);
  const ciphertext = b64(ciphertextText);
  const tag = b64(tagText);
  const authenticatedCiphertext = new Uint8Array(ciphertext.length + tag.length);
  authenticatedCiphertext.set(ciphertext);
  authenticatedCiphertext.set(tag, ciphertext.length);
  const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(ivText)}, key, authenticatedCiphertext);
  return new TextDecoder().decode(clear);
}

async function getProvider(signal:AbortSignal) {
  const url=Deno.env.get('SUPABASE_URL'), serviceRoleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), secret=Deno.env.get('FREELLMAPI_ENCRYPTION_KEY') || Deno.env.get('AI_CONFIG_ENCRYPTION_KEY');
  if (!url || !serviceRoleKey || !secret) return null;
  const client=createClient(url,serviceRoleKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.from('ai_provider_configs').select('base_url,model,encrypted_api_key,is_active').eq('provider','freellmapi').abortSignal(signal).maybeSingle();
  if(signal.aborted) throw signal.reason;
  if (error || !data?.encrypted_api_key || data.is_active!==true) return null;
  const baseUrl=typeof data.base_url==='string' ? data.base_url.replace(/\/$/,'') : FREE_LLM_BASE_URL;
  if (baseUrl!==FREE_LLM_BASE_URL) return null;
  return {baseUrl,model:typeof data.model==='string'&&data.model.trim()?data.model.trim():'auto:smart',apiKey:await decrypt(data.encrypted_api_key,secret)};
}

function parseJson(text: string) {
  const cleaned=text.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/^\s*\`\`\`(?:json)?\s*/i,'').replace(/\s*\`\`\`\s*$/i,'').trim();
  const start=cleaned.search(/[\[{]/); if(start<0) throw new Error('AI response did not contain JSON.');
  const opening=cleaned[start], closing=opening==='{'?'}':']'; let depth=0,inString=false,escaped=false;
  for(let i=start;i<cleaned.length;i++){const c=cleaned[i];if(inString){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')inString=false;continue;}if(c==='"'){inString=true;continue;}if(c===opening)depth++;else if(c===closing&&--depth===0)return JSON.parse(cleaned.slice(start,i+1));}
  throw new Error('AI response contained incomplete JSON.');
}

function attemptPrompt(prompt:string,options:AttemptOptions) {
  return options.repair ? prompt+'\n\n'+(options.contract.repairInstruction || 'Return a fresh complete valid JSON object only.') : prompt;
}

async function callGemini(model:string,prompt:string,options:AttemptOptions) {
  const apiKey=Deno.env.get('GEMINI_API_KEY'); if(!apiKey) throw new CommentProviderError('not_configured','Gemini is not configured.');
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},body:JSON.stringify({contents:[{parts:[{text:attemptPrompt(prompt,options)}]}],generationConfig:{responseMimeType:'application/json',...(options.contract.schema?{responseJsonSchema:options.contract.schema}:{}),temperature:options.repair?0:.25,maxOutputTokens:4000,thinkingConfig:{thinkingLevel:'minimal'}}}),signal:options.signal});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new CommentProviderError(classifyHttpFailure(response.status,data?.error?.message),'Gemini HTTP '+response.status);
  if(data?.candidates?.[0]?.finishReason==='MAX_TOKENS') throw new CommentProviderError('invalid_response','Gemini response was truncated.');
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  return parseJson(parts.filter((part: { thought?: boolean }) => !part.thought).map((part: { text?: string }) => part.text ?? '').join(''));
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
    }),
    signal:AbortSignal.timeout(35_000),
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data?.error?.message||'Image text extraction failed.');
  const text=data?.candidates?.[0]?.content?.parts?.map((part: unknown) => {
    if (typeof part !== 'object' || part === null || !('text' in part)) return '';
    return typeof part.text === 'string' ? part.text : '';
  }).join(' ').trim();
  if(!text) throw new Error('No readable post text was found in the image.');
  return text;
}

async function authorizeCaller(request: Request): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!url || !serviceRoleKey) return { ok: false, status: 503, error: 'CommentCraft authorization is unavailable.' };
  if (!token) return { ok: false, status: 401, error: 'Authentication required.' };

  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return { ok: false, status: 401, error: 'Authentication required.' };

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role,account_status')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (profileError) return { ok: false, status: 503, error: 'Account access could not be verified.' };
  if (!profile || profile.account_status !== 'active') return { ok: false, status: 403, error: 'This account cannot use CommentCraft.' };
  if (profile.role === 'admin' || profile.role === 'super_admin') return { ok: true };

  const { data: subscription, error: subscriptionError } = await admin
    .from('billing_subscriptions')
    .select('status,trial_ends_at,grace_ends_at')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (subscriptionError) return { ok: false, status: 503, error: 'Billing access could not be verified.' };

  const now = Date.now();
  const trialEndsAt = Date.parse(subscription?.trial_ends_at || '');
  const graceEndsAt = Date.parse(subscription?.grace_ends_at || '');
  const trialActive = subscription?.status === 'trialing' &&
    Number.isFinite(trialEndsAt) && trialEndsAt > now;
  const graceActive = (
    subscription?.status === 'grace' ||
    (subscription?.status === 'trialing' && Number.isFinite(trialEndsAt) && trialEndsAt <= now)
  ) && Number.isFinite(graceEndsAt) && graceEndsAt > now;
  if (subscription?.status !== 'active' && !trialActive && !graceActive) {
    return { ok: false, status: 402, error: 'An active trial, grace period, or subscription is required to use CommentCraft.' };
  }
  return { ok: true };
}

async function callFreeLLM(prompt:string,options:AttemptOptions) {
  const provider=await getProvider(options.signal); if(!provider) throw new CommentProviderError('not_configured','FreeLLMAPI is not configured.');
  const response=await fetch(provider.baseUrl+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+provider.apiKey},body:JSON.stringify({model:provider.model,messages:[{role:'system',content:'Return only complete valid JSON. No Markdown fences. Do not invent facts.'},{role:'user',content:attemptPrompt(prompt,options)}],...(!options.repair?{response_format:{type:'json_object'}}:{}),max_tokens:4000,temperature:options.repair?0:.25}),signal:options.signal});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new CommentProviderError(classifyHttpFailure(response.status,data?.error?.message),'FreeLLMAPI HTTP '+response.status);
  if(data?.choices?.[0]?.finish_reason==='length') throw new CommentProviderError('invalid_response','FreeLLMAPI response was truncated.');
  return parseJson(data?.choices?.[0]?.message?.content??'');
}

function createRequestLlm(requestId:string, budgetMs:number) {
  return createRecoveryLlm({
    budgetMs,
    routes:[
      {id:MODEL,timeoutMs:8000,run:(prompt:string,options:AttemptOptions)=>callGemini(MODEL,prompt,options)},
      {id:'freellmapi',timeoutMs:8000,run:callFreeLLM},
      {id:ALTERNATE_MODEL,timeoutMs:8000,run:(prompt:string,options:AttemptOptions)=>callGemini(ALTERNATE_MODEL,prompt,options)},
    ],
    onAttempt:(attempt:Record<string,unknown>)=>console.log('CommentCraft provider attempt',{requestId,...attempt}),
  });
}

Deno.serve(async request => {
  const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Only POST requests are supported.' }), { status: 405, headers: jsonHeaders });

  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  let stage = 'authorization';
  try {
    const authorization = await authorizeCaller(request);
    if (!authorization.ok) {
      return new Response(JSON.stringify({ error: authorization.error, request_id: requestId, stage }), { status: authorization.status, headers: jsonHeaders });
    }

    stage = 'request_validation';
    const declaredLength = Number(request.headers.get('content-length') || 0);
    if (declaredLength > MAX_REQUEST_BYTES) {
      return new Response(JSON.stringify({ error: 'Request is too large.', request_id: requestId, stage }), { status: 413, headers: jsonHeaders });
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
      return new Response(JSON.stringify({ error: 'Request is too large.', request_id: requestId, stage }), { status: 413, headers: jsonHeaders });
    }

    let body: RequestBody;
    try {
      body = JSON.parse(rawBody) as RequestBody;
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return new Response(JSON.stringify({ error: 'Invalid request body.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }

    const extra = body as RequestBody & { sourceUrl?: unknown };
    if (typeof extra.sourceUrl === 'string' && extra.sourceUrl.trim()) {
      return new Response(JSON.stringify({ error: 'Send source links through the authenticated CommentCraft app.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }

    let source = typeof body.post === 'string' ? body.post.trim() : '';
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    if (source.length > MAX_POST_CHARS) {
      return new Response(JSON.stringify({ error: 'Post text is too long.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }
    if (imageDataUrl && (!/^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(imageDataUrl) || imageDataUrl.length > MAX_IMAGE_DATA_CHARS)) {
      return new Response(JSON.stringify({ error: 'The image is too large or has an unsupported format.', request_id: requestId, stage }), { status: 413, headers: jsonHeaders });
    }
    if (!source && !imageDataUrl) {
      return new Response(JSON.stringify({ error: 'Post text or an image is required.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }

    const option = (value: unknown, allowed: Set<string>, fallback: string) =>
      value === undefined || value === null || value === '' ? fallback :
      typeof value === 'string' && allowed.has(value) ? value : null;
    const position = option(body.position, positions, 'best');
    const style = option(body.style, styles, 'Natural');
    const length = option(body.length, lengths, 'Standard');
    if (!position || !style || !length) {
      return new Response(JSON.stringify({ error: 'Invalid CommentCraft options.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }
    const voice = body.voice ?? null;
    if (voice !== null && typeof voice !== 'string' && (typeof voice !== 'object' || Array.isArray(voice))) {
      return new Response(JSON.stringify({ error: 'Invalid voice profile.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }
    if (voice !== null && JSON.stringify(voice).length > MAX_VOICE_CHARS) {
      return new Response(JSON.stringify({ error: 'Voice profile is too long.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }

    if (imageDataUrl) {
      stage = 'image_extraction';
      const extracted = await extractImageText(imageDataUrl);
      source = source && source !== 'Image source' ? source + '\n\nImage source text:\n' + extracted : extracted;
    }
    if (!source) {
      return new Response(JSON.stringify({ error: 'A post or readable image is required.', request_id: requestId, stage }), { status: 400, headers: jsonHeaders });
    }
    if (source.length > MAX_POST_CHARS) source = source.slice(0, MAX_POST_CHARS);

    stage = 'comment_intelligence';
    const result = await runBatchedCommentIntelligenceV2({
      source,
      llmJson: createRequestLlm(requestId, Math.max(0,46_000-(Date.now()-startedAt))),
      voice,
      position,
      style,
      length,
      maxCandidates: 3,
    });
    return new Response(JSON.stringify(result), { status: 200, headers: { ...jsonHeaders, 'X-Request-ID': requestId } });
  } catch (error) {
    const failure = publicFailure(error);
    console.error('Comment Intelligence V2 failed', { requestId, stage, kind: failure.kind, attempts: error instanceof CommentProviderError ? error.attempts : undefined });
    return new Response(JSON.stringify({
      error: failure.message,
      error_code: failure.kind,
      request_id: requestId,
      stage,
    }), { status: failure.status, headers: { ...jsonHeaders, 'X-Request-ID': requestId } });
  }
});
