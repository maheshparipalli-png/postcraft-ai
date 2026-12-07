import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { validateQueueSnapshot } from "@/lib/comment-intelligence-v2/queue-sync";
const unavailable=()=>NextResponse.json({error:"Account queue storage is not available yet. Your browser queue remains unchanged."},{status:503});
const conflict=()=>NextResponse.json({error:"The account queue changed on another device. Load and merge it before saving again."},{status:409});
const table="comment_review_queues";
export async function GET(){
  const access=await getBillingAccess();if(!access.authenticated||!access.allowed||!access.user)return NextResponse.json({error:"Authentication and active subscription required."},{status:access.authenticated?402:401});
  const supabase=await createClient();
  const {data,error}=await supabase.from(table).select("items,interests,revision,updated_at").eq("user_id",access.user.id).maybeSingle();
  if(error)return unavailable();
  if(!data)return NextResponse.json({items:[],interests:"",revision:0});
  const snapshot=validateQueueSnapshot({items:data.items,interests:data.interests,revision:data.revision,updatedAt:data.updated_at});
  return snapshot?NextResponse.json(snapshot):unavailable();
}
export async function PUT(request:Request){
  const access=await getBillingAccess();if(!access.authenticated||!access.allowed||!access.user)return NextResponse.json({error:"Authentication and active subscription required."},{status:access.authenticated?402:401});
  const body=await request.text();if(body.length>850000)return NextResponse.json({error:"The queue is too large to save."},{status:413});
  let parsed:unknown;try{parsed=JSON.parse(body);}catch{return NextResponse.json({error:"Invalid queue data."},{status:400});}
  const snapshot=validateQueueSnapshot(parsed);if(!snapshot)return NextResponse.json({error:"Invalid queue data. Existing account queue is unchanged."},{status:400});
  const supabase=await createClient(),revision=snapshot.revision+1,updated_at=new Date().toISOString();
  const row={items:snapshot.items,interests:snapshot.interests,revision,updated_at};
  if(snapshot.revision===0){
    const {error}=await supabase.from(table).insert({user_id:access.user.id,...row});
    if(error)return error.code==="23505"?conflict():unavailable();
  }else{
    const {data,error}=await supabase.from(table).update(row).eq("user_id",access.user.id).eq("revision",snapshot.revision).select("revision").maybeSingle();
    if(error)return unavailable();if(!data)return conflict();
  }
  return NextResponse.json({revision,updatedAt:updated_at});
}
