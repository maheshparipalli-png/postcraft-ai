"use client";

import Link from "next/link";
import SocialRadar from "./social-radar";
import { useRouter } from "next/navigation";
import { sendToPostCard } from "@/lib/postcard/handoff";
import { useEffect, useState } from "react";
import { IDEA_CATEGORY_GROUPS } from "@/lib/idea-radar/sources";
import type { Opportunity } from "@/lib/idea-radar/opportunity";

type Angle = { id: string; angle: string; why: string; evidence: string };
type GeneratedContext = {
  ideaId: string;
  ideaTitle: string;
  angleId?: string;
  angle: string;
  mode: "automatic" | "selected";
  sourceVerified: boolean;
  sourceLabel: string;
  sourceUrl: string;
  sourceName: string;
  sourceSummary: string;
  sourceProvenance: { contentSource: "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata" } | null;
};
type QualityCheck = { key: string; label: string; passed: boolean; detail: string };
type TopicIntelligence = {
  primaryTopic: string | null;
  primaryTopicName: string | null;
  confidence: number;
  confidenceBand: "high" | "medium" | "low";
  decision?: { decision: "ASSIGNED" | "REVIEW" | "GENERAL_INTEREST" | "UNKNOWN"; label: string };
};
type Idea = {
  id: string; title: string; description: string; why_interesting: string; insight: string;
  category: string; source_name: string; source_url: string; published_at: string | null;
  status: string; created_at: string; analysis?: { topic_intelligence?: TopicIntelligence };
  idea_radar_angles: Angle[]; actions: string[];
};
type DiscoveryCluster = { id: string; label: string; ideaIds: string[]; clusterSize: number; sourceCount: number; categoryCount: number; categories: string[]; lateralSignal: number; clusterStrength: number; };
function requestError(error: unknown, fallback: string): string {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "This request took too long. Please retry.";
  }
  return error instanceof Error ? error.message : fallback;
}

type TrendStory = { id: string; title: string; description: string; sourceName: string; sourceUrl: string; publishedAt: string | null; opportunity?: Opportunity };
type Trend = {
  topicId: string; topicName: string; category: string | null; storyIds: string[]; stories: TrendStory[]; eventCount: number;
  recent7EventCount: number; recent30EventCount: number; independentSourceCount: number;
  corroboratedEventCount: number; corroborationScore: number; momentum: number;
  editorialOpportunity: number; lifecycle: string;
  momentumDirection: "accelerating" | "building" | "steady" | "cooling" | "quiet";
  evidenceStrength: "strong" | "moderate" | "early";
  explanation: string; explanationHeadline: string; evidenceSummary: string;
  opportunityRationale: string;
};

export default function IdeasPage() {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [category, setCategory] = useState("All");
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [selectedAngle, setSelectedAngle] = useState<Record<string, string>>({});
  const [userPerspective, setUserPerspective] = useState<Record<string, string>>({});
  const [generatedPost, setGeneratedPost] = useState("");
  const [generatedContext, setGeneratedContext] = useState<GeneratedContext | null>(null);
  const [qualityChecks, setQualityChecks] = useState<QualityCheck[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [trendsLoading, setTrendsLoading] = useState(true);
  const [trendError, setTrendError] = useState("");
  const [expandedTrend, setExpandedTrend] = useState<string | null>(null);
  const [trendActionBusy, setTrendActionBusy] = useState<string | null>(null);
  const [assessments, setAssessments] = useState<Record<string, Opportunity>>({});
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [clusters, setClusters] = useState<DiscoveryCluster[]>([]);
  const [clustersLoading, setClustersLoading] = useState(true);
  const [clustersError, setClustersError] = useState("");

  async function loadIdeas() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sort: "discovery" });
      if (category !== "All") params.set("category", category);
      if (savedOnly) params.set("saved", "true");
      const response = await fetch("/api/ideas?" + params.toString(), { cache: "no-store", signal: AbortSignal.timeout(25_000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load Idea Radar.");
      setIdeas(data.ideas ?? []);
    } catch (error) {
      setMessage(requestError(error, "Unable to load Idea Radar."));
    } finally { setLoading(false); }
  }

  async function loadClusters() {
    setClustersLoading(true); setClustersError("");
    try {
      const params = new URLSearchParams({ view: "clusters" });
      if (category !== "All") params.set("category", category);
      if (savedOnly) params.set("saved", "true");
      const response = await fetch("/api/ideas?" + params.toString(), { cache: "no-store", signal: AbortSignal.timeout(25_000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load idea clusters.");
      setClusters(data.clusters ?? []);
    } catch (error) {
      setClustersError(requestError(error, "Unable to load idea clusters."));
    } finally { setClustersLoading(false); }
  }

  async function generateTrendPost(trend: Trend, story?: TrendStory) {
    setTrendActionBusy(story?.id || trend.topicId);
    setTrendError("");
    try {
      const response = await fetch("/api/ideas/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicId: trend.topicId, topicName: trend.topicName, storyIds: story ? [story.id] : trend.storyIds, mode: story ? "story" : "trend" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.post) throw new Error(data.error || "Unable to generate a post from this trend.");

      const sources = Array.isArray(data.sources) ? data.sources : [];
      const firstSource = sources.find((item: { url?: string }) => item.url);
      const evidenceSummary = sources.map((item: { title: string; publisher: string; summary: string; url: string }) =>
        `${item.title}\n${item.publisher}\n${item.summary}${item.url ? `\n${item.url}` : ""}`
      ).join("\n\n");
      router.push(sendToPostCard({
        headline: story ? firstSource?.title || story.title : `Trend: ${trend.topicName}`,
        body: evidenceSummary,
        closing: trend.explanation,
        linkedinPost: data.post,
        template: "story",
        source: sources.map((item: { publisher: string }) => item.publisher).filter(Boolean).join(", ") || "Idea Radar Trend Intelligence",
        sourceTitle: story ? firstSource?.title || story.title : trend.topicName,
        sourceUrl: firstSource?.url || "",
        sourceSummary: evidenceSummary,
        sources,
        origin: story ? "idea-radar" : "idea-radar-trend",
        sourceProvenance: story ? { contentSource: firstSource?.contentSource } : undefined,
        sourceVerified: story ? data.sourceVerified === true : undefined,
        angle: data.angle || "",
        trendId: trend.topicId,
        trendLifecycle: trend.lifecycle,
      }));
    } catch (error) {
      setTrendError(requestError(error, "Unable to generate a LinkedIn post from this trend."));
    } finally {
      setTrendActionBusy(null);
    }
  }

  async function rankVisibleStories() {
    setAssessmentBusy(true); setTrendError("");
    try {
      const stories = [...new Map(trends.slice(0, 9).flatMap(trend => trend.stories || []).map(story => [story.id, story])).values()]
        .sort((a,b) => (b.opportunity?.score || 0) - (a.opportunity?.score || 0)).slice(0, 12);
      const response = await fetch("/api/ideas/opportunity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: stories.map(story => story.id) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "AI ranking failed.");
      setAssessments(data.assessments || {});
    } catch (error) { setTrendError(requestError(error, "AI ranking unavailable.")); }
    finally { setAssessmentBusy(false); }
  }
  async function loadTrends() {
    setTrendsLoading(true); setTrendError("");
    try {
      const response = await fetch("/api/ideas/trends?limit=12", { cache: "no-store", signal: AbortSignal.timeout(25_000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load trend intelligence.");
      setTrends(data.trends ?? []);
    } catch (error) {
      setTrendError(requestError(error, "Unable to load trend intelligence."));
    } finally { setTrendsLoading(false); }
  }

  useEffect(() => {
    void loadIdeas();
    void loadTrends();
    void loadClusters();
  }, [category, savedOnly]);

  async function refresh() {
    setRefreshing(true); setMessage("");
    try {
      await Promise.all([loadIdeas(), loadTrends(), loadClusters()]);
    } catch (error) {
      setMessage(requestError(error, "Refresh failed."));
    } finally { setRefreshing(false); }
  }

  async function action(ideaId: string, actionName: "save" | "hide" | "used" | "angles") {
    setBusy(ideaId + actionName); setMessage("");
    try {
      const response = await fetch("/api/ideas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionName, ideaId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Action failed.");
      if (actionName === "angles") {
        setIdeas((current) => current.map((idea) => idea.id === ideaId
          ? {
              ...idea,
              description: data.analysis?.description || idea.description,
              why_interesting: data.analysis?.whyInteresting || idea.why_interesting,
              insight: data.analysis?.insight || idea.insight,
              idea_radar_angles: (data.angles ?? []).slice(0, 3),
            } : idea));
      } else { await loadIdeas(); }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Action failed.");
    } finally { setBusy(""); }
  }

  function openInPostCard(idea: Idea) {
    router.push(sendToPostCard({
      headline: idea.title,
      body: idea.description || idea.why_interesting || "",
      closing: idea.insight || "",
      template: "story",
      source: idea.source_name || "Idea Radar",
      sourceTitle: idea.title,
      sourceUrl: idea.source_url || "",
      sourceSummary: idea.description || "",
      origin: "idea-radar",
      ideaId: idea.id,
      ideaCategory: idea.category,
      angle: userPerspective[idea.id] || "",
    }));
  }

  async function generatePost(idea: Idea, requestedAngleId: string) {
    setBusy("post:" + idea.id); setGeneratedPost(""); setGeneratedContext(null); setQualityChecks([]); setMessage("");
    try {
      const response = await fetch("/api/ideas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate-post", ideaId: idea.id, angleId: requestedAngleId, perspective: userPerspective[idea.id] || "" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Post generation failed.");
      setGeneratedPost(data.post || "");
      setQualityChecks(data.quality ?? []);
      const selected = idea.idea_radar_angles.find((item) => item.id === requestedAngleId);
      setGeneratedContext({
        ideaId: idea.id, ideaTitle: idea.title, angleId: requestedAngleId,
        angle: selected?.angle || "Selected angle",
        mode: "selected",
        sourceVerified: data.sourceVerified === true,
        sourceLabel: data.sourceContentSource === "discovery_excerpt" ? "Discovery excerpt only; publisher page could not be verified" : "Original publisher article verified",
        sourceUrl: data.sourceUrl || idea.source_url,
        sourceName: data.source || idea.source_name || "Idea Radar",
        sourceSummary: data.sourceSummary || idea.description || "",
        sourceProvenance: data.sourceVerified && ["article", "youtube_transcript", "youtube_description", "youtube_metadata"].includes(data.sourceContentSource)
          ? { contentSource: data.sourceContentSource }
          : null,
      });
      await loadIdeas();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Post generation failed.");
    } finally { setBusy(""); }
  }

  async function generateBestPost(idea: Idea) {
    setBusy("best:" + idea.id); setGeneratedPost(""); setGeneratedContext(null); setQualityChecks([]); setMessage("");
    try {
      const response = await fetch("/api/ideas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate-best-post", ideaId: idea.id, perspective: userPerspective[idea.id] || "" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Post generation failed.");
      setGeneratedPost(data.post || "");
      setQualityChecks(data.quality ?? []);
      if (data.analysis) {
        setIdeas((current) => current.map((item) => item.id === idea.id
          ? { ...item, description: data.analysis.description || item.description, why_interesting: data.analysis.whyInteresting || item.why_interesting, insight: data.analysis.insight || item.insight }
          : item));
      }
      setGeneratedContext({
        ideaId: idea.id,
        ideaTitle: idea.title,
        angle: data.angle || "PostCraft-selected perspective",
        mode: "automatic",
        sourceVerified: data.sourceVerified === true,
        sourceLabel: data.sourceContentSource === "discovery_excerpt" ? "Discovery excerpt only; publisher page could not be verified" : "Original publisher article verified",
        sourceUrl: data.sourceUrl || idea.source_url,
        sourceName: data.source || idea.source_name || "Idea Radar",
        sourceSummary: data.sourceSummary || idea.description || "",
        sourceProvenance: data.sourceVerified && ["article", "youtube_transcript", "youtube_description", "youtube_metadata"].includes(data.sourceContentSource)
          ? { contentSource: data.sourceContentSource }
          : null,
      });
      await loadIdeas();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Post generation failed.");
    } finally { setBusy(""); }
  }

  const formatDate = (value: string | null) => value
    ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value)) : "";

  return (
    <main className="min-h-screen bg-[#f7f6f2] text-[#171717]">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-col gap-7 border-b border-neutral-300 pb-9 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="text-[11px] font-medium uppercase tracking-[0.22em] text-neutral-500">Insight discovery engine</div>
            <h1 className="mt-3 font-serif text-5xl tracking-[-0.045em] sm:text-6xl">Idea Radar</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-neutral-600">
              Discover ideas worth talking about, find the insight beneath them, and create a source-grounded LinkedIn post.
            </p>
          </div>
          <button onClick={refresh} disabled={refreshing} className="rounded-full bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50">
            {refreshing ? "Refreshing..." : "Refresh Radar"}
          </button>
        </div>

        <SocialRadar />

        <section className="mt-7 rounded-2xl border border-neutral-300 bg-white p-6 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-neutral-400">Trend Intelligence</div>
              <h2 className="mt-2 font-serif text-3xl tracking-[-0.03em]">What is gaining momentum?</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
                Read the actual stories first. Each card shows source headlines, summaries and editorial opportunity; the momentum metrics explain why the topic is rising. Opportunity is an assessment, not predicted LinkedIn likes or comments.
              </p>
            </div>
            <div className="flex flex-wrap gap-2"><button onClick={() => void rankVisibleStories()} disabled={assessmentBusy || trendsLoading || !trends.length} className="rounded-full bg-[#175c49] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{assessmentBusy ? "Assessing…" : "AI rank top 12 stories"}</button>
            <button onClick={() => void loadTrends()} disabled={trendsLoading}
              className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium disabled:opacity-50">
              {trendsLoading ? "Updating..." : "Refresh trends"}
            </button></div>
          </div>
          {trendError && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{trendError}</div>}
          {trendsLoading ? (
            <div className="mt-6 text-sm text-neutral-500">Calculating current momentum...</div>
          ) : trends.length === 0 ? (
            <div className="mt-6 text-sm text-neutral-500">No sufficiently supported trends yet.</div>
          ) : (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {trends.slice(0, 9).map((trend) => (
                <div key={trend.topicId} className="rounded-xl border border-neutral-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-neutral-900">{trend.topicName}</div>
                      <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-neutral-400">{trend.category}</div>
                    </div>
                    <span title="Rising means recent activity is increasing; Emerging is an early signal; Trending is sustained momentum; Peak is maximum recent activity; Cooling is declining momentum; Stale has no meaningful recent activity."
                      className={
                        trend.lifecycle === "RISING" ? "rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-emerald-700" :
                        trend.lifecycle === "EMERGING" ? "rounded-full bg-amber-50 px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-amber-700" :
                        "rounded-full bg-neutral-100 px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-neutral-600"
                      }>{trend.lifecycle}</span>
                  </div>

                  <div className="mt-4 rounded-lg bg-neutral-50 p-3">
                    <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400">Why now</div>
                    <div className="mt-1 text-sm font-medium text-neutral-900">{trend.explanationHeadline}</div>
                    <p className="mt-1.5 text-xs leading-5 text-neutral-600">{trend.explanation}</p>
                  </div>

                  <div className="mt-4 grid grid-cols-4 gap-2 text-[10px] text-neutral-500">
                    <div>
                      <span className="block text-sm font-medium text-neutral-900">{trend.eventCount}</span>
                      events
                    </div>
                    <div>
                      <span className="block text-sm font-medium text-neutral-900">{trend.independentSourceCount}</span>
                      sources
                    </div>
                    <div>
                      <span className="block text-sm font-medium text-neutral-900">{trend.corroboratedEventCount}</span>
                      corroborated
                    </div>
                    <div>
                      <span className="block text-sm font-medium text-neutral-900">{Math.round(trend.editorialOpportunity * 100)}</span>
                      opportunity
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    <span className="rounded-full border border-neutral-200 px-2 py-1 text-[9px] uppercase tracking-[0.1em] text-neutral-500">
                      Momentum - {trend.momentumDirection}
                    </span>
                    <span className="rounded-full border border-neutral-200 px-2 py-1 text-[9px] uppercase tracking-[0.1em] text-neutral-500">
                      Evidence - {trend.evidenceStrength}
                    </span>
                  </div>

                  <div className="mt-3 border-t border-neutral-100 pt-3">
                    <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400">Editorial opportunity</div>
                    <p className="mt-1 text-xs leading-5 text-neutral-600">{trend.opportunityRationale}</p>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-neutral-200 pt-3">
                    <div className="text-xs font-semibold text-neutral-700">Supporting stories · ranked by editorial potential</div>
                    {[...(trend.stories || [])].sort((a,b) => (assessments[b.id]?.score ?? b.opportunity?.score ?? 0) - (assessments[a.id]?.score ?? a.opportunity?.score ?? 0)).slice(0, expandedTrend === trend.topicId ? 12 : 3).map(story => {
                      const opportunity = assessments[story.id] || story.opportunity;
                      return <article key={story.id} className="rounded-xl border border-neutral-200 bg-[#f8f8f5] p-3">
                        <div className="flex items-start justify-between gap-3"><h3 className="font-semibold leading-5 text-neutral-900">{story.title}</h3>{opportunity && <span title={opportunity.reason} className="shrink-0 rounded-lg bg-[#e5efe8] px-2 py-1 text-xs font-semibold text-[#175c49]">{opportunity.score}/100</span>}</div>
                        <p className="mt-1 text-[11px] text-neutral-500">{story.sourceName}{story.publishedAt ? " · " + new Date(story.publishedAt).toLocaleDateString() : ""}</p>
                        <p className="mt-2 text-sm leading-6 text-neutral-700">{story.description || "No source summary available. Read the original source before drafting."}</p>
                        {opportunity && <p className="mt-2 text-[11px] leading-5 text-neutral-600">{opportunity.method === "ai" ? "AI assessment" : "Initial editorial estimate"}: {opportunity.reason}</p>}
                        <div className="mt-3 flex items-center gap-3">{story.sourceUrl && <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-2">Read source ↗</a>}<button type="button" disabled={!!trendActionBusy || !story.sourceUrl} onClick={() => void generateTrendPost(trend, story)} className="rounded-full bg-[#175c49] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{trendActionBusy === story.id ? "Preparing…" : "Send this story to PostCard"}</button></div>
                      </article>;
                    })}
                    {!trend.stories?.length && <p className="text-xs text-neutral-500">No supporting story details available.</p>}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(trend.stories?.length || 0) > 3 && <button type="button" onClick={() => setExpandedTrend(current => current === trend.topicId ? null : trend.topicId)} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium">{expandedTrend === trend.topicId ? "Show top 3" : "Show all " + trend.stories.length + " stories"}</button>}
                    <button type="button" onClick={() => void generateTrendPost(trend)} disabled={!!trendActionBusy || !trend.storyIds?.length} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">{trendActionBusy === trend.topicId ? "Preparing…" : "Send combined trend to PostCard"}</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-7 rounded-2xl border border-neutral-300 bg-white p-6 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-neutral-400">Discovery Intelligence</div>
              <h2 className="mt-2 font-serif text-3xl tracking-[-0.03em]">Ideas that belong together</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
                Related ideas are grouped into clusters so repeated signals are easier to recognize and cross-category connections are easier to spot.
              </p>
            </div>
            <button onClick={() => void loadClusters()} disabled={clustersLoading}
              className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium disabled:opacity-50">
              {clustersLoading ? "Updating..." : "Refresh clusters"}
            </button>
          </div>
          {clustersError && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{clustersError}</div>}
          {clustersLoading ? (
            <div className="mt-6 text-sm text-neutral-500">Grouping related ideas...</div>
          ) : clusters.length === 0 ? (
            <div className="mt-6 text-sm text-neutral-500">No related idea clusters yet.</div>
          ) : (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {clusters.filter((cluster) => cluster.clusterSize > 1).slice(0, 9).map((cluster) => (
                <div key={cluster.id} className="rounded-xl border border-neutral-200 p-4">
                  <div className="text-sm font-medium text-neutral-900">{cluster.label}</div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {cluster.categories.map((item) => (
                      <span key={item} className="rounded-full border border-neutral-200 px-2 py-1 text-[9px] uppercase tracking-[0.1em] text-neutral-500">{item}</span>
                    ))}
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-[10px] text-neutral-500">
                    <div><span className="block text-sm font-medium text-neutral-900">{cluster.clusterSize}</span>ideas</div>
                    <div><span className="block text-sm font-medium text-neutral-900">{cluster.sourceCount}</span>sources</div>
                    <div><span className="block text-sm font-medium text-neutral-900">{Math.round(cluster.lateralSignal * 100)}</span>lateral</div>
                  </div>
                  {cluster.categoryCount > 1 && (
                    <div className="mt-4 rounded-lg bg-neutral-50 p-3 text-xs leading-5 text-neutral-600">
                      This cluster crosses categories, which can indicate a broader idea rather than a single-topic story.
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-2 border-b border-neutral-300 py-5">
          {["All", ...IDEA_CATEGORY_GROUPS.map((group) => group.label)].map((item) => (
            <button key={item} onClick={() => { setCategory(item); setMessage(""); }}
              className={category === item ? "rounded-full bg-neutral-900 px-3 py-2 text-xs text-white" : "rounded-full border border-neutral-300 px-3 py-2 text-xs text-neutral-600 hover:border-neutral-900"}>
              {item}
            </button>
          ))}
          <button onClick={() => { setSavedOnly((value) => !value); setMessage(""); }}
            className={savedOnly ? "rounded-full bg-neutral-900 px-3 py-2 text-xs text-white" : "rounded-full border border-neutral-300 px-3 py-2 text-xs text-neutral-600"}>
            Saved
          </button>
        </div>

        {message && <div className="my-5 rounded-xl border border-neutral-300 bg-white px-4 py-3 text-sm text-neutral-700">{message}</div>}

        {generatedPost && generatedContext && (
          <section className="my-7 rounded-2xl border border-neutral-300 bg-white p-6 sm:p-8">
            <div className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">Generated LinkedIn post</div>
            <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600">
              <div className="font-medium text-neutral-900">Based on: {generatedContext.ideaTitle}</div>
              <div className="mt-1">{generatedContext.mode === "automatic" ? "PostCraft-selected perspective: " : "Your selected angle: "}{generatedContext.angle}</div>
              <div className={generatedContext.sourceVerified ? "mt-2 text-emerald-700" : "mt-2 text-amber-700"}>{generatedContext.sourceLabel}</div>
            </div>
            <div className="mt-5 whitespace-pre-wrap text-[15px] leading-7">{generatedPost}</div>
            {qualityChecks.length > 0 && (
              <div className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-neutral-400">Quality checks</div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {qualityChecks.map((check) => (
                    <div key={check.key} className="flex items-start gap-2 text-xs">
                      <span className={check.passed ? "mt-0.5 text-green-700" : "mt-0.5 text-red-600"}>{check.passed ? "OK" : "!"}</span>
                      <div><div className="font-medium text-neutral-900">{check.label}</div><div className="mt-0.5 text-neutral-500">{check.detail}</div></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <button onClick={() => navigator.clipboard?.writeText(generatedPost)}
                className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium hover:border-neutral-900">Copy post</button>
              <button onClick={() => {
                router.push(sendToPostCard({
                  headline: generatedPost.split(/(?<=[.!?])\s+/)[0] || generatedContext.angle,
                  body: generatedPost.split(/(?<=[.!?])\s+/).slice(1, -1).join(" "),
                  closing: generatedPost.split(/(?<=[.!?])\s+/).slice(-1)[0] || generatedContext.angle,
                  linkedinPost: generatedPost,
                  template: "story", ideaId: generatedContext.ideaId, ideaTitle: generatedContext.ideaTitle,
                  angleId: generatedContext.angleId, angle: generatedContext.angle,
                  source: generatedContext.sourceName,
                  sourceTitle: generatedContext.ideaTitle,
                  sourceUrl: generatedContext.sourceUrl,
                  sourceSummary: generatedContext.sourceSummary,
                  sourceProvenance: generatedContext.sourceProvenance,
                  sourceVerified: generatedContext.sourceVerified,
                  origin: "idea-radar",
                }));
              }} className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white">
                Send to PostCard -&gt;
              </button>
            </div>
          </section>
        )}

        {loading ? <div className="py-20 text-center text-sm text-neutral-500">Loading ideas...</div> :
        ideas.length === 0 ? (
          <div className="py-20 text-center">
            <h2 className="font-serif text-3xl">No ideas yet.</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-neutral-500">Refresh Radar to explore current developments and evergreen ideas across the topics you care about.</p>
            <button onClick={refresh} disabled={refreshing} className="mt-6 rounded-full bg-neutral-900 px-5 py-3 text-sm text-white">Find ideas</button>
          </div>
        ) : (
          <div className="grid gap-5 pt-7 lg:grid-cols-2">
            {ideas.map((idea) => (
              <article key={idea.id} className="rounded-2xl border border-neutral-300 bg-white p-6 sm:p-7">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-neutral-100 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-600">{idea.category}</span>
                    {idea.analysis?.topic_intelligence?.primaryTopicName && (
                      <span className="rounded-full border border-neutral-200 px-3 py-1 text-[10px] font-medium tracking-[0.06em] text-neutral-600">
                        {idea.analysis.topic_intelligence.primaryTopicName}
                      </span>
                    )}
                    {idea.analysis?.topic_intelligence?.decision?.decision === "ASSIGNED" && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-emerald-700">
                        {Math.round((idea.analysis.topic_intelligence.confidence || 0) * 100)}% topic confidence
                      </span>
                    )}
                    <span className="rounded-full border border-neutral-200 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-500">{idea.source_url ? "Current" : "Evergreen"}</span>
                  </div>
                  <span className="text-[11px] text-neutral-400">{formatDate(idea.published_at)}</span>
                </div>
                <h2 className="mt-5 font-serif text-2xl leading-tight tracking-[-0.025em]">{idea.title}</h2>
                <p className="mt-3 text-sm leading-6 text-neutral-600">{idea.description}</p>
                <div className="mt-5 border-t border-neutral-200 pt-5"><div className="text-[10px] font-medium uppercase tracking-[0.16em] text-neutral-400">Why this is interesting</div><p className="mt-2 text-sm leading-6">{/AI analysis is temporarily disabled|Collected from a configured Idea Radar source|A recent source-backed development/i.test(idea.why_interesting) ? "Editorial analysis is pending. Create a post to inspect the original publisher article and identify its strongest insight." : idea.why_interesting}</p></div>
                <div className="mt-4"><div className="text-[10px] font-medium uppercase tracking-[0.16em] text-neutral-400">Underlying insight</div><p className="mt-2 text-sm leading-6 text-neutral-700">{/AI analysis is temporarily disabled|Separate what the source confirms from interpretation/i.test(idea.insight) ? "Not analyzed yet. PostCraft will identify a source-grounded perspective when you generate a post or explore angles." : idea.insight}</p></div>
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                  <span className="text-xs text-neutral-500">{idea.source_name}</span>
                  {idea.source_url ? <Link href={idea.source_url} target="_blank" rel="noreferrer" className="text-xs font-medium underline underline-offset-4">Open source -&gt;</Link> : <span className="text-xs text-neutral-400">Evergreen library</span>}
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button onClick={() => openInPostCard(idea)}
                    className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium hover:border-neutral-900">
                    Send to PostCard
                  </button>
                </div>
                <details className="mt-4 rounded-xl border border-neutral-200 px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium text-neutral-600">Add your perspective (optional)</summary>
                  <label className="mt-3 block text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400" htmlFor={"perspective-" + idea.id}>
                    Your perspective
                  </label>
                  <textarea
                    id={"perspective-" + idea.id}
                    value={userPerspective[idea.id] || ""}
                    onChange={(event) => setUserPerspective((current) => ({ ...current, [idea.id]: event.target.value }))}
                    placeholder="Add your own viewpoint or experience to make the post more personal..."
                    rows={2}
                    maxLength={1200}
                    className="mt-2 w-full resize-y rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm outline-none focus:border-neutral-500"
                  />
                </details>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button onClick={() => void generateBestPost(idea)} disabled={busy === "best:" + idea.id || busy === "post:" + idea.id}
                    className="rounded-full bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50">
                    {busy === "best:" + idea.id ? "Creating best post..." : "Create my best post"}
                  </button>
                  <button onClick={() => action(idea.id, "angles")} disabled={busy === idea.id + "angles"}
                    className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium disabled:opacity-50">
                    {busy === idea.id + "angles" ? "Exploring..." : "Explore 3 angles"}
                  </button>
                  <button onClick={() => action(idea.id, "save")} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium">{idea.actions.includes("saved") ? "Saved" : "Save"}</button>
                  <button onClick={() => action(idea.id, "hide")} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium">Hide</button>
                  <button onClick={() => action(idea.id, "used")} className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium">Mark Used</button>
                </div>

                {idea.idea_radar_angles?.length > 0 && (
                  <div className="mt-6 space-y-3">
                    <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-neutral-400">Choose a perspective, or use Create my best post for automatic selection</div>
                    {idea.idea_radar_angles.slice(0, 3).map((angle) => (
                      <label key={angle.id} className={selectedAngle[idea.id] === angle.id ? "block cursor-pointer rounded-xl border border-neutral-900 bg-neutral-50 p-3" : "block cursor-pointer rounded-xl border border-neutral-200 p-3 hover:border-neutral-400"}>
                        <div className="flex gap-3">
                          <input type="radio" name={"idea-radar-angle-" + idea.id} checked={selectedAngle[idea.id] === angle.id}
                            disabled={busy.startsWith("post:") && busy !== "post:" + idea.id}
                            onChange={() => { setSelectedAngle((current) => ({ ...current, [idea.id]: angle.id })); void generatePost(idea, angle.id); }}
                            className="mt-1" />
                          <div><div className="text-sm font-medium">{angle.angle}</div><div className="mt-1 text-xs leading-5 text-neutral-500">{angle.why}</div></div>
                        </div>
                      </label>
                    ))}
                    {busy === "post:" + idea.id && <div className="text-xs text-neutral-500">Writing your LinkedIn post...</div>}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
