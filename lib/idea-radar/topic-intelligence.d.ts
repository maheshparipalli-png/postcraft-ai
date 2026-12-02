export type TopicSignal = { alias: string; contribution: number };
export type TopicMatch = {
  id: string;
  name: string;
  category: string;
  score: number;
  confidence: number;
  signals: TopicSignal[];
};
export type TopicIntelligence = {
  primaryTopic: string | null;
  primaryTopicName: string | null;
  confidence: number;
  confidenceBand: "high" | "medium" | "low";
  category: string;
  topics: TopicMatch[];
  topicCount: number;
  reason: string;
};
export declare const TOPIC_DEFINITIONS: Array<{
  id: string;
  name: string;
  aliases: string[];
  category: string;
}>;
export declare function normalizeTopic(value: string): string | null;
export declare function classifyTopics(input: { title?: string; description?: string; insight?: string }): TopicIntelligence;
export declare function getTopicDefinition(topicId: string): {
  id: string; name: string; aliases: string[]; category: string;
} | null;
