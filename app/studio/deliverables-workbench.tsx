"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { buildCardSvg } from "@/lib/postcard/card-layout";
import { carouselSlideSvg, renderCarouselPdf } from "@/lib/postcard/carousel-pdf";
import { sendToCarouselStudio, sendToPostCard } from "@/lib/postcard/handoff";
import { DELIVERABLE_FORMAT_METADATA, type StudioDeliverableFormat } from "@/lib/studio/projects-domain";
import {
  deliverableToMarkdown,
  type DeliverablePayload,
  type VisualCardStyle,
} from "@/lib/studio/creation/domain";
import type { DeliverableWithHistory } from "@/lib/studio/creation/store";

const visualStyleOptions: Array<{ value: VisualCardStyle; label: string }> = [
  { value: "insights", label: "Key Insights" },
  { value: "infographic", label: "Infographic" },
  { value: "stat", label: "Statistic Card" },
  { value: "comparison", label: "Comparison" },
  { value: "timeline", label: "Timeline" },
  { value: "process", label: "Process Diagram" },
  { value: "before_after", label: "Before & After" },
  { value: "news", label: "News Brief" },
  { value: "trend", label: "Trend Snapshot" },
  { value: "perspective", label: "Perspective" },
  { value: "headline", label: "Minimal Headline" },
];

export default function DeliverablesWorkbench({
  projectId,
  projectTitle,
  sourceUrl,
  selectedFormats,
}: {
  projectId: string;
  projectTitle: string;
  sourceUrl: string | null;
  selectedFormats: StudioDeliverableFormat[];
}) {
  const router = useRouter();
  const [deliverables, setDeliverables] = useState<DeliverableWithHistory[]>([]);
  const [activeFormat, setActiveFormat] = useState<StudioDeliverableFormat>("text");
  const [draftPayload, setDraftPayload] = useState<DeliverablePayload | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [brandName, setBrandName] = useState("PostCraft Studio");
  const [brandHandle, setBrandHandle] = useState("@postcraft");

  const [customInstruction, setCustomInstruction] = useState("");
  const [loading, setLoading] = useState(true);
  const [generatingFormat, setGeneratingFormat] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const syncSelection = useCallback((rows: DeliverableWithHistory[], preferred?: StudioDeliverableFormat) => {
    const targetFormat =
      (preferred && rows.some((r) => r.format === preferred) ? preferred : null) ||
      (rows.some((r) => r.format === activeFormat) ? activeFormat : rows[0]?.format ?? "text");
    setActiveFormat(targetFormat);
    const match = rows.find((r) => r.format === targetFormat);
    setDraftPayload(match?.currentPayload ?? null);
    setSlideIndex(0);
  }, [activeFormat]);

  const loadDeliverables = useCallback(async (preferred?: StudioDeliverableFormat) => {
    try {
      const [delivRes, brandRes] = await Promise.all([
        fetch(`/api/studio/projects/${encodeURIComponent(projectId)}/deliverables`, { cache: "no-store" }),
        fetch("/api/studio/brand-profile", { cache: "no-store" }),
      ]);
      const delivData = await delivRes.json();
      if (!delivRes.ok) throw new Error(delivData?.error || "Could not load deliverables.");
      const rows = (delivData.deliverables ?? []) as DeliverableWithHistory[];
      setDeliverables(rows);
      syncSelection(rows, preferred);

      const brandData = await brandRes.json().catch(() => null);
      if (brandData?.profile?.display_name) setBrandName(brandData.profile.display_name);
      else if (brandData?.seeded?.displayName) setBrandName(brandData.seeded.displayName);
      if (brandData?.profile?.handle) setBrandHandle(brandData.profile.handle);
      else if (brandData?.seeded?.handle) setBrandHandle(brandData.seeded.handle);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deliverables.");
    } finally {
      setLoading(false);
    }
  }, [projectId, syncSelection]);

  useEffect(() => {
    void loadDeliverables();
  }, [loadDeliverables]);

  async function generateFormats(formatsToRun: StudioDeliverableFormat[]) {
    if (!formatsToRun.length) return;
    setGeneratingFormat(formatsToRun.length > 1 ? "batch" : formatsToRun[0]);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(projectId)}/deliverables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          formatsToRun.length === 1
            ? { format: formatsToRun[0], customInstruction }
            : { formats: formatsToRun, customInstruction },
        ),
        signal: AbortSignal.timeout(240_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Generation failed.");
      const rows = (data.deliverables ?? []) as DeliverableWithHistory[];
      setDeliverables(rows);
      syncSelection(rows, formatsToRun[0]);
      const failed = Array.isArray(data.results)
        ? data.results.filter((r: { ok: boolean }) => !r.ok)
        : [];
      if (failed.length) {
        setNotice(`Generated ${formatsToRun.length - failed.length} format(s); ${failed.map((f: { format: string; error?: string }) => `${f.format}: ${f.error || "failed"}`).join("; ")}`);
      } else {
        setNotice(`Generated ${formatsToRun.join(", ")} with new immutable revision(s).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setGeneratingFormat("");
    }
  }

  const activeDeliverable = deliverables.find((d) => d.format === activeFormat) ?? null;

  async function saveRevision(nextStatus?: "draft" | "approved", restoreRevisionId?: string) {
    if (!activeDeliverable) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/studio/projects/${encodeURIComponent(projectId)}/deliverables/${encodeURIComponent(activeDeliverable.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            restoreRevisionId
              ? { restoreRevisionId }
              : { payload: draftPayload, ...(nextStatus ? { status: nextStatus } : {}) },
          ),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not save revision.");
      const rows = (data.deliverables ?? []) as DeliverableWithHistory[];
      setDeliverables(rows);
      syncSelection(rows, activeFormat);
      setNotice(
        restoreRevisionId
          ? "Restored selected revision as the latest version."
          : nextStatus === "approved"
            ? "Output saved and marked approved."
            : "Saved new immutable revision.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save revision.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCarouselPdf() {
    if (!draftPayload || (draftPayload.format !== "carousel" && draftPayload.format !== "presentation")) return;
    setExportingPdf(true);
    setError("");
    try {
      const blob = await renderCarouselPdf({
        enabled: true,
        documentTitle: draftPayload.documentTitle || projectTitle,
        template: draftPayload.template,
        accentColor: draftPayload.accentColor,
        slides: draftPayload.slides,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(draftPayload.documentTitle || "carousel").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  function downloadMarkdown() {
    if (!draftPayload) return;
    const text = deliverableToMarkdown(projectTitle, draftPayload);
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${draftPayload.format}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openHandoff(kind: "postcard" | "carousel") {
    if (!draftPayload) return;
    const textDeliverable = deliverables.find((d) => d.format === "text")?.currentPayload;
    const companionText =
      textDeliverable && textDeliverable.format === "text"
        ? [textDeliverable.hook, textDeliverable.body, textDeliverable.cta].filter(Boolean).join("\n\n")
        : draftPayload.format === "text"
          ? [draftPayload.hook, draftPayload.body, draftPayload.cta].filter(Boolean).join("\n\n")
          : projectTitle;

    if (kind === "postcard") {
      const visual = draftPayload.format === "poster" || draftPayload.format === "infographic" ? draftPayload : null;
      const route = sendToPostCard({
        origin: "studio",
        sourceTitle: visual?.headline || projectTitle,
        headline: visual?.headline || projectTitle,
        body: visual ? visual.points.join("\n") : companionText,
        closing: visual?.takeaway || "",
        linkedinPost: companionText,
        sourceUrl: sourceUrl || "",
        source: visual?.sourceLabel || brandName,
      });
      router.push(route);
      return;
    }

    const carousel = draftPayload.format === "carousel" || draftPayload.format === "presentation" ? draftPayload : null;
    const route = sendToCarouselStudio({
      origin: "studio",
      sourceTitle: carousel?.documentTitle || projectTitle,
      headline: carousel?.documentTitle || projectTitle,
      body: carousel ? carousel.slides.map((s) => `${s.title}: ${s.body}`).join("\n") : companionText,
      linkedinPost: companionText,
      sourceUrl: sourceUrl || "",
      source: brandName,
      autoBuildCarousel: true,
    });
    router.push(route);
  }

  const cardPreviewSvg =
    draftPayload && (draftPayload.format === "poster" || draftPayload.format === "infographic")
      ? buildCardSvg({
          template: "story",
          background: draftPayload.background,
          format: draftPayload.cardFormat,
          name: brandName,
          handle: brandHandle,
          headline: draftPayload.headline,
          body: draftPayload.points.join("\n"),
          closing: draftPayload.takeaway,
          source: draftPayload.sourceLabel,
          photo: null,
          visualStyle: draftPayload.visualStyle,
        }).svg
      : null;

  const slidePreviewSvg =
    draftPayload && (draftPayload.format === "carousel" || draftPayload.format === "presentation") && draftPayload.slides.length
      ? carouselSlideSvg(
          draftPayload.slides[Math.min(slideIndex, draftPayload.slides.length - 1)],
          Math.min(slideIndex, draftPayload.slides.length - 1),
          draftPayload.slides.length,
          { template: draftPayload.template, accentColor: draftPayload.accentColor },
        )
      : null;

  return (
    <div className="rounded-2xl border border-neutral-300 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">3. Multi-Format Production &amp; Revisions</span>
          <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">Generate, Edit &amp; Preview Formats</h2>
        </div>
        <button
          type="button"
          disabled={Boolean(generatingFormat) || !selectedFormats.length}
          onClick={() => void generateFormats(selectedFormats)}
          className="rounded-full bg-neutral-900 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {generatingFormat === "batch"
            ? "Generating Selected Formats…"
            : `Generate ${selectedFormats.length} Selected Format${selectedFormats.length === 1 ? "" : "s"}`}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={customInstruction}
          onChange={(e) => setCustomInstruction(e.target.value)}
          placeholder="Optional creative direction (e.g., focus on B2B onboarding metrics, keep under 150 words)..."
          className="min-w-[240px] flex-1 rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-xs"
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {DELIVERABLE_FORMAT_METADATA.map((item) => {
          const exists = deliverables.find((d) => d.format === item.format);
          const isCurrent = activeFormat === item.format && Boolean(exists);
          const busy = generatingFormat === item.format;
          return (
            <button
              key={item.format}
              type="button"
              disabled={Boolean(generatingFormat)}
              onClick={() => {
                if (exists) {
                  syncSelection(deliverables, item.format);
                } else {
                  void generateFormats([item.format]);
                }
              }}
              className={isCurrent
                ? "rounded-full bg-[#175c49] px-3.5 py-1.5 text-xs font-semibold text-white"
                : exists
                  ? "rounded-full border border-neutral-900 bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-900"
                  : "rounded-full border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-900 disabled:opacity-50"}
            >
              {busy ? `Generating ${item.label}…` : exists ? `${item.label} (${exists.status})` : `+ ${item.label}`}
            </button>
          );
        })}
      </div>

      {error && <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">{error}</div>}
      {notice && <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">{notice}</div>}

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading deliverables…</p>
      ) : !activeDeliverable || !draftPayload ? (
        <div className="mt-6 rounded-xl border border-dashed border-neutral-300 bg-[#faf9f6] p-6 text-center text-sm text-neutral-600">
          Select formats above or click <strong>Generate Selected Formats</strong> to turn this project into coordinated posts, posters, infographics, carousels, guides, polls, or video scripts.
        </div>
      ) : (
        <div className="mt-6 grid gap-6 border-t border-neutral-200 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-neutral-950">{activeDeliverable.title}</span>
              <span className={activeDeliverable.status === "approved" ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900" : "rounded-full bg-neutral-200 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700"}>
                {activeDeliverable.status}
              </span>
              <span className="text-xs text-neutral-500">
                Rev #{activeDeliverable.revisions[0]?.revision_number ?? 1}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(generatingFormat)}
                onClick={() => void generateFormats([activeDeliverable.format])}
                className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:border-neutral-900"
              >
                {generatingFormat === activeDeliverable.format ? "Regenerating…" : "Regenerate"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveRevision("draft")}
                className="rounded-full border border-neutral-900 px-3.5 py-1.5 text-xs font-medium text-neutral-900 hover:bg-neutral-100 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save Revision"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveRevision("approved")}
                className="rounded-full bg-[#175c49] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#124737] disabled:opacity-50"
              >
                Approve Output
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = deliverableToMarkdown(projectTitle, draftPayload);
                  void navigator.clipboard.writeText(text);
                  setNotice("Copied formatted output to clipboard.");
                }}
                className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-900"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={downloadMarkdown}
                className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-900"
              >
                Export .md
              </button>
            </div>
          </div>

          {draftPayload.format === "text" && (
            <div className="grid gap-3">
              <label className="grid gap-1 text-xs font-medium text-neutral-700">
                Hook
                <input
                  value={draftPayload.hook}
                  onChange={(e) => setDraftPayload({ ...draftPayload, hook: e.target.value })}
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-neutral-700">
                LinkedIn Post Body ({draftPayload.body.length + draftPayload.hook.length + draftPayload.cta.length} chars)
                <textarea
                  rows={8}
                  value={draftPayload.body}
                  onChange={(e) => setDraftPayload({ ...draftPayload, body: e.target.value })}
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-neutral-700">
                Discussion CTA
                <input
                  value={draftPayload.cta}
                  onChange={(e) => setDraftPayload({ ...draftPayload, cta: e.target.value })}
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => openHandoff("postcard")}
                  className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  Open in PostCard V2 / Publish →
                </button>
              </div>
            </div>
          )}

          {(draftPayload.format === "poster" || draftPayload.format === "infographic") && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Visual Style
                    <select
                      value={draftPayload.visualStyle}
                      onChange={(e) => setDraftPayload({ ...draftPayload, visualStyle: e.target.value as VisualCardStyle })}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-2.5 py-2 text-xs"
                    >
                      {visualStyleOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Aspect Ratio
                    <select
                      value={draftPayload.cardFormat}
                      onChange={(e) => setDraftPayload({ ...draftPayload, cardFormat: e.target.value as "portrait" | "square" | "landscape" })}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-2.5 py-2 text-xs"
                    >
                      <option value="portrait">Portrait (4:5)</option>
                      <option value="square">Square (1:1)</option>
                      <option value="landscape">Landscape (1.91:1)</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Theme
                    <select
                      value={draftPayload.background}
                      onChange={(e) => setDraftPayload({ ...draftPayload, background: e.target.value as typeof draftPayload.background })}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-2.5 py-2 text-xs"
                    >
                      {["minimal", "gradient", "dark", "photo", "abstract", "ink", "nature"].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="grid gap-1 text-xs font-medium text-neutral-700">
                  Headline
                  <input
                    value={draftPayload.headline}
                    onChange={(e) => setDraftPayload({ ...draftPayload, headline: e.target.value })}
                    className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                  />
                </label>

                <label className="grid gap-1 text-xs font-medium text-neutral-700">
                  Points / Comparison / Steps (one per line)
                  <textarea
                    rows={5}
                    value={draftPayload.points.join("\n")}
                    onChange={(e) =>
                      setDraftPayload({
                        ...draftPayload,
                        points: e.target.value.split("\n"),
                      })
                    }
                    className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                  />
                </label>

                <label className="grid gap-1 text-xs font-medium text-neutral-700">
                  Takeaway
                  <input
                    value={draftPayload.takeaway}
                    onChange={(e) => setDraftPayload({ ...draftPayload, takeaway: e.target.value })}
                    className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                  />
                </label>

                <label className="grid gap-1 text-xs font-medium text-neutral-700">
                  Attribution Label
                  <input
                    value={draftPayload.sourceLabel}
                    onChange={(e) => setDraftPayload({ ...draftPayload, sourceLabel: e.target.value })}
                    className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => openHandoff("postcard")}
                  className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  Open in PostCard V2 (PNG Export / Publish) →
                </button>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-[#faf9f6] p-4">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                  Live PostCard Visual Preview
                </div>
                {cardPreviewSvg && (
                  <div
                    role="img"
                    aria-label={draftPayload.headline}
                    className="mx-auto max-w-[380px] overflow-hidden rounded-xl border border-neutral-300 [&_svg]:h-auto [&_svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: cardPreviewSvg }}
                  />
                )}
              </div>
            </div>
          )}

          {(draftPayload.format === "carousel" || draftPayload.format === "presentation") && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Document Title
                    <input
                      value={draftPayload.documentTitle}
                      onChange={(e) => setDraftPayload({ ...draftPayload, documentTitle: e.target.value })}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Slide Template
                    <select
                      value={draftPayload.template}
                      onChange={(e) => setDraftPayload({ ...draftPayload, template: e.target.value as "editorial" | "infographic" | "illustrated" })}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3 py-2 text-xs"
                    >
                      <option value="editorial">Editorial</option>
                      <option value="infographic">Infographic</option>
                      <option value="illustrated">Illustrated</option>
                    </select>
                  </label>
                </div>

                <div className="grid max-h-[380px] gap-3 overflow-y-auto pr-1">
                  {draftPayload.slides.map((slide, idx) => (
                    <div
                      key={slide.id}
                      onClick={() => setSlideIndex(idx)}
                      className={slideIndex === idx ? "rounded-xl border-2 border-neutral-900 bg-[#faf9f6] p-3" : "rounded-xl border border-neutral-200 bg-white p-3"}
                    >
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        Slide {idx + 1} · {slide.role}
                      </div>
                      <input
                        value={slide.title}
                        onChange={(e) => {
                          const slides = draftPayload.slides.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s));
                          setDraftPayload({ ...draftPayload, slides });
                        }}
                        className="mb-1.5 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      />
                      <textarea
                        rows={2}
                        value={slide.body}
                        onChange={(e) => {
                          const slides = draftPayload.slides.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s));
                          setDraftPayload({ ...draftPayload, slides });
                        }}
                        className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void exportCarouselPdf()}
                    className="rounded-full bg-[#175c49] px-4 py-2 text-xs font-semibold text-white hover:bg-[#124737] disabled:opacity-50"
                  >
                    {exportingPdf ? "Rendering PDF…" : "Export LinkedIn PDF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openHandoff("carousel")}
                    className="rounded-full border border-neutral-900 px-4 py-2 text-xs font-medium text-neutral-900 hover:bg-neutral-100"
                  >
                    Open in Carousel Studio →
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-[#faf9f6] p-4">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                  <span>Slide {slideIndex + 1} / {draftPayload.slides.length}</span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setSlideIndex((i) => Math.max(0, i - 1))} className="underline">Prev</button>
                    <button type="button" onClick={() => setSlideIndex((i) => Math.min(draftPayload.slides.length - 1, i + 1))} className="underline">Next</button>
                  </div>
                </div>
                {slidePreviewSvg && (
                  <div
                    role="img"
                    aria-label={draftPayload.slides[slideIndex]?.title || "Carousel slide"}
                    className="mx-auto max-w-[360px] overflow-hidden rounded-xl border border-neutral-300 [&_svg]:h-auto [&_svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: slidePreviewSvg }}
                  />
                )}
              </div>
            </div>
          )}

          {draftPayload.format === "poll" && (
            <div className="grid gap-3">
              <label className="grid gap-1 text-xs font-medium text-neutral-700">
                Poll Question ({draftPayload.question.length}/140)
                <input
                  value={draftPayload.question}
                  onChange={(e) => setDraftPayload({ ...draftPayload, question: e.target.value })}
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {draftPayload.options.map((opt, idx) => (
                  <label key={idx} className="grid gap-1 text-xs font-medium text-neutral-700">
                    Option {idx + 1} ({opt.length}/30)
                    <input
                      maxLength={30}
                      value={opt}
                      onChange={(e) => {
                        const options = draftPayload.options.map((item, i) => (i === idx ? e.target.value : item));
                        setDraftPayload({ ...draftPayload, options });
                      }}
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3 py-2 text-sm"
                    />
                  </label>
                ))}
              </div>
              <label className="grid gap-1 text-xs font-medium text-neutral-700">
                Companion Framing Post
                <textarea
                  rows={4}
                  value={draftPayload.companionPost}
                  onChange={(e) => setDraftPayload({ ...draftPayload, companionPost: e.target.value })}
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
                />
              </label>
            </div>
          )}

          {draftPayload.format === "article" && (
            <div className="grid gap-3">
              <input
                value={draftPayload.headline}
                onChange={(e) => setDraftPayload({ ...draftPayload, headline: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-base font-semibold"
              />
              <input
                value={draftPayload.subtitle}
                onChange={(e) => setDraftPayload({ ...draftPayload, subtitle: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              <textarea
                rows={4}
                value={draftPayload.intro}
                onChange={(e) => setDraftPayload({ ...draftPayload, intro: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              {draftPayload.sections.map((sec, idx) => (
                <div key={idx} className="grid gap-2 rounded-xl border border-neutral-200 bg-[#faf9f6] p-3">
                  <input
                    value={sec.heading}
                    onChange={(e) => {
                      const sections = draftPayload.sections.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, sections });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={sec.body}
                    onChange={(e) => {
                      const sections = draftPayload.sections.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, sections });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          )}

          {draftPayload.format === "newsletter" && (
            <div className="grid gap-3">
              <input
                value={draftPayload.subjectLine}
                onChange={(e) => setDraftPayload({ ...draftPayload, subjectLine: e.target.value })}
                placeholder="Email Subject Line"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm font-semibold"
              />
              <textarea
                rows={3}
                value={draftPayload.intro}
                onChange={(e) => setDraftPayload({ ...draftPayload, intro: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              {draftPayload.sections.map((sec, idx) => (
                <div key={idx} className="grid gap-2 rounded-xl border border-neutral-200 bg-[#faf9f6] p-3">
                  <input
                    value={sec.heading}
                    onChange={(e) => {
                      const sections = draftPayload.sections.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, sections });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={sec.body}
                    onChange={(e) => {
                      const sections = draftPayload.sections.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, sections });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
              <input
                value={draftPayload.closingQuestion}
                onChange={(e) => setDraftPayload({ ...draftPayload, closingQuestion: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
            </div>
          )}

          {draftPayload.format === "guide" && (
            <div className="grid gap-3">
              <input
                value={draftPayload.title}
                onChange={(e) => setDraftPayload({ ...draftPayload, title: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm font-semibold"
              />
              <textarea
                rows={2}
                value={draftPayload.overview}
                onChange={(e) => setDraftPayload({ ...draftPayload, overview: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              {draftPayload.steps.map((step, idx) => (
                <div key={idx} className="grid gap-2 rounded-xl border border-neutral-200 bg-[#faf9f6] p-3">
                  <input
                    value={step.title}
                    onChange={(e) => {
                      const steps = draftPayload.steps.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, steps });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold"
                  />
                  <textarea
                    rows={2}
                    value={step.action}
                    onChange={(e) => {
                      const steps = draftPayload.steps.map((s, i) => (i === idx ? { ...s, action: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, steps });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {draftPayload.format === "discussion" && (
            <div className="grid gap-3">
              <input
                value={draftPayload.prompt}
                onChange={(e) => setDraftPayload({ ...draftPayload, prompt: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm font-semibold"
              />
              <textarea
                rows={4}
                value={draftPayload.context}
                onChange={(e) => setDraftPayload({ ...draftPayload, context: e.target.value })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={draftPayload.followUpQuestions.join("\n")}
                onChange={(e) => setDraftPayload({ ...draftPayload, followUpQuestions: e.target.value.split("\n") })}
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-xs"
              />
            </div>
          )}

          {draftPayload.format === "video" && (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={draftPayload.title}
                  onChange={(e) => setDraftPayload({ ...draftPayload, title: e.target.value })}
                  className="min-w-[220px] flex-1 rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm font-semibold"
                />
                <Link href={`/video?studioProjectId=${encodeURIComponent(projectId)}`} className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
                  Open Story Video Studio →
                </Link>
              </div>
              <input
                value={draftPayload.hook}
                onChange={(e) => setDraftPayload({ ...draftPayload, hook: e.target.value })}
                placeholder="Opening spoken hook"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm"
              />
              {draftPayload.scenes.map((scene, idx) => (
                <div key={idx} className="grid gap-2 rounded-xl border border-neutral-200 bg-[#faf9f6] p-3">
                  <div className="text-[11px] font-semibold text-neutral-500">Scene {idx + 1} · {scene.durationSec}s</div>
                  <textarea
                    rows={2}
                    value={scene.narration}
                    onChange={(e) => {
                      const scenes = draftPayload.scenes.map((s, i) => (i === idx ? { ...s, narration: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, scenes });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    value={scene.visualCue}
                    onChange={(e) => {
                      const scenes = draftPayload.scenes.map((s, i) => (i === idx ? { ...s, visualCue: e.target.value } : s));
                      setDraftPayload({ ...draftPayload, scenes });
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-600"
                  />
                </div>
              ))}
            </div>
          )}

          {activeDeliverable.revisions.length > 0 && (
            <div className="border-t border-neutral-200 pt-4">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Immutable Revision History ({activeDeliverable.revisions.length})
              </div>
              <ul className="mt-2 grid gap-1.5">
                {activeDeliverable.revisions.map((rev) => {
                  const isCurrent = rev.id === activeDeliverable.current_revision_id;
                  return (
                    <li key={rev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#faf9f6] px-3 py-2 text-xs">
                      <span>
                        <strong>Rev #{rev.revision_number}</strong> · {rev.created_by_action}
                        {rev.ai_model ? ` · ${rev.ai_model}` : ""} · {new Date(rev.created_at).toLocaleString()}
                      </span>
                      {isCurrent ? (
                        <span className="font-semibold text-emerald-700">Current</span>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void saveRevision(undefined, rev.id)}
                          className="font-medium text-neutral-800 underline"
                        >
                          Restore
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
