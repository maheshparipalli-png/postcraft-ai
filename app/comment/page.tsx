"use client";

import { useEffect, useRef, useState } from "react";
import CommentCard from "./components/CommentCard";
import ReviewQueue from "./components/ReviewQueue";
import ScreenshotExtractor from "./components/ScreenshotExtractor";
import type { ReviewItem } from "@/lib/comment-intelligence-v2/review-queue";
import MyWordsRefiner from "./components/MyWordsRefiner";
import { refineComment } from "./lib/api";
import { generateCommentIntelligenceV2, type CommentV2Response } from "./lib/v2-api";
import { recognizeScreenshot } from "./lib/ocr";
import { addHistory, getFavorites, getHistory, removeFavorite, saveFavorite, updateHistoryComment, getReviewQueue, saveReviewQueue, getReviewInterests, saveReviewInterests } from "./lib/storage";
import type { Comment, HistoryItem, Position, Style } from "./lib/types";

const intents: Array<[Position, string]> = [
  ["Agree", "Build on the strongest point"],
  ["Partially Agree", "Add a useful nuance"],
  ["Disagree", "Challenge respectfully"],
  ["Add a Different Perspective", "Bring another angle"],
  ["Challenge the Assumption", "Test the underlying idea"],
  ["Ask a Question", "Move the conversation forward"],
];

const styles: Style[] = ["Natural", "Thought-Provoking", "Bold", "Witty", "Storytelling", "Crunchy"];
const lengths = ["Quick", "Standard", "Thoughtful"] as const;

function firstUrl(value: string) {
  const match = value.split(/\s+/).find(part => part.startsWith("https://") || part.startsWith("http://"));
  return match?.replace(/[),.;!?]+$/, "") || "";
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Unable to read the image."));
    reader.onerror = () => reject(new Error("Unable to read the image."));
    reader.readAsDataURL(file);
  });
}

type SourceImage = { id: string; name: string; data: string };

function label(value?: string) {
  return (value || "").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function mapV2Comment(item: NonNullable<CommentV2Response["comments"]>[number]): Comment {
  return {
    id: crypto.randomUUID(),
    comment_text: item.comment_text,
    quality_score: Math.round((item.rank_score ?? 0) * 10),
    why_it_works: item.why_it_works || null,
    is_favorite: false,
  };
}

export default function CommentPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [post, setPost] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceImages, setSourceImages] = useState<SourceImage[]>([]);
  const [position, setPosition] = useState<Position>("Agree");
  const [style, setStyle] = useState<Style>("Natural");
  const [length, setLength] = useState<(typeof lengths)[number]>("Standard");
  const [voice, setVoice] = useState("");
  const [useVoice, setUseVoice] = useState(false);
  const [result, setResult] = useState<CommentV2Response | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState("");
  const [refining, setRefining] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"generate" | "queue" | "favorites" | "history">("generate");
  const [favorites, setFavorites] = useState<Comment[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [myWords, setMyWords] = useState("");
  const [refinedMyWords, setRefinedMyWords] = useState("");
  const [refiningMyWords, setRefiningMyWords] = useState(false);
  const [queue,setQueue]=useState<ReviewItem[]>([]);
  const [interests,setInterests]=useState("");
  const [queueLoaded,setQueueLoaded]=useState(false);
  const [activeReview,setActiveReview]=useState<ReviewItem|null>(null);

  useEffect(() => {
    setFavorites(Object.values(getFavorites()).reverse());
    setHistory(getHistory());
    if(new URLSearchParams(window.location.search).get("view")==="queue")setView("queue");
    setQueue(getReviewQueue());setInterests(getReviewInterests());setQueueLoaded(true);
  }, []);
  useEffect(()=>{if(queueLoaded)saveReviewQueue(queue);},[queue,queueLoaded]);
  useEffect(()=>{if(queueLoaded)saveReviewInterests(interests);},[interests,queueLoaded]);

  async function prepareImage(file: File): Promise<SourceImage> {
    if (!file.type.startsWith("image/")) {
      throw new Error(`${file.name || "Selected file"} is not an image.`);
    }
    if (file.size > 12 * 1024 * 1024) {
      throw new Error(`${file.name || "Selected image"} is over 12 MB.`);
    }
    const dataUrl = await readFile(file);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Could not read ${file.name || "the image"}.`));
        img.src = objectUrl;
      });
      const maxSide = 2400;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error(`Could not prepare ${file.name || "the image"}.`);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { id: crypto.randomUUID(), data: canvas.toDataURL("image/png") || dataUrl, name: file.name || "Pasted image" };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function addImages(files: File[]) {
    const selected = files.filter(file => file.type.startsWith("image/"));
    if (!selected.length) {
      setError("Choose one or more image files.");
      return;
    }
    if (sourceImages.length + selected.length > 5) {
      setError("Add up to 5 images per source. Remove an image before adding another.");
      return;
    }
    setError("");
    const prepared: SourceImage[] = [];
    const failures: string[] = [];
    for (const file of selected) {
      try {
        prepared.push(await prepareImage(file));
      } catch (err) {
        failures.push(err instanceof Error ? err.message : `Could not read ${file.name}.`);
      }
    }
    if (prepared.length) setSourceImages(current => [...current, ...prepared]);
    if (failures.length) setError(failures.join(" "));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const imageItem = Array.from(event.clipboardData.items).find(item => item.type.startsWith("image/"));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) {
        event.preventDefault();
        void addImages([file]);
        return;
      }
    }
    const pastedText = event.clipboardData.getData("text");
    if (pastedText) {
      const url = firstUrl(pastedText);
      if (url) setSourceUrl(url);
    }
  }

  function removeImage(id: string) {
    setSourceImages(current => current.filter(image => image.id !== id));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function clearImages() {
    setSourceImages([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function resetComposer() {
    setActiveReview(null);
    setPost("");
    setSourceUrl("");
    clearImages();
    setPosition("Agree");
    setStyle("Natural");
    setLength("Standard");
    setVoice("");
    setUseVoice(false);
    setResult(null);
    setComments([]);
    setError("");
    setCopied(null);
    setRefining(null);
  }

  async function generate() {
    setError("");

    const detectedUrl = firstUrl(post.trim());
    const effectiveUrl = activeReview?.url || detectedUrl || sourceUrl.trim();

    if (!post.trim() && !sourceImages.length && !effectiveUrl) {
      setError("Paste a LinkedIn post, paste an image, or add a public LinkedIn link first.");
      return;
    }

    setLoading(true);
    setResult(null);
    setComments([]);
    try {
      let postForAnalysis = post.trim();
      if (sourceImages.length) {
        const extractedImages: Array<{ text: string; confidence: number; name: string }> = [];
        for (const [index, image] of sourceImages.entries()) {
          const extracted = await recognizeScreenshot(image.data, status => setOcrProgress(`Image ${index + 1} of ${sourceImages.length}: ${status}`));
          extractedImages.push({ ...extracted, name: image.name });
        }
        const recognizedText = extractedImages.map((image, index) => `Screenshot ${index + 1} · ${image.name}\n${image.text}`).join("\n\n");
        const normalizedExisting = postForAnalysis.replace(/\s+/g, " ").toLowerCase();
        const normalizedExtracted = recognizedText.replace(/\s+/g, " ").toLowerCase();
        if (!postForAnalysis) {
          postForAnalysis = recognizedText;
        } else if (normalizedExisting.includes(normalizedExtracted)) {
          // Keep the complete pasted source when it already includes the screenshot text.
        } else if (!normalizedExtracted.includes(normalizedExisting)) {
          postForAnalysis = `${postForAnalysis}\n\n${recognizedText}`;
        } else {
          postForAnalysis = recognizedText;
        }
        if (postForAnalysis.length > 55_000) {
          setPost(postForAnalysis.slice(0, 55_000));
          clearImages();
          setError("Combined screenshot text is over 55,000 characters. The first 55,000 characters were loaded. Review and shorten the source before generating comments.");
          return;
        }
        setPost(postForAnalysis);
        clearImages();
        const lowConfidence = extractedImages.filter(image => image.confidence < 75);
        if (lowConfidence.length) {
          setError(`Screenshot text needs review. Recognition confidence was below 75% for ${lowConfidence.map(image => image.name).join(", ")}. Correct the extracted text, then generate comments again.`);
          return;
        }
      }
      const response = await generateCommentIntelligenceV2({
        post: postForAnalysis || effectiveUrl || "Image source",
        sourceUrl: effectiveUrl,
        position,
        style,
        length,
        voice: useVoice ? voice : "",
      });

      const mapped = (response.comments ?? []).map(mapV2Comment);
      setResult(response);
      setComments(mapped);

      if (mapped.length) {
        const item: HistoryItem = {
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          post: postForAnalysis,
          url: effectiveUrl,
          platform: "LinkedIn",
          position,
          comments: mapped,
        };
        addHistory(item);
        setHistory(getHistory());
        if(activeReview) setQueue(current=>current.map(review=>review.id===activeReview.id?{...review,status:"drafted",historyId:item.id,draft:{comments:mapped,position,style,length}}:review));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Comment Intelligence could not complete the analysis.");
    } finally {
      setOcrProgress("");
      setLoading(false);
    }
  }

  async function copyComment(comment: Comment) {
    try {
      await navigator.clipboard.writeText(comment.comment_text);
      setCopied(comment.id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("Copy failed. Your browser may have blocked clipboard access.");
    }
  }

  function favorite(comment: Comment) {
    const next = !comment.is_favorite;
    const updated = { ...comment, is_favorite: next };
    setComments(current => current.map(item => item.id === comment.id ? updated : item));
    if (next) saveFavorite(updated);
    else removeFavorite(comment.id);
    setFavorites(Object.values(getFavorites()).reverse());
  }

  async function refine(comment: Comment, instruction: string) {
    setError("");
    setRefining(comment.id);
    try {
      const refined = await refineComment(comment, instruction, "LinkedIn", { position, styles: [style], depth: length === "Thoughtful" ? "High" : length === "Quick" ? "Easy to Understand" : "Medium" });
      if (!refined.comment_text) throw new Error("Refine returned no comment.");
      const updated = {
        ...comment,
        comment_text: refined.comment_text,
        quality_score: refined.quality_score ?? comment.quality_score,
        why_it_works: refined.why_it_works ?? comment.why_it_works,
      };
      setComments(current => current.map(item => item.id === comment.id ? updated : item));
      updateHistoryComment(updated);
      setHistory(getHistory());
      setQueue(current=>current.map(item=>item.draft?.comments.some(c=>c.id===updated.id)?{...item,draft:{...item.draft,comments:item.draft.comments.map(c=>c.id===updated.id?updated:c)}}:item));
      if (getFavorites()[comment.id]) { saveFavorite(updated); setFavorites(Object.values(getFavorites()).reverse()); }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refine failed.");
    } finally {
      setRefining(null);
    }
  }

  function share(comment: Comment) {
    void (async () => {
      try {
        if ("share" in navigator) await navigator.share({ text: comment.comment_text });
        else await copyComment(comment);
      } catch {
        // User cancelled the native share sheet.
      }
    })();
  }

  async function refineMyWords() {
    const draft = myWords.trim();
    if (!draft) {
      setError("Write your comment first.");
      return;
    }
    setError("");
    setRefiningMyWords(true);
    try {
      const refined = await refineComment(
        { id: "my-words", comment_text: draft, quality_score: 0, why_it_works: null, is_favorite: false },
        "Refine this comment while preserving my exact meaning, point of view, and personal voice. Do not introduce new ideas or arguments. Make it natural, clear, concise, and easy to understand.",
        "LinkedIn",
        { position, styles: [style], depth: length === "Thoughtful" ? "High" : length === "Quick" ? "Easy to Understand" : "Medium" }
      );
      if (!refined.comment_text) throw new Error("AI returned no refined comment.");
      setRefinedMyWords(refined.comment_text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to refine your comment.");
    } finally {
      setRefiningMyWords(false);
    }
  }

  async function copyRefinedMyWords() {
    if (!refinedMyWords) return;
    try {
      await navigator.clipboard.writeText(refinedMyWords);
      setCopied("my-words");
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("Copy failed. Your browser may have blocked clipboard access.");
    }
  }

  function loadHistoryItem(item: HistoryItem) {
    setActiveReview(null);
    setPost(item.post);
    setSourceUrl(item.url);
    setPosition(item.position);
    clearImages();
    const saved=getFavorites();
    setComments(item.comments.map(comment=>saved[comment.id]||{...comment,is_favorite:false}));
    setResult({message:"Previously generated responses."});
    setView("generate");
    setError("");
  }

  function openReview(item:ReviewItem){
    setActiveReview(item);setPost(item.text);setSourceUrl(item.url);clearImages();setError("");setPosition("Agree");setStyle("Natural");setLength("Standard");setResult(null);setComments([]);
    const previous=item.historyId?getHistory().find(history=>history.id===item.historyId):undefined;
    if(item.draft||previous){const saved=getFavorites();const draft=item.draft;setPosition(draft?.position||previous!.position);if(draft){setStyle(draft.style);setLength(draft.length);}setComments((draft?.comments||previous!.comments).map(comment=>saved[comment.id]||{...comment,is_favorite:false}));setResult({message:"Previously generated responses."});}
    setView("generate");
  }
  return (
    <main className="min-h-screen bg-[#f7f6f2] text-neutral-950">
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
        <header className="border-b border-neutral-300/80 py-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[.22em] text-neutral-500">Ninety6 AI · LinkedIn</div>
              <h1 className="mt-1 font-serif text-3xl font-semibold tracking-[-.04em]">COMMENT</h1>
              <p className="mt-2 text-sm text-neutral-500">Understand the post first. Find a real reason to respond. Then write.</p>
            </div>
            <div className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-500">Comment Intelligence V2</div>
          </div>
        </header>

        <nav className="mb-8 flex flex-wrap gap-2 border-b border-neutral-200 py-4">
          {(["generate", "queue", "favorites", "history"] as const).map(item => (
            <button key={item} type="button" onClick={() => setView(item)} disabled={loading || !!refining}
              className={view === item ? "rounded-full bg-neutral-900 px-4 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-600"}>
              {item === "generate" ? "Comment" : item === "queue" ? `Review Queue (${queue.length})` : item === "favorites" ? `Favorites (${favorites.length})` : `History (${history.length})`}
            </button>
          ))}
        </nav>

        {error && <div role="alert" className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {view === "queue" ? <ReviewQueue items={queue} onChange={setQueue} onCompose={openReview} interests={interests} onInterests={setInterests}/> : view === "history" ? (
          <section className="space-y-3">
            <SectionTitle eyebrow="Recent" title="Comment history" />
            {history.length === 0 ? <Empty text="Your recent LinkedIn comment generations will appear here." /> : history.map(item => (
              <button key={item.id} type="button" onClick={() => loadHistoryItem(item)}
                className="block w-full border border-neutral-200 bg-white p-5 text-left hover:border-neutral-900">
                <div className="flex items-center justify-between gap-4">
                  <div className="text-xs font-semibold">LinkedIn · {item.position}</div>
                  <div className="text-[10px] text-neutral-400">{new Date(item.created_at).toLocaleString()}</div>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-neutral-700">{item.post || item.url || "Attached source"}</p>
                <div className="mt-2 text-xs text-neutral-400">{item.comments.length} comments</div>
              </button>
            ))}
          </section>
        ) : view === "favorites" ? (
          <section className="space-y-4">
            <SectionTitle eyebrow="Saved" title="Favorite comments" />
            {favorites.length === 0 ? <Empty text="Save a comment and it will stay here." /> : favorites.map(comment => (
              <CommentCard key={comment.id} comment={comment} copied={copied === comment.id} refining={refining === comment.id}
                onCopy={() => void copyComment(comment)} onFavorite={() => favorite(comment)}
                onRefine={instruction => void refine(comment, instruction)} onShare={() => share(comment)} />
            ))}
          </section>
        ) : (
          <>
            {activeReview && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b6d5c5] bg-[#e5efe8] p-4 text-xs text-[#175c49]"><span>Review Queue · {activeReview.author || "Selected post"} · Review, then generate your own response.</span><button type="button" disabled={loading || !!refining} onClick={()=>setView("queue")} className="font-semibold underline">Back to Review Queue</button></div>}
            <section className="grid gap-8 py-6 lg:grid-cols-[1.05fr_.95fr]">
              <div>
                <SectionTitle eyebrow="1 · Source" title="Paste the LinkedIn post" />
                <div className="border border-neutral-200 bg-white">
                  <textarea value={post}
                    onChange={e => { setPost(e.target.value); setSourceUrl(firstUrl(e.target.value) || activeReview?.url || ""); setError(""); }}
                    onPaste={handlePaste}
                    placeholder="Paste the full LinkedIn post, a public LinkedIn link, or paste a screenshot/image here…"
                    className="min-h-[300px] w-full resize-y border-0 bg-white p-5 text-sm leading-6 outline-none focus:ring-0" />
                  <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-4 py-3">
                    <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { const files = Array.from(e.target.files ?? []); if (files.length) void addImages(files); }} />
                    <button type="button" disabled={sourceImages.length >= 5} onClick={() => fileInputRef.current?.click()} className="border border-neutral-300 px-3 py-2 text-xs font-semibold hover:border-neutral-900 disabled:cursor-not-allowed disabled:opacity-50">Add images</button>
                    <span className="text-[11px] text-neutral-500">Add up to 5 images. OCR runs in your browser; only the extracted text is sent for analysis.</span>
                    {sourceUrl && <span className="w-full truncate text-xs text-neutral-500"><strong>Link detected:</strong> {sourceUrl}</span>}
                  </div>
                  {sourceImages.length > 0 && (
                    <div className="space-y-3 border-t border-neutral-100 p-4">
                      {sourceImages.map((image, index) => <div key={image.id} className="border border-neutral-200 p-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-400">Image {index + 1} · {image.name}</span>
                          <button type="button" onClick={() => removeImage(image.id)} className="text-xs font-semibold text-neutral-600 underline">Remove</button>
                        </div>
                        <img src={image.data} alt={`LinkedIn source image ${index + 1}: ${image.name}`} className="max-h-72 max-w-full border border-neutral-200 object-contain" />
                        <ScreenshotExtractor key={image.id} image={image.data} disabled={loading} onUse={text=>{setPost(current=>current.trim()&&current.trim()!==sourceUrl?current.trim()+"\n\n"+text:text);removeImage(image.id);setError("");}}/>
                      </div>)}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <SectionTitle eyebrow="2 · Response" title="Choose how you want to contribute" />
                <div className="grid gap-2 sm:grid-cols-2">
                  {intents.map(([value, text]) => (
                    <button key={value} type="button" onClick={() => setPosition(value)}
                      className={position === value ? "border border-neutral-900 bg-neutral-900 px-3 py-3 text-left text-xs font-semibold text-white" : "border border-neutral-200 bg-white px-3 py-3 text-left text-xs text-neutral-600 hover:border-neutral-900"}>
                      {text}
                    </button>
                  ))}
                </div>

                <div className="mt-4 border border-neutral-200 bg-white p-5">
                  <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Style</div>
                  <div className="mt-3 flex flex-wrap gap-2">{styles.map(item => <Chip key={item} active={style === item} onClick={() => setStyle(item)}>{item}</Chip>)}</div>
                </div>

                <div className="mt-4 border border-neutral-200 bg-white p-5">
                  <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Length</div>
                  <div className="mt-3 flex flex-wrap gap-2">{lengths.map(item => <Chip key={item} active={length === item} onClick={() => setLength(item)}>{item}</Chip>)}</div>
                </div>

                <div className="mt-4 border border-neutral-200 bg-white p-5">
                  <label className="flex items-center gap-2 text-xs text-neutral-700">
                    <input type="checkbox" checked={useVoice} onChange={e => setUseVoice(e.target.checked)} />
                    Use my writing voice
                  </label>
                  {useVoice && <textarea value={voice} onChange={e => setVoice(e.target.value)} placeholder="Paste 2–3 examples of comments you would actually write. V2 will not invent personal experience." className="mt-3 min-h-28 w-full border border-neutral-200 bg-neutral-50 p-3 text-xs leading-5 outline-none focus:border-neutral-900" />}
                </div>

                <div className="mt-4 flex gap-2">
                  <button type="button" onClick={resetComposer} disabled={loading} className="border border-neutral-300 bg-white px-4 py-3 text-xs font-semibold hover:border-neutral-900 disabled:opacity-50">Reset</button>
                  <button type="button" disabled={loading} onClick={() => void generate()} className="flex-1 bg-neutral-900 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                    {loading ? ocrProgress || "Understanding the post and finding real response opportunities…" : "Generate comments"}
                  </button>
                </div>
              </div>
            </section>

            <MyWordsRefiner
              draft={myWords}
              refined={refinedMyWords}
              loading={refiningMyWords}
              onDraftChange={value => { setMyWords(value); setRefinedMyWords(""); }}
              onRefine={() => void refineMyWords()}
              onCopy={() => void copyRefinedMyWords()}
            />

            {result?.notice && <div role="status" className="mt-6 border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{result.notice}</div>}

            {result && (
              <section className="border-t border-neutral-300 pt-10">
                <div className="grid gap-8 lg:grid-cols-[.8fr_1.2fr]">
                  <aside className="space-y-4">
                    {result.analysis && <Panel title="Post intelligence">
                      <div className="text-xs font-semibold uppercase tracking-[.12em] text-neutral-400">{label(result.analysis?.postType)}</div>
                      <p className="mt-3 text-sm leading-6 text-neutral-700">{result.analysis?.coreMessage || "No core message returned."}</p>
                      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                        <div><span className="text-neutral-400">Tone</span><div className="mt-1 font-medium">{result.analysis?.emotionalTone || "—"}</div></div>
                        <div><span className="text-neutral-400">Author intent</span><div className="mt-1 font-medium">{result.analysis?.authorIntent || "—"}</div></div>
                      </div>
                    </Panel>}
                    <Panel title="Why respond?">
                      {result.opportunities?.length ? <div className="space-y-3">{result.opportunities.map((item, i) => (
                        <div key={i} className="border-l-2 border-neutral-300 pl-3">
                          <div className="text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-400">{label(item.type)}</div>
                          <p className="mt-1 text-xs leading-5 text-neutral-700">{item.contribution}</p>
                        </div>
                      ))}</div> : <p className="text-sm text-neutral-500">{result.message || "No strong response opportunity found."}</p>}
                    </Panel>
                  </aside>

                  <div>
                    <div className="mb-4 flex items-end justify-between">
                      <div><div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">3 · Human review</div><h2 className="mt-1 font-serif text-3xl">Best responses</h2></div>
                      <span className="text-xs text-neutral-500">{comments.length} options</span>
                    </div>

                    {result.noStrongOpportunity ? (
                      <div className="border border-neutral-200 bg-white p-8">
                        <div className="text-sm font-semibold">No strong comment opportunity.</div>
                        <p className="mt-2 text-sm leading-6 text-neutral-500">{result.message || "Comment Intelligence chose not to manufacture a response."}</p>
                      </div>
                    ) : comments.length === 0 ? (
                      <div className="border border-neutral-200 bg-white p-8">
                        <div className="text-sm font-semibold">No response passed the quality gate.</div>
                        <p className="mt-2 text-sm leading-6 text-neutral-500">That is intentional. Try a different response angle or a clearer source.</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {comments.map(comment => <CommentCard key={comment.id} comment={comment} copied={copied === comment.id} refining={refining === comment.id}
                          onCopy={() => void copyComment(comment)} onFavorite={() => favorite(comment)}
                          onRefine={instruction => void refine(comment, instruction)} onShare={() => share(comment)} />)}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return <div className="mb-4"><p className="text-xs font-medium uppercase tracking-[0.18em] text-neutral-400">{eyebrow}</p><h2 className="mt-1 text-xl font-semibold text-neutral-950">{title}</h2></div>;
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500">{text}</div>;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={active ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 bg-white px-3.5 py-2 text-xs text-neutral-600 hover:border-neutral-900"}>{children}</button>;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="border border-neutral-200 bg-white p-5"><div className="mb-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">{title}</div>{children}</div>;
}
