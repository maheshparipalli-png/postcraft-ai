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

export declare function buildDiscoveryIntelligence(items: any[]): {
  clusters: Array<DiscoveryIntelligence & { id: string; label: string; ideaIds: string[] }>;
  byId: Map<string, DiscoveryIntelligence>;
};

export declare function rankForDiscovery<T extends Record<string, any>>(items: T[]): Array<T & { discovery?: DiscoveryIntelligence }>;
