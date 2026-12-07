"use client";
import { useState } from "react";
import ScreenshotExtractor from "./ScreenshotExtractor";
import AccountQueueSync from "./AccountQueueSync";
import { appendReviewLinks, MAX_QUEUE, parseReviewLinks, sortReviewItems, updateReviewSource, type ReviewItem, type ReviewStatus } from "@/lib/comment-intelligence-v2/review-queue";
const statusLabels:Record<ReviewStatus,string>={new:"Awaiting source","needs-text":"Needs pasted text",ready:"Ready to review",reviewed:"AI reviewed",drafted:"Comments drafted",engaged:"Engaged manually",skipped:"Skipped"};
const style="rounded-full border border-neutral-300 px-3 py-2 text-xs font-semibold disabled:opacity-50";
type Props={items:ReviewItem[];onChange:(fn:(items:ReviewItem[])=>ReviewItem[])=>void;onCompose:(item:ReviewItem)=>void;interests:string;onInterests:(value:string)=>void};
function ReviewCard({item,busy,onUpdate,onReview,onCompose,onRemove}:{item:ReviewItem;busy:boolean;onUpdate:(item:ReviewItem)=>void;onReview:(item:ReviewItem,action:string)=>void;onCompose:(item:ReviewItem)=>void;onRemove:()=>void}){
  const [editing,setEditing]=useState(!item.text&&!item.url);
  const [text,setText]=useState(item.text);
  const [author,setAuthor]=useState(item.author);
  const [confirmRemove,setConfirmRemove]=useState(false);
  const closed=item.status==="engaged"||item.status==="skipped";
  function beginEdit(){setText(item.text);setAuthor(item.author);setEditing(true);}
  return <article className="rounded-xl border border-neutral-200 bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-neutral-500">{statusLabels[item.status]}</p><h3 className="mt-1 font-serif text-xl">{item.author|| (item.text?item.text.slice(0,75)+(item.text.length>75?"…":""):"LinkedIn post")}</h3>{!item.author&&<p className="text-[11px] text-neutral-500">Author not supplied</p>}{item.url&&<><a className="mt-1 block max-w-md truncate text-xs text-[#175c49] underline" href={item.url} target="_blank" rel="noreferrer">Open original LinkedIn post ↗</a><p className="max-w-xs truncate text-[10px] text-neutral-500" title={item.url}>{item.url.replace("https://www.linkedin.com","")}</p></>}</div>{item.assessment&&<div title="Estimated opportunity, not predicted engagement" className="rounded-lg bg-[#e5efe8] px-3 py-2 text-center text-[#175c49]"><p className="font-semibold text-xl">{item.assessment.score}<span className="text-xs">/100</span></p><p className="text-[10px]">AI opportunity</p></div>}</div>
    {item.assessment&&<div className="mt-4 rounded-lg bg-[#f7f6f2] p-3 text-sm leading-6"><p className="font-medium">{item.assessment.summary}</p><p className="mt-2 text-xs text-neutral-600"><strong>Why respond:</strong> {item.assessment.reason}</p><p className="mt-1 text-xs text-neutral-600"><strong>Possible angle:</strong> {item.assessment.angle}</p></div>}
    {item.text&&<details className="mt-3 text-sm text-neutral-600" open={!item.assessment&&!editing}><summary className="cursor-pointer text-xs font-semibold">{item.source==="public"?"Publicly retrieved text — verify against original":"Pasted post text"}</summary><p className="mt-2 whitespace-pre-wrap break-words max-h-64 overflow-y-auto">{item.text}</p></details>}
    {item.error&&<p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">{item.error}</p>}
    {editing&&<div className="mt-4 grid gap-2"><label className="text-xs font-medium">Author (optional)<input maxLength={100} value={author} onChange={e=>setAuthor(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 p-2 text-sm" /></label><label className="text-xs font-medium">Paste original post text<textarea maxLength={12000} value={text} onChange={e=>setText(e.target.value)} className="mt-1 min-h-28 w-full rounded-lg border border-neutral-300 p-3 text-sm" /></label><ScreenshotExtractor disabled={busy} onUse={extracted=>setText(current=>current.trim()?current.trim()+"\n\n"+extracted:extracted)}/><div className="flex gap-2"><button type="button" className={style+" bg-neutral-900 text-white"} disabled={!text.trim()||busy} onClick={()=>{onUpdate(updateReviewSource(item,text,author));setEditing(false);}}>Save source</button><button type="button" className={style} onClick={()=>setEditing(false)}>Cancel</button></div></div>}
    <div className="mt-4 flex flex-wrap gap-2">
      {!closed&&<><button type="button" className={style} disabled={busy} onClick={beginEdit}>{item.text?"Edit source":"Paste post text"}</button>{!item.text&&item.url&&<button type="button" className={style} disabled={busy} onClick={()=>onReview(item,"retrieve")}>Retrieve public text</button>}{item.text&&<button type="button" className={style} disabled={busy} onClick={()=>onReview(item,"rank")}>{item.assessment?"Reassess":"AI review"}</button>}{item.text&&<button type="button" className={style+" bg-[#175c49] text-white"} disabled={busy} onClick={()=>onCompose(item)}>{item.status==="drafted"?"Open comment editor":"Generate comments"}</button>}<button type="button" className={style} disabled={busy} onClick={()=>onUpdate({...item,status:"skipped"})}>Skip</button>{item.status==="drafted"&&<button type="button" className={style} disabled={busy} onClick={()=>onUpdate({...item,status:"engaged"})}>Mark engaged manually</button>}</>}
      {closed&&<button type="button" className={style} disabled={busy} onClick={()=>onUpdate({...item,status:item.assessment?"reviewed":item.text?"ready":"new"})}>Reopen</button>}
      {confirmRemove?<><button type="button" className={style+" text-red-800"} disabled={busy} onClick={onRemove}>Confirm remove</button><button type="button" className={style} onClick={()=>setConfirmRemove(false)}>Cancel removal</button></>:<button type="button" className={style+" text-neutral-500"} disabled={busy} onClick={()=>setConfirmRemove(true)}>Remove</button>}
    </div>
  </article>;
}
export default function ReviewQueue({items,onChange,onCompose,interests,onInterests}:Props){
  const [links,setLinks]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState("");
  const [filter,setFilter]=useState<"active"|"all"|"closed">("active");
  const visible=sortReviewItems(items).filter(item=>filter==="all"||(filter==="closed"?item.status==="engaged"||item.status==="skipped":item.status!=="engaged"&&item.status!=="skipped"));
  function patch(item:ReviewItem){onChange(current=>current.map(i=>i.id===item.id?item:i));}
  function add(){
    const urls=parseReviewLinks(links);
    if(!urls.length){setNotice("Paste one or more public LinkedIn post URLs, not profile or feed links.");return;}
    const next=appendReviewLinks(items,urls,()=>crypto.randomUUID(),new Date().toISOString());
    const count=next.length-items.length;
    onChange(()=>next);setLinks("");setNotice(count?("Added "+count+" unique post"+(count===1?"":"s")+". Duplicate and invalid links ignored."):"No new links added; duplicates or queue limit reached.");
    setFilter("active");
  }
  function addText(){if(items.length>=MAX_QUEUE){setNotice("Queue is full. Remove an item first.");return;}onChange(current=>[...current,{id:crypto.randomUUID(),url:"",author:"",text:"",status:"new",addedAt:new Date().toISOString(),source:"link"}]);setFilter("active");}
  async function review(item:ReviewItem,action:string){
    setBusy(item.id);setNotice("");
    try{
      const response=await fetch("/api/commentcraft-review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,text:item.text,url:item.url,author:item.author,interests}),signal:AbortSignal.timeout(65000)});
      const data=await response.json().catch(()=>({}));
      if(!response.ok){patch({...item,text:item.text|| (typeof data.text==="string"?data.text:""),source:data.source||item.source,status:data.needsText?"needs-text":item.status,error:data.error||"Could not review this item."});return;}
      patch({...item,text:item.text||data.text||"",source:item.source==="public"?"public":data.source||item.source,status:action==="retrieve"?"ready":item.status==="drafted"?"drafted":"reviewed",assessment:data.assessment||item.assessment,error:undefined});
    }catch{patch({...item,error:"Review could not complete. Please try again."});}finally{setBusy("");}
  }
  return <section aria-label="CommentCraft Review Queue" className="space-y-5 pb-10">
    <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-7"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[.18em] font-semibold text-[#175c49]">Review Queue V1</p><h2 className="mt-2 font-serif text-3xl">Engage with intention</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">Collect LinkedIn posts, examine the source, and prioritize meaningful discussions. Nothing is posted automatically. Queue and interests are saved in this browser; account storage is optional.</p></div><span className="text-xs text-neutral-500">{items.length}/{MAX_QUEUE} items</span></div>
    <label className="mt-5 block text-xs font-semibold">Add multiple LinkedIn post links<textarea value={links} onChange={e=>setLinks(e.target.value)} placeholder="Paste one URL per line" maxLength={30000} className="mt-2 min-h-24 w-full rounded-lg border border-neutral-300 p-3 text-sm font-normal"/></label>
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={add} disabled={!!busy||!links.trim()} className={style+" bg-neutral-900 text-white"}>Add links to queue</button><button type="button" onClick={addText} disabled={!!busy} className={style}>Add pasted post</button></div>
    <label className="mt-5 block text-xs font-semibold">Professional interests (optional)<input value={interests} maxLength={500} onChange={e=>onInterests(e.target.value)} placeholder="e.g. AI, leadership, digital transformation" className="mt-2 w-full rounded-lg border border-neutral-300 p-3 text-sm font-normal"/></label>
    {notice&&<p role="status" className="mt-3 text-xs text-neutral-600">{notice}</p>}
    </div>
    <AccountQueueSync items={items} interests={interests} onMerge={(combined,topics)=>{onChange(()=>combined);onInterests(topics);}}/>
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-2">{(["active","all","closed"] as const).map(f=><button key={f} type="button" aria-pressed={filter===f} className={style+(filter===f?" bg-neutral-900 text-white":" bg-white")} onClick={()=>setFilter(f)}>{f==="active"?"Active queue":f==="all"?"All items":"Completed / skipped"}</button>)}</div><p className="text-xs text-neutral-500">Ranked by AI opportunity, not predicted likes or comments.</p></div>
    {busy&&<p role="status" className="text-xs font-semibold text-[#175c49]">Reviewing selected post…</p>}
    {!visible.length?<p className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500">No items in this view. Add links or paste an original post to start.</p>:<div className="grid gap-4 lg:grid-cols-2">{visible.map(item=><ReviewCard key={item.id} item={item} busy={!!busy} onUpdate={patch} onReview={(item,action)=>void review(item,action)} onCompose={onCompose} onRemove={()=>onChange(current=>current.filter(i=>i.id!==item.id))}/>)}</div>}
  </section>;
}
