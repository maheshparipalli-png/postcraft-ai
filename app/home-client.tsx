"use client";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio, sendToPostCard } from "@/lib/postcard/handoff";
import FormatRecommendation from "@/app/ui/format-recommendation";
import { EditorialTransportError, withEditorialTransportRetry } from "@/lib/ai/editorial-transport";
import type { CardMode } from "@/lib/ai/factual-card";
import { decodeHtmlEntities } from "@/lib/text/decode-html";
import { visualExplainerHandoff } from "@/lib/visual-explainer/handoff";
import SignOutButton from "./SignOutButton";
import MarketingHome from "./ui/marketing-home";


type Idea = { title: string; description: string; whyItMatters: string; sourceIndexes: number[]; source: string; url: string; imageUrl?: string | null; publishedAt: string; interest?: string; sourceAssessment?: string | null };
type SourceProvenance = {
  contentSource: "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata";
  sourceVerified?: boolean;
  transcriptStatus?: "available" | "processing" | "unavailable" | "failed" | null;
  transcriptMethod?: "captions" | "asr" | "provider" | "none" | null;
  transcriptConfidence?: "high" | "medium" | "low" | null;
  transcriptLanguage?: string | null;
};
type Perspective = "agree" | "disagree" | "mixed" | "curious";

function formatPublishedAtIST(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date) + " IST";
}


function cleanGeneratedPost(value: string) {
  return value
    .replace(/^\`\`\`(?:text|markdown|json)?\s*/i, "")
    .replace(/\s*\`\`\`$/i, "")
    .replace(/^\s*(LinkedIn post|Post):\s*/i, "")
    .replace(/\n+\s*Source\s*:\s*[^\n]*$/i, "")
    .replace(/\n+\s*(?:Read the original article|Original article)\s*:?\s*https?:\/\/\S+\s*$/i, "")
    .replace(/\bhttps?:\/\/\S+/gi, "")
    .trim();
}

export default function Home({ initialUser = null }: { initialUser?: { id: string; email: string | null } | null }) {
  const router = useRouter();
  const [topic, setTopic] = useState("AI & Technology");
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [selectedIdea, setSelectedIdea] = useState<Idea | null>(null);
  const [angle, setAngle] = useState("");
  const [editorialAngles, setEditorialAngles] = useState<Array<{ angle: string; why?: string; evidence?: string }>>([]);
  const [saveLoading, setSaveLoading] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [openingSavedPost, setOpeningSavedPost] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [manualSourceUrl, setManualSourceUrl] = useState("");
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const [manualSourceLoading, setManualSourceLoading] = useState(false);
  const [sourceProvenance, setSourceProvenance] = useState<SourceProvenance | null>(null);
  const [newsTitle, setNewsTitle] = useState("");
  const [newsSource, setNewsSource] = useState("");
  const [verifiedSummary, setVerifiedSummary] = useState("");
  const [perspective, setPerspective] = useState<Perspective>("mixed");
  const [post, setPost] = useState("");
  const [discoverCardPoints, setDiscoverCardPoints] = useState<string[]>([]);
  const [discoverCardTakeaway, setDiscoverCardTakeaway] = useState("");
  const [discoverCardMode, setDiscoverCardMode] = useState<CardMode | null>(null);
  const [discoverCardWarning, setDiscoverCardWarning] = useState("");
  const [copied, setCopied] = useState(false);
  const [linkedinConnected, setLinkedinConnected] = useState(false);

  const [linkedinMessage, setLinkedinMessage] = useState("");
  const [linkedinDisconnecting, setLinkedinDisconnecting] = useState(false);
  const [angleLoading, setAngleLoading] = useState(false);
  const [generationStatus, setGenerationStatus] = useState("");
  const [error, setError] = useState("");
  const angleRequestRef = useRef(0);
  const angleAbortRef = useRef<AbortController | null>(null);
  const autoDiscoverStartedRef = useRef(false);

  const [authUser, setAuthUser] = useState<{ id: string; email?: string | null } | null>(initialUser);
  const [authReady, setAuthReady] = useState(false);
  const [appAccessAllowed, setAppAccessAllowed] = useState(false);
  const [accessNotice, setAccessNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAccess() {
      try {
        const supabase = createClient();
        const user = initialUser ?? (await supabase.auth.getUser()).data.user;
        if (!active) return;

        if (!user) {
          setAuthUser(null);
          setAppAccessAllowed(false);
          setAuthReady(true);
          return;
        }

        setAuthUser({ id: user.id, email: user.email });

        const preferencesResponse = await fetch("/api/preferences/interests", { cache: "no-store" });
        const preferences = await preferencesResponse.json().catch(() => null);
        if (preferencesResponse.ok && !preferences?.completed) {
          router.replace("/interests?next=/");
          return;
        }

        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("user_id", user.id)
          .maybeSingle();

        if (profile?.role === "admin" || profile?.role === "super_admin") {
          setAppAccessAllowed(true);
          setAuthReady(true);
          return;
        }

        const response = await fetch("/api/billing/status", { cache: "no-store" });
        const billing = await response.json();
        if (!active) return;

        const status = typeof billing?.status === "string" ? billing.status : "not_started";
        setAppAccessAllowed(Boolean(billing?.allowed));
        if (status === "expired") {
          setAccessNotice("Your free trial has ended. Start a subscription to continue using PostCraft.");
        } else if (status === "not_started") {
          setAccessNotice("Your 15-day free trial is ready to start.");
        }
        setAuthReady(true);
      } catch {
        if (!active) return;
        setAppAccessAllowed(false);
        setAuthReady(true);
      }
    }

    void loadAccess();
    return () => { active = false; };
  }, []);


  // URL callback parameters and saved-post hydration are intentionally handled after mount.
async function discoverIdeas() {
    setDiscoverLoading(true);
    setError("");
    setIdeas([]);
    setSelectedIdea(null);
    resetFromStory();
    try {
      const selectedTopic = topic;
      let response: Response | undefined;
      // Discovery makes several bounded publisher and editorial requests. A
      // transient connection failure must not discard the user's selection.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await fetch("/api/discover", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ topic: selectedTopic }),
            signal: AbortSignal.timeout(180_000),
          });
          if (attempt === 0 && [502, 503, 504].includes(response.status)) {
            const detail = await response.clone().json().catch(() => null);
            if (!detail?.code) continue;
          }
          break;
        } catch (cause) {
          if (cause instanceof Error && cause.name === "TimeoutError") throw new Error("Discovery took too long. Please retry in a moment or add a source directly.", { cause });
          if (attempt === 1) throw new Error("The connection to Discover was interrupted. Please retry in a moment.", { cause });
        }
      }
      if (!response) throw new Error("Discovery could not be completed. Please retry.");
      const raw = await response.text();
      let data: { error?: string; code?: string; count?: number; ideas?: Idea[] } | null = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = null;
      }
      if (!response.ok) {
        const detail = data?.error || (raw && raw.trim() ? raw.slice(0, 220) : "");
        throw new Error(detail || `Discovery could not be completed (HTTP ${response.status}).`);
      }
      const discoveredIdeas = Array.isArray(data?.ideas) ? data.ideas : [];
      if (!discoveredIdeas.length) {
        throw new Error("No high-value stories met your interest and quality filters today. PostCraft will not add filler.");
      }
      setIdeas(discoveredIdeas);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Discovery failed");
    } finally {
      setDiscoverLoading(false);
    }
  }

  useEffect(() => {
    if (!authReady || !authUser || !appAccessAllowed) return;
    if (window.location.hash !== "#source-intake") return;

    const scrollToSource = () => {
      const target = document.getElementById("source-intake");
      const input = document.getElementById("source-url-input") as HTMLInputElement | null;
      if (!target) return;
      const top = target.getBoundingClientRect().top + window.scrollY - 120;
      window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
      window.setTimeout(() => input?.focus(), 150);
    };

    const first = window.setTimeout(scrollToSource, 800);
    const second = window.setTimeout(scrollToSource, 2500);

    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
    };
  // Discovery is an explicit one-shot page-entry action. Depending on ideas.length
  // here re-ran the fetch when results arrived and again when discoverIdeas cleared
  // them, leaving the page in a perpetual loading loop.
  }, [authReady, authUser?.id, appAccessAllowed]);

  useEffect(() => {
    if (!authReady || !authUser || !appAccessAllowed) return;
    if (autoDiscoverStartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const connectedMessage = params.get("linkedinConnected") === "1" ? "LinkedIn connected. You can publish your post now." : "";
    const errorMessage = params.get("linkedinError") || "";
    const statusPromise = fetch("/api/linkedin/status").then((response) => response.json());
    if (!params.get("postId")) {
      autoDiscoverStartedRef.current = true;
      void discoverIdeas();
    }
    Promise.resolve().then(() => {
      if (connectedMessage) setLinkedinMessage(connectedMessage);
      if (errorMessage) setLinkedinMessage(errorMessage);
    });
    statusPromise.then((data) => setLinkedinConnected(Boolean(data?.connected))).catch(() => undefined);

    const postId = params.get("postId");
    if (!postId) return;

    let cancelled = false;
    async function loadSavedPost() {
      try {
        const supabase = createClient();
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user) throw new Error("Please sign in to open this post.");

        const { data, error: postError } = await supabase
          .from("posts")
          .select("id,title,content,topic,source_url,angle,tone")
          .eq("id", postId)
          .eq("user_id", user.id)
          .single();

        if (postError) throw postError;
        if (cancelled || !data) return;

        setEditingPostId(data.id);
        setPostTitle(data.title || "");
        setSourceUrl(data.source_url || "");
        setPost(data.content || "");
        setTopic(data.topic || "AI & Technology");
        setAngle(data.angle || "");
        if (data.tone === "agree" || data.tone === "disagree" || data.tone === "mixed" || data.tone === "curious") {
          setPerspective(data.tone);
        }
        setSaveMessage("Saved post loaded. You can edit it below.");
        window.history.replaceState({}, "", "/");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load the saved post.");
          setOpeningSavedPost(false);
        }
      }
    }

    loadSavedPost();
    return () => { cancelled = true; };
  }, [authReady, authUser?.id, appAccessAllowed]);

  if (!authReady) {
    if (initialUser) {
      return <main aria-busy="true" aria-label="Loading your PostCraft workspace" className="min-h-screen bg-[#f7f6f2] px-5 py-8 text-neutral-500"><div className="mx-auto max-w-7xl animate-pulse"><div className="h-10 w-40 rounded bg-neutral-200" /><div className="mt-10 h-24 max-w-2xl rounded-xl bg-white" /><div className="mt-5 grid gap-5 md:grid-cols-2"><div className="h-64 rounded-2xl bg-white" /><div className="h-64 rounded-2xl bg-white" /></div></div></main>;
    }
    return <MarketingHome />;
  }

  if (!authUser || !appAccessAllowed) {
    return <MarketingHome authenticated={Boolean(authUser)} notice={accessNotice} />;
  }

async function analyzeManualSource() {
    const value = manualSourceUrl.trim();
    if (!value) {
      setError("Paste a public article or YouTube URL first.");
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(value);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only HTTP and HTTPS URLs are supported.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Enter a valid public source URL.");
      return;
    }

    setManualSourceLoading(true);
    setError("");
    // Close the intake modal once analysis starts so the user can see
    // the live editorial progress in the main Discover flow.
    setSourcePanelOpen(false);

    const hostname = parsed.hostname.replace(/^www\./i, "");
    const manualIdea: Idea = {
      title: "Source URL",
      description: "",
      whyItMatters: "Directly supplied source",
      sourceIndexes: [0],
      source: hostname,
      url: parsed.toString(),
      imageUrl: null,
      publishedAt: "",
      interest: topic,
    };

    try {
      await selectIdea(manualIdea);
    } finally {
      setManualSourceLoading(false);
    }
  }

  function resetFromStory() {
    setSourceProvenance(null);
    setAngle("");
    setEditorialAngles([]);
    setPerspective("mixed");
    setPost("");
    setDiscoverCardPoints([]);
    setDiscoverCardTakeaway("");
    setDiscoverCardMode(null);
    setDiscoverCardWarning("");
    setCopied(false);
    setNewsTitle("");
    setNewsSource("");
    setVerifiedSummary("");
      }




  function selectedPostHandoff() {
    if (!selectedIdea || !post.trim()) return;

    const headline = (newsTitle || selectedIdea.title || "LinkedIn Post").trim();
    const fullPost = post.trim();
    const visualPoints = discoverCardPoints
      .filter((point) => point.trim())
      .slice(0, 3);
    const visualTakeaway = discoverCardTakeaway.trim();



    return {
        headline,
        body: visualPoints.join("\n"),
        linkedinPost: fullPost,
        closing: visualTakeaway,
        cardMode: discoverCardMode,
        template: "story",
        source: newsSource && newsSource !== "YouTube" ? newsSource : selectedIdea.source || newsSource || "PostCraft Discover",
        sourceUrl: sourceUrl || selectedIdea.url || "",
        sourceTitle: newsTitle || selectedIdea.title || "",
        sourceSummary: verifiedSummary || "",
        sourceProvenance: sourceProvenance || null,
        sourceVerified: sourceProvenance?.sourceVerified,
        angle,
        postId: editingPostId || undefined,
        origin: "discover",
      };
  }

  function openPostCard() {
    const payload = selectedPostHandoff();
    if (payload) router.push(sendToPostCard(payload));
  }

  function openCarouselStudio() {
    const payload = selectedPostHandoff();
    if (payload) router.push(sendToCarouselStudio({ ...payload, autoBuildCarousel: true }));
  }

  function openVisualExplainer() {
    const title = newsTitle || selectedIdea?.title || "Discover story";
    const source = newsSource || selectedIdea?.source || "PostCraft Discover";
    const sourceLink = sourceUrl || selectedIdea?.url || "";
    const topic = visualExplainerHandoff(title, verifiedSummary || post || selectedIdea?.description || "");
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=${encodeURIComponent(source)}&sourceUrl=${encodeURIComponent(sourceLink)}&auto=1`);
  }

  async function selectIdea(idea: Idea, preferredPerspective = "") {
    const requestId = ++angleRequestRef.current;
    angleAbortRef.current?.abort();

    const controller = new AbortController();
    angleAbortRef.current = controller;

    setSelectedIdea(idea);
    resetFromStory();
    setNewsTitle(decodeHtmlEntities(idea.title));
    setNewsSource(decodeHtmlEntities(idea.source));
    setSourceUrl(idea.url);
    setError("");
    setGenerationStatus("Checking the source and building the editorial angle…");
    setAngleLoading(true);

    const generate = async () => {
      const response = await fetch("/api/discover/editorial/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: idea.url,
          title: idea.title,
          source: idea.source,
          summary: idea.description,
          interest: idea.interest || topic,
          perspective: preferredPerspective,
          sourceAssessment: idea.sourceAssessment,
        }),
        signal: controller.signal,
      }).catch((error) => { if (controller.signal.aborted) throw error; throw new EditorialTransportError(); });

      if (!response.ok) {
        const raw = await response.text().catch((error) => { if (controller.signal.aborted) throw error; throw new EditorialTransportError(); });
        let data: { error?: string } | null = null;
        try {
          data = raw ? JSON.parse(raw) : null;
        } catch {
          data = null;
        }
        if (!data?.error && [502, 503, 504].includes(response.status)) throw new EditorialTransportError();
        throw new Error(
          data?.error ||
          `PostCraft could not create the post (HTTP ${response.status}).`,
        );
      }

      if (!response.body) {
        throw new EditorialTransportError();
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedPost = "";
      let completed = false;

      const applyDone = (data: {
        article?: {
          title?: string;
          source?: string;
          url?: string;
          publishedAt?: string;
          summary?: string;
          content?: string;
          contentSource?: SourceProvenance["contentSource"];
          sourceVerified?: boolean;
          transcriptStatus?: SourceProvenance["transcriptStatus"];
          transcriptMethod?: SourceProvenance["transcriptMethod"];
          transcriptConfidence?: SourceProvenance["transcriptConfidence"];
          transcriptLanguage?: SourceProvenance["transcriptLanguage"];
        };
        post?: string;
        selectedAngle?: { angle?: string; why?: string; evidence?: string };
        angle?: { angle?: string; why?: string; evidence?: string };
        angles?: unknown[];
        evidence?: unknown[];
        cardPoints?: string[];
        cardTakeaway?: string;
        cardMode?: CardMode | null;
        cardWarning?: string;
      }) => {
        if (!data.post || !(data.selectedAngle?.angle || data.angle?.angle)) {
          throw new Error("PostCraft returned an incomplete editorial draft. No validated post and angle were received.");
        }

        const selected = data.selectedAngle || data.angle;
        if (!selected?.angle) {
          throw new Error("PostCraft did not return a usable editorial angle.");
        }

        const selectedText = selected.angle.trim();
        const generatedPost = cleanGeneratedPost(data.post);

        const verifiedArticle = data.article;
        const verifiedTitle = decodeHtmlEntities(
          verifiedArticle?.title?.trim() || idea.title,
        );
        const verifiedSource = decodeHtmlEntities(
          verifiedArticle?.source?.trim() || idea.source,
        );
        const verifiedUrl = verifiedArticle?.url?.trim() || idea.url;
        const verifiedContent = verifiedArticle?.content?.trim() || idea.description || "";

        setNewsTitle(verifiedTitle);
        setNewsSource(verifiedSource);
        setSourceUrl(verifiedUrl);
        setVerifiedSummary(
          verifiedArticle?.summary?.trim() ||
          (verifiedArticle?.contentSource === "youtube_transcript" ? "YouTube transcript extracted and used for editorial grounding." : verifiedContent)
        );
        setSourceProvenance(
          verifiedArticle?.contentSource
            ? {
                contentSource: verifiedArticle.contentSource,
                sourceVerified: verifiedArticle.sourceVerified,
                transcriptStatus: verifiedArticle.transcriptStatus,
                transcriptMethod: verifiedArticle.transcriptMethod,
                transcriptConfidence: verifiedArticle.transcriptConfidence,
                transcriptLanguage: verifiedArticle.transcriptLanguage,
              }
            : null
        );

        setAngle(selectedText);
        setEditorialAngles(
          Array.isArray(data.angles)
            ? data.angles
                .filter((item): item is { angle?: string; why?: string; evidence?: string } => Boolean(item && typeof item === "object"))
                .map((item) => ({
                  angle: typeof item.angle === "string" ? item.angle.trim() : "",
                  why: typeof item.why === "string" ? item.why.trim() : "",
                  evidence: typeof item.evidence === "string" ? item.evidence.trim() : "",
                }))
                .filter((item) => item.angle)
                .slice(0, 3)
            : []
        );

        // Keep the article headline on the visual PostCard only.
        // The LinkedIn text post should start with its own hook rather than
        // repeating the news headline a second time.
        setPost(generatedPost);
        setDiscoverCardPoints(
          Array.isArray(data.cardPoints)
            ? data.cardPoints.filter((point): point is string => typeof point === "string" && point.trim().length > 0)
            : [],
        );
        setDiscoverCardTakeaway(
          typeof data.cardTakeaway === "string" ? data.cardTakeaway.trim() : "",
        );
        setDiscoverCardMode(data.cardMode === "facts" || data.cardMode === "excerpt" || data.cardMode === "headline" ? data.cardMode : null);
        setDiscoverCardWarning(typeof data.cardWarning === "string" ? data.cardWarning : "");
        setGenerationStatus("");
        completed = true;
      };

      const consumeLine = (line: string) => {
        if (!line.trim() || completed || controller.signal.aborted || requestId !== angleRequestRef.current) return;

        let event: {
          type?: string;
          message?: string;
          token?: string;
          error?: string;
          article?: {
            title?: string;
            source?: string;
            url?: string;
            publishedAt?: string;
            summary?: string;
            content?: string;
            contentSource?: SourceProvenance["contentSource"];
            sourceVerified?: boolean;
            transcriptStatus?: SourceProvenance["transcriptStatus"];
            transcriptMethod?: SourceProvenance["transcriptMethod"];
            transcriptConfidence?: SourceProvenance["transcriptConfidence"];
            transcriptLanguage?: SourceProvenance["transcriptLanguage"];
          };
          post?: string;
          selectedAngle?: { angle?: string; why?: string; evidence?: string };
          angle?: { angle?: string; why?: string; evidence?: string };
          angles?: unknown[];
          evidence?: unknown[];
          cardPoints?: string[];
          cardTakeaway?: string;
          cardMode?: CardMode | null;
          cardWarning?: string;
        };

        try {
          event = JSON.parse(line);
        } catch {
          return;
        }

        if (event.type === "status") {
          setGenerationStatus(event.message || "PostCraft is working on the story…");
          return;
        }

        if (event.type === "token") {
          const token = typeof event.token === "string" ? event.token : "";
          if (!token) return;
          streamedPost += token;
          setGenerationStatus("Writing the LinkedIn post…");
          setPost(streamedPost);
          return;
        }

        if (event.type === "error") {
          throw new Error(event.error || "PostCraft could not complete the editorial draft.");
        }

        if (event.type === "done") {
          applyDone(event);
        }
      };

      try {
        while (!completed) {
          const { value, done } = await reader.read().catch((error) => { if (controller.signal.aborted) throw error; throw new EditorialTransportError(); });
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            consumeLine(line);
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) consumeLine(buffer);

        if (!completed) throw new EditorialTransportError();
      } finally { reader.releaseLock(); }
    };

    try {
      await withEditorialTransportRetry(generate, controller.signal, () => {
        if (requestId !== angleRequestRef.current) return;
        setPost("");
        setGenerationStatus("Connection interrupted. Retrying the story once…");
      });

      if (requestId !== angleRequestRef.current) return;
    } catch (err) {
      if (controller.signal.aborted) return;
      if (requestId === angleRequestRef.current) {
        setPost("");
        setError(err instanceof Error ? err.message : "PostCraft could not create the post.");
      }
    } finally {
      if (requestId === angleRequestRef.current) {
        setGenerationStatus("");
        setAngleLoading(false);
      }
    }
  }

  function connectLinkedIn() {
    router.push("/api/linkedin/connect");
  }

  async function disconnectLinkedIn() {
    if (!window.confirm("Disconnect LinkedIn from PostCraft?")) return;

    setLinkedinDisconnecting(true);
    setLinkedinMessage("");

    try {
      const response = await fetch("/api/linkedin/disconnect", { method: "POST" });
      const data = await response.json();

      if (!response.ok || !data?.disconnected) {
        throw new Error(data?.error || "Could not disconnect LinkedIn.");
      }

      setLinkedinConnected(false);
      setLinkedinMessage("LinkedIn disconnected from PostCraft.");
    } catch (err) {
      setLinkedinMessage(err instanceof Error ? err.message : "Could not disconnect LinkedIn.");
    } finally {
      setLinkedinDisconnecting(false);
    }
  }

  function sendSavedPostToPostCard() {
    if (!post.trim()) return;
    router.push(sendToPostCard({
      origin: "workspace", sourceTitle: postTitle || "Saved LinkedIn draft", headline: postTitle || "Saved LinkedIn draft",
      linkedinPost: post, sourceUrl, angle, postId: editingPostId || undefined,
    }));
  }
  async function copyPost() {
    if (!post) return;
    try {
      await navigator.clipboard.writeText(post);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the post to your clipboard.");
    }
  }

  if (openingSavedPost) {
    return (
      <main className="min-h-screen bg-[#f7f6f2] text-[#171717] selection:bg-neutral-900 selection:text-white">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <header className="flex items-end justify-between border-b border-neutral-300/80 py-6 sm:py-7">
            <div>
              <div className="font-serif text-[22px] font-semibold tracking-[-0.03em]">POSTCRAFT</div>
              <div className="mt-0.5 text-[11px] uppercase tracking-[0.2em] text-neutral-500">AI editorial studio</div>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/postcard-v2" className="text-neutral-500 transition hover:text-neutral-900">PostCard</Link>
              <Link href="/comment" className="text-neutral-500 transition hover:text-neutral-900">CommentCraft</Link>
            <Link href="/workspace" className="text-xs text-neutral-500 transition hover:text-neutral-900">
                ------- Workspace
              </Link>
              {linkedinConnected ? (
                <Link
                 href="/?source=1#source-intake"
                 className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 transition hover:border-neutral-900 hover:text-neutral-900"
               >
                 Add source
               </Link>
              ) : (
                <button type="button" onClick={connectLinkedIn} className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
                  Connect LinkedIn -
                </button>
              )}
              <SignOutButton />
            </div>
          </header>

          <section className="py-14 sm:py-20">
            <div className="max-w-4xl">
              <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500">Saved post</div>
              <h1 className="mt-5 font-serif text-5xl leading-[0.98] tracking-[-0.045em] sm:text-7xl">Edit your post.</h1>
              <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-600">Make the changes you want. PostCraft will update this saved post rather than creating a new one.</p>
            </div>
          </section>

          <section className="border-t border-neutral-900 py-10 sm:py-14">
            <div className="max-w-4xl">
              {postTitle && <div className="mb-8 border-b border-neutral-300/80 pb-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Story</div>
                <div className="mt-2 font-serif text-xl leading-7">{postTitle}</div>
              </div>}
              <label htmlFor="saved-post-editor" className="mb-3 block text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Post content</label>
              <textarea
                id="saved-post-editor"
                value={post}
                onChange={(event) => { setPost(event.target.value); setSaveMessage(""); }}
                rows={18}
                spellCheck
                autoFocus
                className="w-full resize-y border-y border-neutral-300/80 bg-transparent px-0 py-7 font-serif text-xl leading-8 tracking-[-0.01em] outline-none focus:border-neutral-900 sm:text-2xl sm:leading-9"
                aria-label="Saved post editor"
              />

              <div className="mt-7 flex flex-wrap items-center justify-between gap-5">
                <div className="flex items-center gap-5">
                  <Link href="/workspace" className="text-xs text-neutral-500 underline underline-offset-4 hover:text-neutral-900">Cancel</Link>
                  <span className="text-xs text-neutral-400">Editing this saved post</span>
                </div>
                <div className="flex items-center gap-5">
                  <button onClick={copyPost} disabled={!post.trim()} className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400">{copied ? "Copied" : "Copy post -"}</button>
                  <button onClick={savePost} disabled={saveLoading || !post.trim()} className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400">{saveLoading ? "Updating..." : "Update post -"}</button>
               <button onClick={sendSavedPostToPostCard} disabled={!post.trim()} className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:opacity-50">Send to PostCard →</button>
                </div>
              </div>
              {saveMessage && <div className="mt-5 text-sm text-neutral-600">{saveMessage}</div>}
              {linkedinMessage && <div className={`mt-3 text-sm ${linkedinMessage.toLowerCase().includes("failed") || linkedinMessage.toLowerCase().includes("could") || linkedinMessage.toLowerCase().includes("connect your") ? "text-red-700" : "text-neutral-600"}`}>{linkedinMessage}</div>}
              {error && <div className="mt-5 text-sm text-red-700">{error}</div>}
            </div>
          </section>

          <footer className="flex items-center justify-between border-t border-neutral-300/80 py-8 text-[10px] uppercase tracking-[0.16em] text-neutral-400"><span>PostCraft AI</span><span>Saved post editor</span></footer>
        </div>
      </main>
    );
  }

  const stage = post ? 4 : angle ? 3 : selectedIdea ? 2 : ideas.length ? 1 : 0;
  const stageLabels = ["Discover", "Choose", "Take", "Write"];

  async function savePost(): Promise<string | null> {
    if (!post.trim()) {
      setSaveMessage("There is no post to save yet.");
      return null;
    }

    setSaveLoading(true);
    setSaveMessage("");

    try {
      const supabase = createClient();

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        throw new Error("Please sign in before saving a post.");
      }

      const postValues = {
        title: selectedIdea?.title ?? (postTitle.trim() || null),
        content: post.trim(),
        topic: topic || null,
        source_url: selectedIdea?.url ?? (sourceUrl.trim() || null),
        source_data: selectedIdea
          ? {
              title: newsTitle || selectedIdea.title,
              source: newsSource || selectedIdea.source,
              url: sourceUrl || selectedIdea.url,
              summary: verifiedSummary || selectedIdea.description || "",
              contentSource: sourceProvenance?.contentSource || "article",
              transcriptStatus: sourceProvenance?.transcriptStatus || null,
              transcriptMethod: sourceProvenance?.transcriptMethod || null,
              transcriptConfidence: sourceProvenance?.transcriptConfidence || null,
              transcriptLanguage: sourceProvenance?.transcriptLanguage || null,
            }
          : null,
        angle: angle || null,
        tone: perspective || null,
        status: "draft",
        updated_at: new Date().toISOString(),
      };

      if (editingPostId) {
        const { error } = await supabase
          .from("posts")
          .update(postValues)
          .eq("id", editingPostId)
          .eq("user_id", user.id);
        if (error) throw error;
        setSaveMessage("Post updated.");
        return editingPostId;
      } else {
        const { data: inserted, error } = await supabase
          .from("posts")
          .insert({ user_id: user.id, ...postValues })
          .select("id")
          .single();
        if (error) throw error;

        if (!inserted?.id) {
          throw new Error("Post was saved but its ID could not be retrieved.");
        }

        setEditingPostId(inserted.id);
        setSaveMessage("Post saved.");
        return inserted.id;
      }
    } catch (error) {
      const saveError = error as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };

      console.error(
        "Save post -",
        JSON.stringify({
          message: String(saveError?.message ?? ""),
          details: String(saveError?.details ?? ""),
          hint: String(saveError?.hint ?? ""),
          code: String(saveError?.code ?? ""),
          raw: error instanceof Error ? error.message : error,
        })
      );

      const diagnosticMessage = [
        saveError?.message,
        saveError?.details,
        saveError?.hint,
        saveError?.code ? `Code: ${saveError.code}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      setSaveMessage(
        diagnosticMessage ||
          (error instanceof Error
            ? error.message
            : "Could not save the post. Please try again.")
      );
      return null;
    } finally {
      setSaveLoading(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#f7f6f2] text-[#171717] selection:bg-neutral-900 selection:text-white">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <header className="flex items-end justify-between border-b border-neutral-300/80 py-6 sm:py-7">
          <div>
            <div className="font-serif text-[22px] font-semibold tracking-[-0.03em]">POSTCRAFT</div>
            <div className="mt-0.5 text-[11px] uppercase tracking-[0.2em] text-neutral-500">AI editorial studio</div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-neutral-400">{stageLabels[Math.min(stage, 3)]}</div>
            </div>
            <div className="flex items-center gap-3">
              <nav className="hidden items-center gap-3 sm:flex" aria-label="Main navigation">
                <Link href="/" className="text-xs text-neutral-500 transition hover:text-neutral-900">Home</Link>
                <Link href="/create" className="text-xs text-neutral-500 transition hover:text-neutral-900">Write</Link>
                <Link href="/postcard-v2" className="text-xs text-neutral-500 transition hover:text-neutral-900">PostCard</Link>
                <Link href="/comment" className="text-xs text-neutral-500 transition hover:text-neutral-900">CommentCraft</Link>
                <Link href="/workspace" className="text-xs text-neutral-500 transition hover:text-neutral-900">Workspace</Link>
                <Link href="/billing" className="text-xs text-neutral-500 transition hover:text-neutral-900">Billing</Link>
              </nav>

              <button
                type="button"
                onClick={() => {
                  setError("");
                  setSourcePanelOpen(true);
                }}
                className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 transition hover:border-neutral-900 hover:text-neutral-900"
              >
                Add source
              </button>
              {linkedinConnected ? (
                <details className="relative">
                  <summary className="cursor-pointer list-none rounded-full bg-green-100 px-3 py-1.5 text-xs font-medium text-green-700">
                    LinkedIn connected
                  </summary>
                  <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-neutral-200 bg-white p-3 text-sm shadow-lg">
                    <div className="font-medium text-neutral-900">LinkedIn account connected</div>
                    <p className="mt-1 text-xs leading-5 text-neutral-500">PostCraft can publish posts to your LinkedIn profile.</p>
                    <button
                      type="button"
                      onClick={disconnectLinkedIn}
                      disabled={linkedinDisconnecting}
                      className="mt-3 w-full rounded-lg border border-red-200 px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {linkedinDisconnecting ? "Disconnecting..." : "Disconnect LinkedIn"}
                    </button>
                  </div>
                </details>
              ) : (
                <button type="button" onClick={connectLinkedIn} className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
                  Connect LinkedIn -
                </button>
              )}
              <SignOutButton />
            </div>
          </div>
        </header>

        {sourcePanelOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 px-4 pt-28" onMouseDown={(event) => {
            if (event.target === event.currentTarget) { setSourcePanelOpen(false); setError(""); }
          }}>
            <div className="w-full max-w-2xl rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">ADD A SOURCE</div>
                  <h2 className="mt-2 font-serif text-2xl">Paste an article or YouTube URL.</h2>
                </div>
                <button type="button" onClick={() => { setSourcePanelOpen(false); setError(""); }} className="text-sm text-neutral-500 hover:text-neutral-900">Close</button>
              </div>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <input
                  autoFocus
                  value={manualSourceUrl}
                  onChange={(event) => setManualSourceUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void analyzeManualSource();
                    }
                  }}
                  type="url"
                  inputMode="url"
                  placeholder="https://youtube.com/watch?v=... or an article URL"
                  aria-label="Source URL"
                  className="min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => void analyzeManualSource()}
                  disabled={manualSourceLoading || !manualSourceUrl.trim()}
                  className="rounded-xl bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {manualSourceLoading ? "Analyzing..." : "Analyze source →"}
                </button>
              </div>
              {error && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
                  {error}
                </div>
              )}
              <p className="mt-3 text-xs leading-5 text-neutral-500">YouTube videos use the same source intelligence pipeline, including transcript extraction when available.</p>
            </div>
          </div>
        )}

        <nav className="flex items-center justify-between border-b border-neutral-200/80 py-3 text-[10px] uppercase tracking-[0.18em] text-neutral-400" aria-label="Editorial progress">
          {stageLabels.map((label, index) => {
            const current = index + 1 === Math.max(stage, 1);
            const complete = index + 1 < stage;
            return <div key={label} className={`flex items-center gap-2 ${current ? "text-neutral-900" : complete ? "text-neutral-600" : ""}`}><span className={`h-1.5 w-1.5 rounded-full ${current ? "bg-neutral-900" : complete ? "bg-neutral-500" : "bg-neutral-300"}`} />{label}</div>;
          })}
        </nav>

        <section className="py-14 sm:py-20">
          <div className="max-w-4xl">
            <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500">01 / Find</div>
            <h1 className="mt-5 max-w-4xl font-serif text-5xl leading-[0.98] tracking-[-0.045em] sm:text-7xl">Find something<br className="hidden sm:block" /> worth saying.</h1>
            <p className="mt-7 max-w-xl text-base leading-7 text-neutral-600">Start with a story. PostCraft thinks through the source, finds the editorial opportunity, and moves it into PostCard when you are ready.</p>
          </div>

          <div id="source-intake" className="scroll-mt-8 mt-10 max-w-4xl border-y border-neutral-300/80 py-7">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">ADD A SOURCE</div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                value={manualSourceUrl}
                onChange={(event) => setManualSourceUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void analyzeManualSource();
                  }
                }}
                type="url"
                inputMode="url"
                placeholder="Paste an article or YouTube URL"
                id="source-url-input"
                aria-label="Source URL"
                className="min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-neutral-900"
              />
              <button
                type="button"
                onClick={() => void analyzeManualSource()}
                disabled={manualSourceLoading || !manualSourceUrl.trim()}
                className="rounded-full bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {manualSourceLoading ? "Analyzing..." : "Analyze source →"}
              </button>
            </div>
            <p className="mt-3 text-xs leading-5 text-neutral-500">
              Use the same source intelligence pipeline as Discover: verification, article extraction or YouTube transcript, editorial angle, and PostCard-ready content.
            </p>
          </div>
        </section>

        {discoverLoading && !selectedIdea && <section role="status" aria-live="polite" className="border-t border-neutral-300/80 py-12">
          <h2 className="font-serif text-2xl">Finding stories for you.</h2>
          <p className="mt-3 text-sm text-neutral-600">Checking recent sources and their professional relevance. This may take a minute.</p>
        </section>}
        {!discoverLoading && !ideas.length && !selectedIdea && !post && error && <section className="border-t border-neutral-300/80 py-8">
          <button type="button" onClick={() => void discoverIdeas()} className="rounded-full bg-neutral-900 px-4 py-2 text-sm text-white">Retry Discover</button>
        </section>}
        {ideas.length > 0 && <section className="border-t border-neutral-300/80 py-12 sm:py-16">
          <div className="grid gap-10 lg:grid-cols-[190px_1fr]">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-neutral-500">02 / Choose</div>
              <h2 className="mt-2 font-serif text-2xl">The strongest stories across your interests.</h2>
              <div className="mt-3 text-xs text-neutral-500">{ideas.length} stories ranked by editorial value</div>
            </div>
            <div className="divide-y divide-neutral-300/80 border-y border-neutral-300/80">
              {ideas.map((idea, index) => {
                const selected = selectedIdea?.url === idea.url;
                if (selectedIdea && !selected) return null;
                return <article
                  key={idea.url}
                  className={`group py-7 transition sm:py-8 ${selected ? "bg-white px-5 sm:px-7" : "hover:bg-white/60"}`}
                >
                  <div className="flex gap-5">
                    <div className="hidden pt-1 font-serif text-sm text-neutral-400 sm:block">0{index + 1}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500"><span>{idea.interest || "Selected interest"}</span><span className="text-neutral-300">·</span><span>{idea.source}{idea.publishedAt ? ` - Published ${formatPublishedAtIST(idea.publishedAt)}` : ""}</span></div>
                      <h3 className="mt-2 max-w-3xl font-serif text-2xl leading-tight tracking-[-0.02em] sm:text-3xl">{idea.title}</h3>
                      {idea.description && <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">{idea.description}</p>}
                      {idea.whyItMatters && <div className="mt-5 max-w-2xl border-l border-neutral-400 pl-4"><div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Why this is interesting</div><p className="mt-1.5 text-sm leading-6 text-neutral-800">{idea.whyItMatters}</p></div>}
                      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs">
                        <a href={idea.url} target="_blank" rel="noreferrer" className="cursor-pointer text-neutral-500 underline underline-offset-4 hover:text-neutral-900">Read source</a>
                        <button type="button" onClick={() => selectIdea(idea)} aria-pressed={selected} className="font-medium text-neutral-900 underline underline-offset-4">{selected ? "Chosen" : "Explore this story →"}</button>
                      </div>
                    </div>
                  </div>
                </article>;
              })}
            </div>
          </div>
        </section>}

        {selectedIdea && <section className="border-t border-neutral-300/80 py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[190px_1fr]">
            <div>
              <button
                type="button"
                onClick={() => {
                  angleRequestRef.current += 1;
                  angleAbortRef.current?.abort();
                  setSelectedIdea(null);
                  setAngle("");
                  setPost("");
                  setError("");
                  setAngleLoading(false);
                  setGenerationStatus("");
                }}
                className="mb-8 text-sm text-neutral-500 underline underline-offset-4 hover:text-neutral-900"
              >
                --- Back to stories
              </button>
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-neutral-500">03 / Write</div>
              <h2 className="mt-2 font-serif text-2xl">{angleLoading ? "PostCraft is writing your post." : post ? "Your draft is ready." : "Review your selected story."}</h2>
            </div>
            <div>
              <div className="max-w-2xl border-b border-neutral-300/80 pb-7">
                <div className="text-[10px] uppercase tracking-[0.15em] text-neutral-400">Selected story</div>
                <div className="mt-2 font-serif text-xl leading-7">{selectedIdea.title}</div>
                <p className="mt-3 max-w-xl text-xs leading-5 text-neutral-500">
                  {generationStatus || (post ? "Your LinkedIn draft is ready." : error ? "Draft generation stopped. You can retry this story or return to the list." : "Ready to generate a LinkedIn draft.")}
                </p>
              </div>
            {angleLoading ? (
                <div className="py-10 text-sm text-neutral-500"><span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-neutral-900" /> <span className="ml-2">Creating your post...</span></div>
              ) : null}
              {!angleLoading && error && !post && (
                <div role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <p>{error}</p>
                  <button type="button" onClick={() => void selectIdea(selectedIdea)} className="mt-4 rounded-full bg-neutral-900 px-4 py-2 text-white">Retry draft</button>
                </div>
              )}
            </div>
          </div>
        </section>}

        {post && <section className="border-t border-neutral-900 py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[190px_1fr]">
            <div>
              <button
                type="button"
                onClick={() => {
                  setPost("");
                  setCopied(false);
                  setSaveMessage("");
                  setLinkedinMessage("");
                }}
                className="mb-8 text-sm text-neutral-500 underline underline-offset-4 hover:text-neutral-900"
              >
                --- Back to angles
              </button>
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-neutral-500">04 / Write</div>
              <h2 className="mt-2 font-serif text-2xl">Your post.</h2>
              <p className="mt-3 text-xs leading-5 text-neutral-500">One clear idea, in your voice.</p>
            </div>
            <div className="min-w-0">
                <div className="grid gap-6 border-b border-neutral-300/80 py-6 md:grid-cols-[1fr_auto]">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.15em] text-neutral-400">Selected source</div>
                    <h3 className="mt-2 font-serif text-2xl leading-tight">{newsTitle || selectedIdea?.title}</h3>
                    <p className="mt-2 text-sm text-neutral-500">{newsSource || selectedIdea?.source}</p>
                    {verifiedSummary && <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">{verifiedSummary}</p>}
                    {sourceProvenance && (
                      <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                        <span className="rounded-full border border-neutral-300 px-2.5 py-1">
                          {sourceProvenance.contentSource === "youtube_transcript" ? "YouTube transcript" : sourceProvenance.contentSource === "youtube_description" ? "YouTube description" : sourceProvenance.contentSource === "youtube_metadata" ? "YouTube metadata" : "Article"}
                        </span>
                        {sourceProvenance.transcriptMethod && sourceProvenance.transcriptMethod !== "none" && (
                          <span className="rounded-full border border-neutral-300 px-2.5 py-1">{sourceProvenance.transcriptMethod}</span>
                        )}
                        {sourceProvenance.transcriptConfidence && (
                          <span className="rounded-full border border-neutral-300 px-2.5 py-1">{sourceProvenance.transcriptConfidence} confidence</span>
                        )}
                        {sourceProvenance.transcriptLanguage && (
                          <span className="rounded-full border border-neutral-300 px-2.5 py-1">{sourceProvenance.transcriptLanguage}</span>
                        )}
                      </div>
                    )}
                    {sourceUrl && (
                      <a href={sourceUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex text-sm font-medium underline underline-offset-4">
                        Read source article ↗
                      </a>
                    )}
                  </div>
                  <div className="self-start border-l border-neutral-300 pl-5">
                    <div className="text-[10px] uppercase tracking-[0.15em] text-neutral-400">Reviewed editorial takeaway</div>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-neutral-800">{angle || "Editorial angle"}</p>
                    {selectedIdea && !angleLoading && <button type="button" onClick={() => void selectIdea(selectedIdea)} className="mt-3 text-xs text-neutral-600 underline underline-offset-4">Regenerate draft</button>}
                  </div>
                </div>

                <div className="mt-8 border-t border-neutral-300/80 pt-8">
                  {editorialAngles.length > 1 && (
                    <div className="mb-8">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                        3 WAYS TO LOOK AT THIS STORY
                      </div>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
                        Choose the perspective you want PostCraft to develop. The PostCard stays factual; the LinkedIn text explains why the story matters.
                      </p>
                      <div className="mt-5 grid gap-4 md:grid-cols-3">
                        {editorialAngles.map((option, index) => {
                          const selected = option.angle === angle;
                          return (
                            <button
                              key={option.angle}
                              type="button"
                              disabled={angleLoading}
                              onClick={() => {
                                if (selected || !selectedIdea) return;
                                void selectIdea(selectedIdea, option.angle);
                              }}
                              className={`rounded-2xl border p-5 text-left transition ${selected ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:border-neutral-500"} disabled:cursor-not-allowed disabled:opacity-60`}
                            >
                              <div className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${selected ? "text-neutral-300" : "text-neutral-400"}`}>
                                Perspective {index + 1}
                              </div>
                              <p className="mt-3 text-sm font-medium leading-6">{option.angle}</p>
                              {option.why && (
                                <p className={`mt-3 text-xs leading-5 ${selected ? "text-neutral-300" : "text-neutral-500"}`}>
                                  {option.why}
                                </p>
                              )}
                              <div className={`mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] ${selected ? "text-white" : "text-neutral-500"}`}>
                                {selected ? "Selected" : "Use this perspective →"}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                        POSTCARD
                      </div>
                      <h3 className="mt-2 font-serif text-2xl">
                        {discoverCardWarning ? "Visual unavailable — LinkedIn post ready" : discoverCardMode === "excerpt" ? "Source excerpt visual ready" : discoverCardMode === "headline" ? "Publisher headline visual ready" : "Ready to move into PostCard"}
                      </h3>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
                        {discoverCardWarning || (discoverCardMode === "excerpt" || discoverCardMode === "headline" ? "A concise, attributed source visual is ready. No unsupported facts were added. You can refine it in PostCard." : "Discover handles the source intelligence. PostCard handles the visual generation and final refinement.")}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2"><button type="button" onClick={openPostCard} disabled={!post.trim() || angleLoading} className="shrink-0 rounded-full bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50">Send to PostCard →</button><button type="button" onClick={openCarouselStudio} disabled={!post.trim() || angleLoading} className="shrink-0 rounded-full border border-[#175c49] px-5 py-3 text-sm font-semibold text-[#175c49] transition hover:bg-[#eef5f0] disabled:cursor-not-allowed disabled:opacity-50">Create carousel →</button><button type="button" onClick={openVisualExplainer} disabled={!post.trim() || angleLoading} className="shrink-0 rounded-full border border-neutral-300 px-5 py-3 text-sm font-semibold text-neutral-800 disabled:opacity-50">Visual Explainer →</button></div>
                    {post.trim() && <FormatRecommendation title={newsTitle || selectedIdea?.title || "Discover story"} source={newsSource || selectedIdea?.source || "PostCraft Discover"} summary={verifiedSummary || post} />}
                  </div>

                  <div className="mt-6 overflow-hidden rounded-2xl border border-neutral-300/80 bg-[#f1efe9]">
                    <div className="border-b border-neutral-300/80 px-6 py-4">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                        HEADLINE
                      </div>
                      <h4 className="mt-2 font-serif text-2xl leading-tight">
                        {newsTitle || selectedIdea?.title || "LinkedIn Post"}
                      </h4>
                    </div>

                    <div className="px-6 py-6">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                        LINKEDIN POST
                      </div>
                      <div className="mt-4 whitespace-pre-wrap text-base leading-7 text-neutral-800">
                        {post || "Your generated LinkedIn post will appear here."}
                      </div>
                    </div>

                    {(angle || selectedIdea?.whyItMatters) && (
                      <div className="border-t border-neutral-300/80 px-6 py-5">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                          KEY TAKEAWAY
                        </div>
                        <p className="mt-2 text-sm leading-6 text-neutral-700">
                          {angle || selectedIdea?.whyItMatters}
                        </p>
                      </div>
                    )}

                    <div className="border-t border-neutral-300/80 px-6 py-4">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                        SOURCE
                      </div>
                      <p className="mt-2 text-sm text-neutral-700">
                        {newsSource || selectedIdea?.source || "PostCraft Discover"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between"><span className="text-xs text-neutral-400">Ready to take with you.</span><div className="flex items-center gap-4">
                  <button
                    onClick={savePost}
                    disabled={saveLoading}
                    className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saveLoading ? "Saving..." : editingPostId ? "Update post -" : "Save post -"}
                  </button>

                  
                  <button
                    type="button"
                    onClick={copyPost}
                    disabled={!post.trim()}
                    className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400"
                  >
                    {copied ? "Copied" : "Copy post -"}
                  </button>
                  <button onClick={openPostCard} disabled={!post.trim() || angleLoading} className="border-b border-neutral-900 pb-1 text-sm font-medium hover:pr-2 disabled:opacity-50">Review in PostCard →</button>
                </div></div>
              {saveMessage && (
                <div className={`mt-4 text-sm ${saveMessage.toLowerCase().includes("error") || saveMessage.toLowerCase().includes("could") || saveMessage.toLowerCase().includes("please") ? "text-red-700" : "text-neutral-600"}`}>
                  {saveMessage}
                </div>
              )}
                {linkedinMessage && <div className={`mt-3 text-sm ${linkedinMessage.toLowerCase().includes("failed") || linkedinMessage.toLowerCase().includes("could") || linkedinMessage.toLowerCase().includes("connect your") ? "text-red-700" : "text-neutral-600"}`}>{linkedinMessage}</div>}
              </div>
            </div>
        </section>}

        {error && (!selectedIdea || post) && <div className="border-t border-red-300 py-5 text-sm text-red-700">{error}</div>}
        <footer className="flex items-center justify-between border-t border-neutral-300/80 py-8 text-[10px] uppercase tracking-[0.16em] text-neutral-400"><span>PostCraft AI</span></footer>
      </div>
    </main>
  );
}



