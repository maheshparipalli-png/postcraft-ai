import type { ResearchItem } from "@/lib/research/news";
import { discoverFromRss } from "@/lib/research/rss-discovery";
import { discoverYouTubeVideos } from "@/lib/research/youtube-discovery";
import type { ContentInterest } from "@/lib/content-interests";
import { sourceEditorialExclusion } from "@/lib/ai/linkedin-suitability-output.mjs";
import { discoveryRank } from "@/lib/research/discovery-recency.mjs";

export type InterestResearchItem = ResearchItem & { interest: ContentInterest };
export type InterestDiscoveryResult = {
  candidates: InterestResearchItem[];
  failedInterests: Array<{ interest: ContentInterest; error: string }>;
  failedSources: Array<{ source: string; error: string }>;
  sourceHealth: Array<{ source: string; storiesFound: number; status: "OK" | "NO_RECENT" | "UNAVAILABLE"; error: string | null }>;
};

export function selectInterestAwareCandidates(candidates: InterestResearchItem[], limit = 12): InterestResearchItem[] {
  const sorted = [...candidates].sort((a, b) => discoveryRank(b) - discoveryRank(a));
  const selected: InterestResearchItem[] = [];
  const covered = new Set<string>();
  for (const candidate of sorted) {
    if (selected.length >= limit) break;
    if (covered.has(candidate.interest)) continue;
    selected.push(candidate);
    covered.add(candidate.interest);
  }
  // Prefer publisher diversity before filling remaining slots by recency-weighted rank.
  for (const cap of [2, Infinity]) {
    for (const candidate of sorted) {
      if (selected.length >= limit) break;
      if (selected.some((item) => item.url === candidate.url)) continue;
      const publisher = candidate.source.trim().toLowerCase();
      if (selected.filter(item => item.source.trim().toLowerCase() === publisher).length >= cap) continue;
      selected.push(candidate);
    }
  }
  return selected.sort((a, b) => discoveryRank(b) - discoveryRank(a));
}

export async function discoverAcrossInterests(interests: ContentInterest[]): Promise<InterestDiscoveryResult> {
  const [rss, videos] = await Promise.all([discoverFromRss(interests), discoverYouTubeVideos(interests, 12)]);
  const candidates: InterestResearchItem[] = [...rss.candidates, ...videos].filter((item) =>
    !sourceEditorialExclusion({ title: item.title, summary: item.snippet }),
  );
  return {
    candidates,
    failedInterests: rss.failedInterests,
    failedSources: [...rss.failedSources],
    sourceHealth: [...rss.sourceHealth, { source: "YouTube Search", storiesFound: videos.length, status: videos.length ? "OK" as const : "NO_RECENT" as const, error: videos.length ? null : "No recent YouTube videos were returned for the selected interests." }],
  };
}
