"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { recognizeScreenshot } from "@/app/comment/lib/ocr";
import type { InspirationAnalysis, InspirationFormat, InspirationSourceMethod } from "@/lib/studio/inspiration/domain";

type InspirationItem = {
  id: string;
  title: string;
  author_label: string;
  source_method: InspirationSourceMethod;
  source_url: string | null;
  raw_text: string;
  asset_path: string | null;
  format_detected: InspirationFormat;
  analysis: Partial<InspirationAnalysis>;
  tags: string[];
  notes: string;
  created_at: string;
};

export default function InspirationClient() {
  const router = useRouter();
  const [items, setItems] = useState<InspirationItem[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");

  const [search, setSearch] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");

  const [method, setMethod] = useState<InspirationSourceMethod>("text");
  const [title, setTitle] = useState("");
  const [authorLabel, setAuthorLabel] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [rawText, setRawText] = useState("");
  const [notes, setNotes] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrStatus, setOcrStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const [applyTarget, setApplyTarget] = useState<InspirationItem | null>(null);
  const [applyTopic, setApplyTopic] = useState("");
  const [applyNotes, setApplyNotes] = useState("");
  const [applying, setApplying] = useState(false);
  const [busyId, setBusyId] = useState("");

  const loadLibrary = useCallback(async (qValue: string, fmtValue: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (qValue.trim()) qs.set("q", qValue.trim());
      if (fmtValue !== "all") qs.set("format", fmtValue);
      const res = await fetch(`/api/studio/inspiration?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load inspiration library.");
      setMigrationPending(Boolean(data.migrationPending));
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load inspiration library.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary("", "all");
  }, [loadLibrary]);

  async function handleFileSelect(file: File | null) {
    setSelectedFile(file);
    setOcrStatus("");
    setError("");
    if (!file) return;

    if (file.type.startsWith("image/")) {
      setMethod(file.name.toLowerCase().includes("screen") ? "screenshot" : "image");
      try {
        const result = await recognizeScreenshot(file, (msg) => setOcrStatus(msg));
        setRawText((prev) => (prev.trim() ? prev : result.text));
        setOcrStatus(`OCR extracted ${result.text.length} characters (${Math.round(result.confidence)}% confidence).`);
      } catch (err) {
        setOcrStatus(err instanceof Error ? err.message : "OCR could not extract text; you can still paste text or save image.");
      }
    } else if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      setMethod("pdf");
      setOcrStatus("PDF attached. Server will validate signature and extract readable text upon import.");
    }
  }

  async function handleImport(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setWarning("");

    try {
      let response: Response;
      if (selectedFile) {
        const formData = new FormData();
        formData.set("title", title);
        formData.set("authorLabel", authorLabel);
        formData.set("sourceMethod", method);
        formData.set("sourceUrl", sourceUrl);
        formData.set("rawText", rawText);
        formData.set("notes", notes);
        formData.set("tags", tagsText);
        formData.set("file", selectedFile);
        response = await fetch("/api/studio/inspiration", { method: "POST", body: formData });
      } else {
        response = await fetch("/api/studio/inspiration", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            authorLabel,
            sourceMethod: method,
            sourceUrl,
            rawText,
            notes,
            tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
          }),
        });
      }

      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Could not import LinkedIn inspiration.");
      if (data.warning) setWarning(data.warning);

      setTitle("");
      setAuthorLabel("");
      setSourceUrl("");
      setRawText("");
      setNotes("");
      setTagsText("");
      setSelectedFile(null);
      setOcrStatus("");
      await loadLibrary(search, formatFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import LinkedIn inspiration.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReanalyze(id: string) {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(`/api/studio/inspiration/${encodeURIComponent(id)}/analyze`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not analyze inspiration item.");
      setItems((prev) => prev.map((item) => (item.id === id ? data.item : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Remove this item from your Inspiration Library?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/studio/inspiration/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not delete item.");
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete item.");
    } finally {
      setBusyId("");
    }
  }

  async function handleApplySubmit(event: FormEvent) {
    event.preventDefault();
    if (!applyTarget) return;
    setApplying(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/inspiration/${encodeURIComponent(applyTarget.id)}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: applyTopic, notes: applyNotes }),
      });
      const data = await res.json();
      if (!res.ok || !data?.project?.id) throw new Error(data?.error || "Could not create Studio project.");
      router.push(`/studio/${data.project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply inspiration.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div className="border-b border-neutral-300 pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Discover · Manual Reference Workflow</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">LinkedIn Inspiration Library</h1>
        <p className="mt-2 max-w-3xl text-sm text-neutral-600">
          Manually import LinkedIn posts via pasted text, URL metadata, screenshots/images (OCR), or PDF carousels. PostCraft deconstructs the structure without scraping LinkedIn or copying source wording.
        </p>
      </div>

      {migrationPending && (
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          Stage 3 Inspiration table requires migration <code>20261218120000_inspiration_and_intelligence.sql</code> on the database before saving items.
        </div>
      )}

      {error && <div className="mt-6 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900">{error}</div>}
      {warning && <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900">{warning}</div>}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-neutral-300 bg-white p-6 lg:col-span-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Manual Import</p>
          <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">Add Reference Post</h2>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {(
              [
                ["text", "Paste Text"],
                ["url", "LinkedIn URL"],
                ["screenshot", "Screenshot / Image"],
                ["pdf", "PDF Carousel"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMethod(key)}
                className={method === key
                  ? "rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
                  : "rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:border-neutral-900"}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleImport} className="mt-4 grid gap-3">
            {(method === "screenshot" || method === "image" || method === "pdf") && (
              <label className="grid gap-1 rounded-xl border border-dashed border-neutral-300 bg-[#faf9f6] p-3.5 text-xs text-neutral-700">
                <span className="font-semibold text-neutral-900">
                  {method === "pdf" ? "Upload PDF Carousel (<= 15 MB)" : "Upload Screenshot or Image (<= 12 MB for OCR)"}
                </span>
                <input
                  type="file"
                  accept={method === "pdf" ? "application/pdf,.pdf" : "image/png,image/jpeg,image/webp"}
                  onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
                  className="text-xs"
                />
                {ocrStatus && <span className="text-[11px] text-emerald-800">{ocrStatus}</span>}
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Reference label (optional)"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={authorLabel}
                onChange={(e) => setAuthorLabel(e.target.value)}
                placeholder="Author name / handle (optional)"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
            </div>

            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://www.linkedin.com/posts/... (optional metadata only)"
              className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
            />

            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste the LinkedIn post text or review OCR-extracted text..."
              className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
            />

            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma-separated, e.g. founder-story, framework, carousel)"
              className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
            />

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Why did this catch your eye? (optional)"
              className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
            />

            <button
              type="submit"
              disabled={saving || migrationPending}
              className="rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {saving ? "Saving & Analyzing Structure…" : "Save & Analyze Inspiration"}
            </button>
          </form>
        </section>

        <section className="grid gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-300 bg-white p-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hooks, tags, structure patterns, authors..."
              className="min-w-[200px] flex-1 rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
            />
            <select
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value);
                void loadLibrary(search, e.target.value);
              }}
              className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3 py-2 text-xs font-medium"
            >
              <option value="all">All formats</option>
              <option value="text">Text</option>
              <option value="image">Image</option>
              <option value="carousel_pdf">PDF Carousel</option>
              <option value="video">Video</option>
              <option value="article">Article</option>
            </select>
            <button
              type="button"
              onClick={() => void loadLibrary(search, formatFilter)}
              className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium hover:border-neutral-900"
            >
              Search
            </button>
          </div>

          {applyTarget && (
            <form onSubmit={handleApplySubmit} className="rounded-2xl border-2 border-neutral-900 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold text-neutral-950">
                  Apply Pattern to Original Idea: {applyTarget.title}
                </h3>
                <button type="button" onClick={() => setApplyTarget(null)} className="text-xs text-neutral-500 underline">
                  Cancel
                </button>
              </div>
              <p className="mt-1 text-xs text-neutral-600">
                Structure applied: {applyTarget.analysis?.structurePattern || "Original structure"}. Only your own topic and notes are used for content generation.
              </p>
              <div className="mt-3 grid gap-2.5">
                <input
                  required
                  value={applyTopic}
                  onChange={(e) => setApplyTopic(e.target.value)}
                  placeholder="Your original topic or thesis *"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={applyNotes}
                  onChange={(e) => setApplyNotes(e.target.value)}
                  placeholder="Your personal experience, verified data, or perspective..."
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={applying}
                    className="rounded-full bg-neutral-900 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                  >
                    {applying ? "Creating Project…" : "Launch in Content Studio →"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {loading ? (
            <div className="rounded-2xl border border-neutral-300 bg-white p-6 text-sm text-neutral-500">Loading library…</div>
          ) : !items.length ? (
            <div className="rounded-2xl border border-neutral-300 bg-white p-6 text-sm text-neutral-600">
              No saved LinkedIn references match your filter yet. Import one on the left to build your structural library.
            </div>
          ) : (
            <div className="grid gap-4">
              {items.map((item) => (
                <article key={item.id} className="rounded-2xl border border-neutral-300 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-700">
                          {item.source_method} · {item.format_detected}
                        </span>
                        {item.author_label && <span className="text-xs text-neutral-500">by {item.author_label}</span>}
                      </div>
                      <h3 className="mt-1.5 font-serif text-lg font-semibold text-neutral-950">{item.title}</h3>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => { setApplyTarget(item); setApplyTopic(""); setApplyNotes(""); }}
                        className="rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        Apply Pattern →
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleReanalyze(item.id)}
                        className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:border-neutral-900 disabled:opacity-50"
                      >
                        {busyId === item.id ? "Working…" : "Re-analyze"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id)}
                        className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs text-red-700 hover:border-red-600 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {item.analysis?.hookArchetype && (
                    <div className="mt-3 grid gap-2 rounded-xl bg-[#faf9f6] p-3.5 text-xs text-neutral-700 sm:grid-cols-2">
                      <div><strong>Hook:</strong> {item.analysis.hookArchetype}</div>
                      <div><strong>Structure:</strong> {item.analysis.structurePattern}</div>
                      <div><strong>Storytelling:</strong> {item.analysis.storytellingDevice}</div>
                      <div><strong>Engagement / CTA:</strong> {item.analysis.engagementTechnique} · {item.analysis.ctaPattern}</div>
                      {item.analysis.keyTakeaway && (
                        <div className="sm:col-span-2"><strong>Takeaway:</strong> {item.analysis.keyTakeaway}</div>
                      )}
                    </div>
                  )}

                  {item.raw_text && (
                    <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-xs text-neutral-600">{item.raw_text}</p>
                  )}

                  {item.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.tags.map((tag) => (
                        <span key={tag} className="rounded-full border border-neutral-200 px-2.5 py-0.5 text-[11px] text-neutral-600">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
