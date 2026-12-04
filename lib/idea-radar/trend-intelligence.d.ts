export const TREND_LIFECYCLES: readonly ["EMERGING","RISING","TRENDING","PEAK","COOLING","STALE"];
export const TREND_WINDOWS: Readonly<{ recent7: 7; recent30: 30; baseline90: 90 }>;

export interface TrendScoreInput {
  momentum?: number;
  novelty?: number;
  categoryRelevance?: number;
  discussionPotential?: number;
  saturation?: number;
  corroboration?: number;
}

export interface TrendStory {
  id?: string;
  title?: string;
  published_at?: string;
  created_at?: string;
  source_name?: string;
  source_key?: string;
  story_cluster_key?: string;
  event_key?: string;
  event_confidence?: number;
  topic_intelligence?: {
    primaryTopic?: string | null;
    topics?: Array<{ id?: string; name?: string; confidence?: number }>;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
}

export interface TrendIntelligence {
  topicId: string;
  topicName: string;
  category: string | null;
  storyCount: number;
  articleCount: number;
  duplicateStoryCount: number;
  eventCount: number;
  recentStoryCount: number;
  priorStoryCount: number;
  recent7StoryCount: number;
  recent30StoryCount: number;
  baseline90StoryCount: number;
  prior7StoryCount: number;
  prior30StoryCount: number;
  recent7EventCount: number;
  recent30EventCount: number;
  baseline90EventCount: number;
  prior7EventCount: number;
  prior30EventCount: number;
  sourceCount: number;
  independentSourceCount: number;
  sourceDiversity: number;
  crossSourceCoverage: number;
  corroborationScore: number;
  corroboratedEventCount: number;
  velocity7d: number;
  velocity30d: number;
  acceleration7d: number;
  acceleration30d: number;
  freshness: number;
  momentum: number;
  novelty: number;
  saturation: number;
  discussionPotential: number;
  editorialOpportunity: number;
  lifecycle: typeof TREND_LIFECYCLES[number];
  momentumDirection: "accelerating" | "building" | "steady" | "cooling" | "quiet";
  evidenceStrength: "strong" | "moderate" | "early";
  explanation: string;
  explanationHeadline: string;
  evidenceSummary: string;
  opportunityRationale: string;
  latestStoryAt: string | null;
  storyIds: string[];
  clusterIds: string[];
  eventIds: string[];
}

export function scoreEditorialOpportunity(input?: TrendScoreInput): number;
export function calculateTrend(topicId: string, stories: TrendStory[], options?: { now?: string }): TrendIntelligence | null;
export function buildTrendIntelligence(stories?: TrendStory[], options?: { now?: string; minStories?: number }): TrendIntelligence[];
