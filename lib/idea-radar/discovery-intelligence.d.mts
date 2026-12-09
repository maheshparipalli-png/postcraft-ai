export type DiscoveryIntelligence = {
  clusterId: string;
  clusterLabel: string;
  clusterSize: number;
  sourceCount: number;
  categoryCount: number;
  categories: string[];
  lateralSignal: number;
  clusterStrength: number;
  isClusterRepresentative: boolean;
  discoveryScore: number;
};

export declare function buildDiscoveryIntelligence(items: unknown[]): {
  clusters: Array<DiscoveryIntelligence & { id: string; label: string; ideaIds: string[]; stories: Array<{ id: string; title: string; description: string; sourceName: string; sourceUrl: string; publishedAt: string | null }> }>;
  byId: Map<string, DiscoveryIntelligence>;
};

export declare function rankForDiscovery<T>(items: T[]): Array<T & { discovery?: DiscoveryIntelligence }>;
