export declare const IDEA_CATEGORIES: readonly [
  "Leadership","Entrepreneurship","Career","Psychology","Productivity","Personal Growth",
  "Motivation","Marketing","Management","Innovation","Interesting Stories"
];
export type IdeaClassification = {
  primaryCategory: string;
  confidence: number;
  confidenceBand: "high" | "medium" | "low";
  secondaryThemes: string[];
  reason: string;
  signals: { phrase: string; contribution: number }[];
  scores: Record<string, number>;
};
export declare function classifyIdea(input: {
  title: string;
  description?: string;
  insight?: string;
}): IdeaClassification;
