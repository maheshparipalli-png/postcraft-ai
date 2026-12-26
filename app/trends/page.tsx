"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio, sendToPostCard } from "@/lib/postcard/handoff";
import { visualExplainerHandoff } from "@/lib/visual-explainer/handoff";
import FormatRecommendation from "@/app/ui/format-recommendation";

const categories = [
  "Autos and vehicles",
  "Business and finance",
  "Climate",
  "Entertainment",
  "Food and drink",
  "Games",
  "Health",
  "Hobbies and leisure",
  "Jobs and education",
  "Law and government",
  "Other",
  "Politics",
] as const;

type Category = (typeof categories)[number];
type Trend = {
  title: string;
  traffic: string;
  startedAt: string | null;
  picture: string | null;
  pictureSource: string | null;
  category: Category;
  news: Array<{ title: string; url: string; source: string; picture: string }>;
};
type FeedResponse = { trends: Trend[]; counts: Record<Category, number>; total: number; regionalExcluded?: number; fetchedAt: string; sourceUrl: string; categoryMode: "inferred" };
type ProviderItem = { title: string; source: string; url: string; publishedAt: string; snippet: string; category: string; provider: "YouTube" | "Mastodon" };
type ProviderResponse = { items: ProviderItem[]; fetchedAt: string; providers: Record<string, { available: boolean; count: number; note: string }> };

function relativeTime(value: string | null) {
  if (!value) return "Time not provided";
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export default function TrendsPage() {
  const router = useRouter();
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [providerFeed, setProviderFeed] = useState<ProviderResponse | null>(null);
  const [providerError, setProviderError] = useState("");
  const [providerLoading, setProviderLoading] = useState(true);
  const [category, setCategory] = useState<Category | "All categories">("All categories");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [providerFilter, setProviderFilter] = useState<"All providers" | "YouTube" | "Mastodon">("All providers");
  const [showAllProviderItems, setShowAllProviderItems] = useState(false);

  const load = useCallback(async (refresh = false) => {
    setError("");
    setProviderLoading(true);
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await fetch(`/api/trends${refresh ? `?refresh=${Date.now()}` : ""}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load trends.");
      setFeed(data as FeedResponse);
      setLoading(false);
      try {
        const providersResponse = await fetch(`/api/trends/providers${refresh ? `?refresh=${Date.now()}` : ""}`, { cache: "no-store" });
        const providersData = await providersResponse.json().catch(() => ({}));
        if (providersResponse.ok) {
          setProviderFeed(providersData as ProviderResponse);
          setProviderError("");
        } else {
          setProviderFeed(null);
          setProviderError(providersData.error || `Provider request failed (${providersResponse.status}).`);
        }
      } catch (cause) {
        setProviderFeed(null);
        setProviderError(cause instanceof Error ? cause.message : "Could not load public provider results.");
      } finally {
        setProviderLoading(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load trends.");
      setProviderLoading(false);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => (feed?.trends ?? []).filter((trend) =>
    (category === "All categories" || trend.category === category) &&
    (!search.trim() || `${trend.title} ${trend.news.map((item) => item.title).join(" ")}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
  ), [feed, category, search]);

  const providerItems = useMemo(() => (providerFeed?.items ?? []).filter((item) =>
    (providerFilter === "All providers" || item.provider === providerFilter) &&
    (category === "All categories" || (category === "Business and finance" && ["Business", "Entrepreneurship"].includes(item.category)) ||
      (category === "Jobs and education" && item.category === "Leadership") || (category === "Other" && item.provider === "Mastodon") ||
      (category === "Hobbies and leisure" && item.category === "Science") || (category === "Climate" && item.category === "Science") ||
      (category === "Entertainment" && item.provider === "YouTube") || (category === "Politics" && item.category === "India") ||
      item.category.toLowerCase() === category.toLowerCase()) &&
    (!search.trim() || `${item.title} ${item.snippet} ${item.category}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
  ), [providerFeed, providerFilter, category, search]);
  const shownProviderItems = showAllProviderItems ? providerItems : providerItems.slice(0, 12);

  function startPostCard(title: string, source: string, url: string, summary: string) {
    router.push(sendToPostCard({
      origin: "trends", headline: title, sourceTitle: title, source, sourceUrl: url,
      sourceSummary: summary, sources: [{ title, publisher: source, url, summary }],
    }));
  }

  function startCarousel(title: string, source: string, url: string, summary: string) {
    router.push(sendToCarouselStudio({
      origin: "trends", headline: title, sourceTitle: title, source, sourceUrl: url,
      sourceSummary: summary, body: summary, autoBuildCarousel: true,
      carouselFormat: "news-insight", carouselTemplate: "editorial",
      sources: [{ title, publisher: source, url, summary }],
    }));
  }

  function startVisualExplainer(title: string, source: string, url: string, summary: string) {
    const topic = visualExplainerHandoff(title, summary);
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=${encodeURIComponent(source)}&sourceUrl=${encodeURIComponent(url)}&auto=1`);
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-5 pb-20 pt-10 sm:px-8">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">PostCraft · live search interest</p>
          <h1 className="mt-3 font-serif text-5xl tracking-tight text-neutral-950">Trends</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-neutral-600">What people in India are searching for right now, with related reporting to explore.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing || loading} className="rounded-full bg-neutral-900 px-6 py-3 text-sm font-semibold text-white disabled:opacity-50">
          {refreshing ? "Refreshing…" : "Refresh trends"}
        </button>
      </div>

      <section aria-label="Trend filters" className="mt-8 rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6">
        <label className="block max-w-lg text-sm font-medium text-neutral-700">
          Search trends and related headlines
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search India trends" className="mt-2 w-full rounded-xl border border-neutral-300 px-4 py-3 text-sm outline-none focus:border-emerald-700" />
        </label>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => setCategory("All categories")} className={category === "All categories" ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 px-3.5 py-2 text-xs text-neutral-700"}>
            All categories <span className="ml-1 opacity-70">{feed?.total ?? 0}</span>
          </button>
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} className={category === item ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 px-3.5 py-2 text-xs text-neutral-700"}>
              {item} <span className="ml-1 opacity-60">{feed?.counts[item] ?? 0}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-neutral-500">Google’s RSS feed currently returns a short list and does not include categories. The category labels and counts here are inferred from trend terms and linked headlines, so they may differ from Google’s full Trends page. Regional-language and clearly locality-bound topics are filtered out{feed?.regionalExcluded ? ` (${feed.regionalExcluded} excluded in this refresh)` : ""}.</p>
      </section>

      {error && <div role="alert" className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">{error}<button type="button" onClick={() => void load()} className="ml-3 font-semibold underline">Retry</button></div>}
      {loading && <p className="mt-8 text-sm text-neutral-500">Loading India trends…</p>}
      {!loading && !error && visible.length === 0 && <section className="mt-8 rounded-3xl border border-dashed border-neutral-300 px-6 py-16 text-center"><h2 className="font-serif text-3xl text-neutral-900">No trends in this category</h2><p className="mt-3 text-sm text-neutral-600">Try another category or clear your search.</p></section>}

      <section aria-label="Google Trends results" className="mt-7 grid gap-5 md:grid-cols-2">
        {visible.map((trend) => (
          <article key={trend.title} className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm">
            {trend.news.find(item => item.picture)?.picture && <div className="h-44 bg-neutral-100"><img src={trend.news.find(item => item.picture)!.picture} alt={`Image accompanying ${trend.news.find(item => item.picture)!.title}`} className="h-full w-full object-cover" loading="lazy" /></div>}
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500"><span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">{trend.category}</span><span>{relativeTime(trend.startedAt)}</span><span>·</span><span>{trend.traffic} approximate searches</span></div>
              <h2 className="mt-4 font-serif text-2xl leading-tight text-neutral-950">{trend.title}</h2>
              <a href={`https://trends.google.com/trends/explore?q=${encodeURIComponent(trend.title)}&geo=IN`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-semibold text-neutral-700 underline underline-offset-4">Explore this trend on Google ↗</a>
              {trend.news.length > 0 && <div className="mt-5 border-t border-neutral-100 pt-4"><p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Related coverage</p><ul className="mt-2 space-y-3">{trend.news.map((item) => <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer" className="text-sm font-medium leading-5 text-neutral-900 underline decoration-neutral-300 underline-offset-4 hover:decoration-neutral-900">{item.title}</a><p className="mt-1 text-xs text-neutral-500">{item.source}</p></li>)}</ul></div>}
              <FormatRecommendation title={trend.title} source={trend.news[0]?.source || "Google Trends"} summary={trend.news.map((item) => `${item.title} (${item.source})`).join("\n") || trend.title} />
              <div className="mt-5 flex flex-wrap gap-2 border-t border-neutral-100 pt-4"><button type="button" onClick={() => startPostCard(trend.title, trend.news[0]?.source || "Google Trends", trend.news[0]?.url || `https://trends.google.com/trends/explore?q=${encodeURIComponent(trend.title)}&geo=IN`, trend.news.map((item) => `${item.title} (${item.source})`).join("\n") || trend.title)} className="rounded-full border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-900">Send to PostCard</button><button type="button" onClick={() => startCarousel(trend.title, trend.news[0]?.source || "Google Trends", trend.news[0]?.url || `https://trends.google.com/trends/explore?q=${encodeURIComponent(trend.title)}&geo=IN`, trend.news.map((item) => `${item.title} (${item.source})`).join("\n") || trend.title)} className="rounded-full border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-900">Create carousel</button><button type="button" onClick={() => startVisualExplainer(trend.title, trend.news[0]?.source || "Google Trends", trend.news[0]?.url || "", trend.news.map((item) => `${item.title} (${item.source})`).join("\n") || trend.title)} className="rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-700">Visual Explainer</button></div>
            </div>
          </article>
        ))}
      </section>

      <section aria-label="Professional social discovery" className="mt-14">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">Free public sources</p><h2 className="mt-2 font-serif text-3xl text-neutral-950">Professional conversations</h2><p className="mt-2 text-sm text-neutral-600">Leadership, startups, research, technology, and business ideas found in public feeds.</p></div>
          <div className="flex flex-wrap gap-2">{(["All providers", "YouTube", "Mastodon"] as const).map((provider) => <button key={provider} type="button" onClick={() => setProviderFilter(provider)} className={providerFilter === provider ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 px-3.5 py-2 text-xs text-neutral-700"}>{provider}{provider !== "All providers" && <span className="ml-1 opacity-70">{providerFeed?.providers[provider.toLowerCase()]?.count ?? 0}</span>}</button>)}</div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{Object.entries(providerFeed?.providers ?? {}).map(([name, status]) => <span key={name} title={status.note} className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-600">{name === "youtube" ? "YouTube public search" : "Mastodon public hashtags"}: {status.count} items</span>)}</div>
        {providerError && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Could not load YouTube and Mastodon results: {providerError}</p>}
        {providerLoading && <p role="status" className="mt-5 text-sm text-neutral-500">Loading public conversations…</p>}
        {!providerLoading && !providerError && providerItems.length === 0 && <p className="mt-5 rounded-2xl border border-dashed border-neutral-300 p-7 text-sm text-neutral-600">No matching professional items are available right now. Public sources can return no fresh posts during a refresh.</p>}
        {!loading && providerFeed && providerItems.length === 0 && <div className="mt-3 space-y-1 text-xs text-neutral-500">{Object.entries(providerFeed.providers).filter(([, status]) => !status.count).map(([name, status]) => <p key={name}>{name === "youtube" ? "YouTube" : "Mastodon"}: {status.note}</p>)}</div>}
        <div className="mt-5 grid gap-4 md:grid-cols-2">{shownProviderItems.map((item) => <article key={item.url} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap gap-2 text-xs text-neutral-500"><span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-800">{item.provider}</span><span className="rounded-full bg-neutral-100 px-2.5 py-1">{item.category}</span><span>{relativeTime(item.publishedAt || null)}</span></div><h3 className="mt-3 font-serif text-xl leading-snug text-neutral-950">{item.title}</h3><p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600">{item.snippet}</p><p className="mt-3 text-xs text-neutral-500">{item.source}</p><FormatRecommendation title={item.title} source={item.source} summary={item.snippet} compact /><div className="mt-3 flex flex-wrap gap-2"><a href={item.url} target="_blank" rel="noreferrer" className="rounded-full border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-800 underline underline-offset-4">Open original ↗</a><button type="button" onClick={() => startPostCard(item.title, item.source, item.url, item.snippet)} className="rounded-full border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-800">Send to PostCard</button><button type="button" onClick={() => startCarousel(item.title, item.source, item.url, item.snippet)} className="rounded-full border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-800">Create carousel</button><button type="button" onClick={() => startVisualExplainer(item.title, item.source, item.url, item.snippet)} className="rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white">Visual Explainer</button></div></article>)}</div>
        {providerItems.length > 12 && <div className="mt-5 text-center"><button type="button" onClick={() => setShowAllProviderItems(value => !value)} className="rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:border-neutral-900">{showAllProviderItems ? "Show fewer" : `Show all ${providerItems.length} items`}</button></div>}
        <p className="mt-4 text-xs leading-5 text-neutral-500">YouTube results come from public search pages and can be incomplete or change format. Mastodon results are public RSS posts tagged on mastodon.social; they do not represent every Mastodon server. Check the original source and verify claims before drafting a LinkedIn post.</p>
      </section>

      {feed && <footer className="mt-8 text-xs text-neutral-500">Source: <a href={feed.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">Google Trends RSS · India</a> · Refreshed {new Date(feed.fetchedAt).toLocaleString()}</footer>}
    </main>
  );
}
