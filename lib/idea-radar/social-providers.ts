import { plainText, publicHttpUrl, parseRecordedViews, isCurrentSocialSignal, hasUsableSocialSummary, SOCIAL_PUBLICATION_MAX_AGE_DAYS, SOCIAL_OBSERVATION_MAX_AGE_HOURS, type SocialSignal } from "./social-signals";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { sourceEditorialExclusion } from "@/lib/ai/linkedin-suitability-output.mjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchInstagramMedia, getInstagramConfig } from "./instagram-provider.mjs";

const hnBase = "https://hacker-news.firebaseio.com/v0/";
async function json(url: string, headers?: Record<string,string>) {
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(9500) });
  if (!response.ok) {
    const error = new Error("Social provider returned HTTP " + response.status) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return response.json();
}
function number(value: unknown): number | undefined {
  const n = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : NaN;
  return Number.isFinite(n) && n>=0 ? n : undefined;
}
export async function getHackerNewsPost(id: string): Promise<SocialSignal | null> {
  if (!/^\d{1,12}$/.test(id)) return null;
  const row = await json(hnBase + "item/" + id + ".json");
  if (!row || row.dead || row.deleted || row.type !== "story" || !row.title || !row.time) return null;
  const discussionUrl = "https://news.ycombinator.com/item?id=" + id;
  const summary = plainText(row.text, 1200);
  return { id, platform:"hacker-news", title:plainText(row.title,500), summary, creator:plainText(row.by,100), url:publicHttpUrl(row.url)||discussionUrl, discussionUrl, publishedAt:new Date(Number(row.time)*1000).toISOString(), observedAt:new Date().toISOString(), metrics:{points:number(row.score),comments:number(row.descendants)}, evidence:summary?"platform-text":"metadata", metricSource:"Hacker News API" };
}
export async function fetchHackerNewsSignals(): Promise<SocialSignal[]> {
  const ids = await json(hnBase+"topstories.json");
  if (!Array.isArray(ids)) return [];
  const rows = await Promise.allSettled(ids.slice(0,24).map(id => getHackerNewsPost(String(id))));
  const items = rows.flatMap(row => row.status==="fulfilled" && row.value ? [row.value] : []).filter(item => isCurrentSocialSignal(item) && !sourceEditorialExclusion({ title:item.title, summary:item.summary })).slice(0,12);
  // Preview source excerpts for the headline-only records, without inventing a summary.
  return Promise.all(items.map(async item => {
    if (item.summary || item.url===item.discussionUrl) return item;
    try { const source = await verifySourceUrl(item.url); const summary=plainText(source.summary||source.content,800); return summary ? {...item, summary, evidence:"publisher-excerpt" as const}:item; } catch { return item; }
  }));
}
export async function fetchStoredYouTubeSignals(): Promise<SocialSignal[]> {
  const now=Date.now();
  const publishedCutoff=new Date(now-SOCIAL_PUBLICATION_MAX_AGE_DAYS.youtube*86400000).toISOString();
  const observedCutoff=new Date(now-SOCIAL_OBSERVATION_MAX_AGE_HOURS*3600000).toISOString();
  const {data,error} = await createAdminClient().from("idea_radar_feed_items").select("id,title,description,source_name,source_url,published_at,created_at").ilike("source_name","YouTube%").gte("published_at",publishedCutoff).gte("created_at",observedCutoff).order("published_at",{ascending:false,nullsFirst:false}).limit(24);
  if(error) throw error;
  const items: SocialSignal[] = (data||[]).filter(row=>publicHttpUrl(row.source_url)).map(row=>({id:row.id,platform:"youtube",title:plainText(row.title,500),summary:plainText(row.description||"",800),creator:plainText(row.source_name||"YouTube",100),url:row.source_url,publishedAt:row.published_at||"",observedAt:row.created_at||"",metrics:{views:parseRecordedViews(row.description||"")},evidence:"metadata" as const,metricSource:"Stored YouTube search result"}));
  // Stored search snippets often contain a title and counts only. Enrich the
  // current shortlist with the video description, without calling transcript
  // services until the user opens or drafts a specific item.
  return Promise.all(items.filter(item=>isCurrentSocialSignal(item)&&!sourceEditorialExclusion({title:item.title,summary:item.summary})).slice(0,8).map(async item=>{
    if(hasUsableSocialSummary(item)) return item;
    try {
      const source = await verifySourceUrl(item.url, { includeTranscript: false });
      return source.contentSource === "youtube_description" ? {...item,title:source.title||item.title,summary:plainText(source.summary,800),evidence:"platform-text" as const}:item;
    } catch { return item; }
  }));
}
export async function fetchOfficialYouTubeSignals(): Promise<SocialSignal[]> {
  const key=process.env.YOUTUBE_DATA_API_KEY?.trim();
  if(!key) return [];
  const params=new URLSearchParams({part:"snippet",type:"video",q:"AI OR technology OR business OR leadership",order:"viewCount",publishedAfter:new Date(Date.now()-SOCIAL_PUBLICATION_MAX_AGE_DAYS.youtube*86400000).toISOString(),maxResults:"15",key});
  const results=await json("https://www.googleapis.com/youtube/v3/search?"+params);
  const ids=(results.items||[]).map((item:{id?:{videoId?:string}})=>item.id?.videoId).filter(Boolean);
  if(!ids.length) return [];
  const detail=await json("https://www.googleapis.com/youtube/v3/videos?"+new URLSearchParams({part:"snippet,statistics",id:ids.join(","),key}));
  return (detail.items||[]).flatMap((item: { id?: string; snippet?: { title?: string; description?: string; channelTitle?: string; publishedAt?: string }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } })=>{
    if(!item.id || !/^[A-Za-z0-9_-]{11}$/.test(item.id)||!item.snippet?.title) return [];
    return [{id:item.id,platform:"youtube",title:plainText(item.snippet.title,500),summary:plainText(item.snippet.description,800),creator:plainText(item.snippet.channelTitle,100),url:"https://www.youtube.com/watch?v="+item.id,publishedAt:item.snippet.publishedAt||"",observedAt:new Date().toISOString(),metrics:{views:number(item.statistics?.viewCount),likes:number(item.statistics?.likeCount),comments:number(item.statistics?.commentCount)},evidence:"metadata" as const,metricSource:"YouTube Data API"}];
  });
}
export async function fetchXSignals(): Promise<SocialSignal[]> {
  const token=process.env.X_BEARER_TOKEN?.trim();
  if(!token) return [];
  const query=process.env.X_RADAR_QUERY?.trim() || "(AI OR leadership OR productivity OR startups) lang:en -is:retweet";
  const start_time=new Date(Date.now()-SOCIAL_PUBLICATION_MAX_AGE_DAYS.x*86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const result=await json("https://api.x.com/2/tweets/search/recent?"+new URLSearchParams({query,start_time,max_results:"20","tweet.fields":"created_at,public_metrics,author_id",expansions:"author_id","user.fields":"username"}),{Authorization:"Bearer "+token});
  const users=new Map((result.includes?.users||[]).map((u:{id:string;username:string})=>[u.id,u.username]));
  return (result.data||[]).flatMap((item: { id?: string; text?: string; author_id?: string; created_at?: string; public_metrics?: { like_count?: number; reply_count?: number; retweet_count?: number; impression_count?: number } })=>{
    if(!item.id || !/^\d+$/.test(item.id)||!item.text) return [];
    const creator=String(users.get(item.author_id||"")||"X user");
    const summary=plainText(item.text,1600);
    return [{id:item.id,platform:"x",title:summary.slice(0,110)+(summary.length>110?"...":""),summary,creator,url:"https://x.com/i/web/status/"+item.id,publishedAt:item.created_at||"",observedAt:new Date().toISOString(),metrics:{likes:number(item.public_metrics?.like_count),comments:number(item.public_metrics?.reply_count),reposts:number(item.public_metrics?.retweet_count),views:number(item.public_metrics?.impression_count)},evidence:"platform-text" as const,metricSource:"X API recent search"}];
  });
}

export function getInstagramProviderConfig() {
  return getInstagramConfig();
}

export async function fetchInstagramSignals(): Promise<SocialSignal[]> {
  const { media } = await fetchInstagramMedia();
  const seen = new Set<string>();
  const observedAt = new Date().toISOString();
  return media.flatMap((item: { id?: string; hashtag?: string; caption?: string; comments_count?: number; like_count?: number; permalink?: string; timestamp?: string }) => {
    if (!item.id || seen.has(item.id)) return [];
    seen.add(item.id);
    const url = publicHttpUrl(item.permalink);
    if (!url || new URL(url).hostname !== "www.instagram.com" && new URL(url).hostname !== "instagram.com") return [];
    const summary = plainText(item.caption, 1800);
    if (summary.length < 50) return [];
    return [{
      id: `ig-${item.id}`,
      platform: "instagram" as const,
      title: summary.slice(0, 110) + (summary.length > 110 ? "..." : ""),
      summary,
      creator: "Instagram creator",
      url,
      publishedAt: item.timestamp || "",
      observedAt,
      metrics: { likes: number(item.like_count), comments: number(item.comments_count) },
      evidence: "platform-text" as const,
      metricSource: "Instagram API hashtag search",
    }];
  });
}
