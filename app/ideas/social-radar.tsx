"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio, sendToPostCard } from "@/lib/postcard/handoff";
import FormatRecommendation from "@/app/ui/format-recommendation";
import type { Platform, SocialSignal } from "@/lib/idea-radar/social-signals";
import { selectSocialShortlist, type Opportunity } from "@/lib/idea-radar/opportunity";
type Signal=SocialSignal & {relativeActivity:number|null;opportunity:Opportunity};
type ProviderStatus={platform:Platform;status:string;detail:string};
const names:Record<Platform,string>={youtube:"YouTube","hacker-news":"Hacker News",x:"X / Twitter",instagram:"Instagram"};
const format=(n:number)=>Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1}).format(n);
export default function SocialRadar(){
  const router=useRouter();
  const [signals,setSignals]=useState<Signal[]>([]);
  const [statuses,setStatuses]=useState<ProviderStatus[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [platform,setPlatform]=useState<Platform|"all">("all");
  const [sort,setSort]=useState<"opportunity"|"activity">("opportunity");
  const [busy,setBusy]=useState("");
  const [updated,setUpdated]=useState("");
  const [rankStatus,setRankStatus]=useState("");
  const [ranking,setRanking]=useState(false);
  async function load(){
    setLoading(true);setError("");setRankStatus("");
    try{const res=await fetch("/api/ideas/social",{cache:"no-store",signal:AbortSignal.timeout(45000)});const data=await res.json();if(!res.ok)throw new Error(data.error||"Social signals unavailable");setSignals(data.signals||[]);setStatuses(data.statuses||[]);setUpdated(data.updatedAt||"");}
    catch(e){setSignals([]);setStatuses([]);setUpdated("");setError(e instanceof Error?e.message:"Social signals unavailable");}finally{setLoading(false);}
  }
  useEffect(()=>{void load()},[]);
  async function rank(){
    setRanking(true);setError("");setRankStatus("");
    const ids=visible.slice(0,8).map(item=>item.platform+":"+item.id);
    try{const res=await fetch("/api/ideas/social",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"rank",ids})});const data=await res.json();if(!res.ok)throw new Error(data.error||"AI ranking unavailable");
      setSignals(current=>current.map(item=>({...item,opportunity:data.assessments[item.platform+":"+item.id]||item.opportunity})));setSort("opportunity");setRankStatus(`AI assessed ${Object.keys(data.assessments).length} of ${ids.length} selected items.`);
    }catch(e){setError(e instanceof Error?e.message:"AI ranking unavailable");}finally{setRanking(false);}
  }
  async function send(item:Signal, carousel = false){
    setBusy(item.platform+":"+item.id);setError("");
    try{
      const res=await fetch("/api/ideas/social",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({platform:item.platform,id:item.id})});
      const data=await res.json().catch(()=>({}));if(!res.ok||!data.post)throw new Error(data.error||"Could not prepare this social item.");
      const source=data.source;
      const payload={origin:"idea-radar",headline:source.title,sourceTitle:source.title,source:source.publisher,sourceUrl:source.url,sourceSummary:source.summary,sources:[source],sourceProvenance:{contentSource:source.contentSource},sourceVerified:data.sourceVerified,linkedinPost:data.post,angle:data.angle,autoBuildCarousel:carousel};
      router.push(carousel?sendToCarouselStudio(payload):sendToPostCard(payload));
    }catch(e){setError(e instanceof Error?e.message:"Could not prepare this item.");}finally{setBusy("");}
  }
  function visual(item: Signal) {
    const topic = `${item.title}. ${item.summary || ""}`.slice(0, 1200);
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=${encodeURIComponent(names[item.platform])}&sourceUrl=${encodeURIComponent(item.url)}&auto=1`);
  }
  const visible=selectSocialShortlist(signals,platform,sort);
  return <section className="mt-7 rounded-2xl border border-neutral-300 bg-white p-5 sm:p-7" aria-label="Social Trends">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] uppercase tracking-[.2em] text-[#175c49] font-semibold">Social Radar</p><h2 className="mt-2 font-serif text-3xl">What's getting attention?</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">Recent, source-backed stories for professional LinkedIn discussion. Social posts must be from the last 3 days (YouTube: 7 days), with activity observed in the last 48 hours. Relative activity compares items within each platform, not predicted LinkedIn engagement.</p></div><button type="button" onClick={()=>void load()} disabled={loading||ranking||!!busy} className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium disabled:opacity-50">{loading?"Loading…":"Reload social feed"}</button></div>
    {updated&&<p className="mt-2 text-xs text-neutral-500">Feed snapshot: {new Date(updated).toLocaleTimeString()} · provider results cached for 5 minutes</p>}
    <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{statuses.map(item=><div key={item.platform} className="rounded-lg border border-neutral-200 p-3"><p className="text-xs font-semibold">{names[item.platform]} · <span className={item.status==="available"?"text-[#175c49]":"text-neutral-500"}>{item.status==="not-configured"?"Not connected":item.status==="no-results"?"No suitable items":item.status==="available"?"Available":"Unavailable"}</span></p><p className="mt-1 text-[11px] leading-4 text-neutral-500">{item.detail}</p></div>)}</div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-1.5">{(["all","youtube","hacker-news","x","instagram"] as const).map(id=><button key={id} type="button" aria-pressed={platform===id} onClick={()=>setPlatform(id)} className={"rounded-full border px-3 py-2 text-xs font-medium "+(platform===id?"bg-neutral-900 text-white border-neutral-900":"border-neutral-200 text-neutral-600")}>{id==="all"?"All sources":names[id]}</button>)}</div><label className="text-xs font-medium">Sort by <select value={sort} onChange={e=>setSort(e.target.value as "opportunity"|"activity")} className="ml-1 rounded-lg border border-neutral-200 p-2"><option value="opportunity">LinkedIn opportunity</option><option value="activity">Relative social activity</option></select></label></div>
    <div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" onClick={()=>void rank()} disabled={ranking||loading||!visible.length||!!busy} className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium disabled:opacity-50">{ranking?"AI ranking...":"AI rank top 8 visible items"}</button>{rankStatus&&<p role="status" className="text-xs text-neutral-600">{rankStatus}</p>}</div>
    {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <p className="mt-3 text-xs text-neutral-500">Showing up to 3 items per source. LinkedIn opportunity prioritizes AI-assessed stories, then editorial estimates; relative activity uses observed metrics.</p>
    {loading&&!signals.length?<p className="mt-4 text-sm text-neutral-500">Collecting social signals…</p>:!visible.length?<p className="mt-5 text-sm text-neutral-500">No recent, suitable source material. Check source connection and try again later.</p>:<div className="mt-5 grid gap-3 lg:grid-cols-2">{visible.map(item=><article key={item.platform+":"+item.id} className="rounded-xl border border-neutral-200 bg-[#fafaf7] p-4"><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-[#175c49]">{names[item.platform]} · {item.creator}</p><span title={item.opportunity.reason} className="rounded-lg bg-[#e5efe8] px-2 py-1 text-xs font-semibold text-[#175c49]">{item.opportunity.score}/100</span></div><h3 className="mt-2 font-serif text-xl leading-tight">{item.title}</h3><p className="mt-2 text-sm leading-6 text-neutral-600">{item.summary||"Only the headline is accessible. Open the original content to learn more."}</p><p className="mt-2 text-[11px] text-neutral-500">{item.evidence==="metadata"?"Metadata or title only":item.evidence==="platform-text"?"Creator's own text":"Publisher excerpt"} · {item.metricSource}{item.observedAt&&<> · Observed {new Date(item.observedAt).toLocaleDateString()}</>}</p><div className="mt-3 flex flex-wrap gap-2">{Object.entries(item.metrics).filter(([,n])=>typeof n==="number").map(([label,n])=><span className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs" key={label}>{format(n!)} {label}</span>)}{item.relativeActivity!==null&&<span className="rounded-md border border-neutral-200 px-2 py-1 text-xs">Activity {item.relativeActivity}/100</span>}</div><p className="mt-2 text-xs text-neutral-500">{item.opportunity.method==="ai"?"AI estimate":"Editorial estimate"}: {item.opportunity.reason}</p><FormatRecommendation title={item.title} source={names[item.platform]} summary={item.summary || item.title} compact /><div className="mt-4 flex flex-wrap items-center gap-2"><a href={item.url} target="_blank" rel="noreferrer" className="text-xs font-medium underline">Open original</a>{item.discussionUrl&&item.discussionUrl!==item.url&&<a href={item.discussionUrl} target="_blank" rel="noreferrer" className="text-xs font-medium underline">Read discussion</a>}<button type="button" disabled={!!busy||ranking} onClick={()=>void send(item)} className="rounded-full bg-[#175c49] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy===item.platform+":"+item.id?"Preparing…":"Send to PostCard"}</button><button type="button" disabled={!!busy||ranking} onClick={()=>void send(item,true)} className="rounded-full border border-[#175c49] px-3 py-2 text-xs font-semibold text-[#175c49] disabled:opacity-50">Create carousel</button><button type="button" onClick={()=>visual(item)} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-semibold">Visual Explainer</button></div></article>)}</div>}
  </section>;
}
