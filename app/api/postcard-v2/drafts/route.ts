import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNT_DRAFT_LIMIT, validateAccountDraft, validDraftId, validRevision } from "@/lib/postcard/account-drafts";
const table="postcard_v2_drafts";
const unavailable=()=>NextResponse.json({error:"Account drafts are unavailable. Your browser drafts remain unchanged."},{status:503});
const conflict=()=>NextResponse.json({error:"A newer account version exists. Open the account copy first; local edits will be preserved separately."},{status:409});
async function owner(){
  const auth=await getBillingAccess();
  return auth.authenticated&&auth.allowed&&auth.user?{userId:auth.user.id,supabase:await createClient()}:null;
}
export async function GET(request:Request){
  const account=await owner();if(!account)return NextResponse.json({error:"Authentication and active subscription required."},{status:401});
  const id=new URL(request.url).searchParams.get("id");
  const {supabase,userId}=account;
  if(id){
    if(!validDraftId(id))return NextResponse.json({error:"Invalid draft id."},{status:400});
    const {data,error}=await supabase.from(table).select("draft,revision,updated_at").eq("user_id",userId).eq("draft_id",id).maybeSingle();
    if(error)return unavailable();if(!data)return NextResponse.json({error:"Account draft not found."},{status:404});
    const draft=validateAccountDraft(data.draft);if(!draft)return unavailable();
    return NextResponse.json({draft:{...draft,accountRevision:data.revision},revision:data.revision,updatedAt:data.updated_at});
  }
  const carouselOnly=new URL(request.url).searchParams.get("type")==="carousel";
  if(carouselOnly){
    const {data,error}=await supabase.from(table).select("draft,draft_id,title,origin,status,revision,updated_at").eq("user_id",userId).order("updated_at",{ascending:false}).limit(ACCOUNT_DRAFT_LIMIT);
    if(error)return unavailable();
    const rows=(data||[]).filter(row=>Boolean(validateAccountDraft(row.draft)?.carousel?.enabled));
    return NextResponse.json({drafts:rows.map(row=>({id:row.draft_id,title:row.title,origin:row.origin,status:row.status,revision:row.revision,updatedAt:row.updated_at}))});
  }
  const {data,error}=await supabase.from(table).select("draft_id,title,origin,status,revision,updated_at").eq("user_id",userId).order("updated_at",{ascending:false}).limit(ACCOUNT_DRAFT_LIMIT);
  if(error)return unavailable();
  return NextResponse.json({drafts:(data||[]).map(row=>({id:row.draft_id,title:row.title,origin:row.origin,status:row.status,revision:row.revision,updatedAt:row.updated_at}))});
}
export async function PUT(request:Request){
  const account=await owner();if(!account)return NextResponse.json({error:"Authentication and active subscription required."},{status:401});
  const text=await request.text();if(new TextEncoder().encode(text).length>450000)return NextResponse.json({error:"Draft is too large to save to the account."},{status:413});
  let body;try{body=JSON.parse(text);}catch{return NextResponse.json({error:"Invalid request."},{status:400});}
  const draft=validateAccountDraft(body?.draft),expected=body?.expectedRevision;
  if(!draft||!validRevision(expected))return NextResponse.json({error:"Invalid draft or revision. Browser copy is unchanged."},{status:400});
  const {supabase,userId}=account,revision=expected+1,updated_at=new Date().toISOString();
  const row={draft:{...draft,updatedAt:updated_at},revision,updated_at};
  if(expected===0){
    const {count,error:countError}=await supabase.from(table).select("draft_id",{count:"exact",head:true}).eq("user_id",userId);
    if(countError)return unavailable();if((count||0)>=ACCOUNT_DRAFT_LIMIT)return NextResponse.json({error:"Account draft limit reached. Remove an account draft before saving another."},{status:409});
    const {error}=await supabase.from(table).insert({user_id:userId,draft_id:draft.id,...row});
    if(error)return error.code==="23505"?conflict():unavailable();
  }else{
    let query=supabase.from(table).update(row).eq("user_id",userId).eq("draft_id",draft.id).eq("revision",expected);
    if(draft.status==="draft")query=query.eq("status","draft");
    const {data,error}=await query.select("revision").maybeSingle();
    if(error)return unavailable();if(!data)return conflict();
  }
  return NextResponse.json({revision,updatedAt:updated_at});
}
export async function DELETE(request:Request){
  const account=await owner();if(!account)return NextResponse.json({error:"Authentication and active subscription required."},{status:401});
  const body=await request.json().catch(()=>null);
  if(!validDraftId(body?.id)||!validRevision(body?.revision)||body.revision===0)return NextResponse.json({error:"Invalid account draft or revision."},{status:400});
  const {data,error}=await account.supabase.from(table).delete().eq("user_id",account.userId).eq("draft_id",body.id).eq("revision",body.revision).eq("status","draft").select("draft_id").maybeSingle();
  if(error)return unavailable();if(!data)return conflict();return NextResponse.json({ok:true});
}
