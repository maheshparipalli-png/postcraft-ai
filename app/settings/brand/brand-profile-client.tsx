"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type BrandFormState = {
  displayName: string;
  headline: string;
  handle: string;
  audience: string;
  industry: string;
  voice: string;
  perspectiveStyle: string;
  formattingPreference: string;
  forbiddenPhrasesText: string;
  voiceSamplesText: string;
};

const emptyState: BrandFormState = {
  displayName: "",
  headline: "",
  handle: "",
  audience: "",
  industry: "",
  voice: "",
  perspectiveStyle: "",
  formattingPreference: "",
  forbiddenPhrasesText: "",
  voiceSamplesText: "",
};

export default function BrandProfileClient() {
  const [form, setForm] = useState<BrandFormState>(emptyState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/studio/brand-profile", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Could not load Brand & Voice profile.");
        if (!active) return;
        setMigrationPending(Boolean(data.migrationPending));
        if (data.profile) {
          const tone = (data.profile.tone_rules || {}) as Record<string, string>;
          setForm({
            displayName: data.profile.display_name || "",
            headline: data.profile.headline || "",
            handle: data.profile.handle || "",
            audience: data.profile.audience || "",
            industry: data.profile.industry || "",
            voice: tone.voice || "",
            perspectiveStyle: tone.perspectiveStyle || "",
            formattingPreference: tone.formattingPreference || "",
            forbiddenPhrasesText: Array.isArray(data.profile.forbidden_phrases) ? data.profile.forbidden_phrases.join(", ") : "",
            voiceSamplesText: Array.isArray(data.profile.voice_samples) ? data.profile.voice_samples.join("\n---\n") : "",
          });
        } else if (data.seeded) {
          setForm((prev) => ({
            ...prev,
            displayName: data.seeded.displayName || "",
            handle: data.seeded.handle || "",
          }));
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setStatusMessage("");
    try {
      const forbiddenPhrases = form.forbiddenPhrasesText
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const voiceSamples = form.voiceSamplesText
        .split(/\n---\n/)
        .map((item) => item.trim())
        .filter(Boolean);

      const response = await fetch("/api/studio/brand-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName,
          headline: form.headline,
          handle: form.handle,
          audience: form.audience,
          industry: form.industry,
          toneRules: {
            voice: form.voice,
            perspectiveStyle: form.perspectiveStyle,
            formattingPreference: form.formattingPreference,
          },
          forbiddenPhrases,
          voiceSamples,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "Could not save profile.");
      setStatusMessage("Brand & Voice profile saved and synced with PostCard.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Studio Settings</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">Brand &amp; Voice Profile</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Define your LinkedIn identity, target readers, and writing style rules used across Studio outputs.
          </p>
        </div>
        <Link href="/home" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
          ← Back to Studio Home
        </Link>
      </div>

      {migrationPending && (
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          Apply migration <code>20261218103000_studio_foundation.sql</code> before saving unified Brand &amp; Voice profiles. Existing PostCard signature fields are pre-filled below.
        </div>
      )}

      <form onSubmit={saveProfile} className="mt-8 grid gap-5 rounded-2xl border border-neutral-300 bg-white p-6">
        {loading ? (
          <p className="text-sm text-neutral-500">Loading profile…</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Display Name *
                <input
                  required
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  placeholder="Your name or brand"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                LinkedIn Handle / Footer Tag
                <input
                  value={form.handle}
                  onChange={(e) => setForm({ ...form, handle: e.target.value })}
                  placeholder="@yourhandle"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Headline / Role
                <input
                  value={form.headline}
                  onChange={(e) => setForm({ ...form, headline: e.target.value })}
                  placeholder="Founder, Product Leader, AI Architect..."
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Industry / Focus Area
                <input
                  value={form.industry}
                  onChange={(e) => setForm({ ...form, industry: e.target.value })}
                  placeholder="B2B SaaS, Healthcare AI, Fintech..."
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
            </div>

            <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
              Target Audience
              <input
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
                placeholder="Founders, CTOs, product teams building practical AI systems"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Tone &amp; Voice
                <input
                  value={form.voice}
                  onChange={(e) => setForm({ ...form, voice: e.target.value })}
                  placeholder="Analytical, clear, practical"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Perspective Style
                <input
                  value={form.perspectiveStyle}
                  onChange={(e) => setForm({ ...form, perspectiveStyle: e.target.value })}
                  placeholder="Evidence-first, trade-off aware"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
                Formatting Preference
                <input
                  value={form.formattingPreference}
                  onChange={(e) => setForm({ ...form, formattingPreference: e.target.value })}
                  placeholder="Short scannable paragraphs, crisp hook"
                  className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
                />
              </label>
            </div>

            <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
              Forbidden Clichés / Phrases (comma-separated)
              <input
                value={form.forbiddenPhrasesText}
                onChange={(e) => setForm({ ...form, forbiddenPhrasesText: e.target.value })}
                placeholder="game-changer, delve, unlock the power of, synergy"
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <label className="grid gap-1.5 text-xs font-medium text-neutral-700">
              Writing Voice Samples (separate up to 5 samples with a line containing <code>---</code>)
              <textarea
                rows={5}
                value={form.voiceSamplesText}
                onChange={(e) => setForm({ ...form, voiceSamplesText: e.target.value })}
                placeholder="Paste 1-3 strong posts you actually wrote so Studio matches your natural phrasing."
                className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2.5 text-sm text-neutral-900"
              />
            </label>

            {error && <p className="text-xs font-medium text-red-700">{error}</p>}
            {statusMessage && <p className="text-xs font-medium text-emerald-700">{statusMessage}</p>}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || migrationPending}
                className="rounded-full bg-neutral-900 px-6 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save Brand & Voice Profile"}
              </button>
            </div>
          </>
        )}
      </form>
    </main>
  );
}
