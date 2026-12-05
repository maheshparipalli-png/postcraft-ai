"use client";
import { useState } from "react";
import { mergeAccountQueue, type QueueSnapshot } from "@/lib/comment-intelligence-v2/queue-sync";
import type { ReviewItem } from "@/lib/comment-intelligence-v2/review-queue";
type Props={items:ReviewItem[];interests:string;onMerge:(items:ReviewItem[],interests:string)=>void};
export default function AccountQueueSync({items,interests,onMerge}:Props){
  const [snapshot,setSnapshot]=useState<QueueSnapshot|null>(null);
  const [merged,setMerged]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const button="rounded-full border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50";
  async function check(){
    setBusy(true);setMessage("");setSnapshot(null);setMerged(false);
    try{const r=await fetch("/api/commentcraft-queue",{cache:"no-store"});const data=await r.json();if(!r.ok)throw new Error(data.error||"Account queue unavailable.");
      setSnapshot(data);setMerged(data.revision===0);setMessage(data.revision===0?"No account queue yet. Save this browser's queue if you want to make it available on other devices.":"Account queue found. Load and merge before saving to avoid replacing existing work.");
    }catch(e){setMessage(e instanceof Error?e.message:"Account storage unavailable. Browser queue unchanged.");}finally{setBusy(false);}
  }
  function merge(){
    if(!snapshot)return;
    const combined=mergeAccountQueue(items,snapshot.items);
    if(!combined){setMessage("The combined queues exceed 40 items. Remove some browser items before merging.");return;}
    onMerge(combined,interests||snapshot.interests);setMerged(true);setMessage("Account posts merged with this browser. Account versions were kept for duplicate posts. Save to account when ready.");
  }
  async function save(){
    if(!snapshot||!merged)return;
    setBusy(true);setMessage("");
    try{const r=await fetch("/api/commentcraft-queue",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({items,interests,revision:snapshot.revision})});const data=await r.json();
      if(!r.ok){if(r.status===409){setSnapshot(null);setMerged(false);}throw new Error(data.error||"Unable to save account queue.");}
      setSnapshot({items,interests,revision:data.revision,updatedAt:data.updatedAt});setMessage("Queue saved to your account. On another device, check account storage and load the queue.");
    }catch(e){setMessage(e instanceof Error?e.message:"Save failed. Browser queue unchanged.");}finally{setBusy(false);}
  }
  return <div className="rounded-xl border border-neutral-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Account storage (manual sync)</h3><p className="mt-1 text-xs leading-5 text-neutral-600">Your browser queue remains local until you choose to save it to your signed-in PostCraft account. Existing account data is never overwritten without merging first.</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void check()} className={button}>Check account storage</button>{snapshot&&!merged&&<button type="button" disabled={busy} onClick={merge} className={button}>Load and merge account queue</button>}{snapshot&&merged&&<button type="button" disabled={busy} onClick={()=>void save()} className={button+" text-[#175c49]"}>Save queue to account</button>}</div></div>{message&&<p role="status" className="mt-2 text-xs text-neutral-700">{message}</p>}{snapshot?.updatedAt&&<p className="mt-1 text-[11px] text-neutral-500">Last account save: {new Date(snapshot.updatedAt).toLocaleString()}</p>}</div>;
}
