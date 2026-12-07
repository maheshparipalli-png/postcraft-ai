import { IDEA_CATEGORIES as CATEGORY_LIST } from "./category-intelligence.mjs";

export const IDEA_CATEGORIES = CATEGORY_LIST;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

export const DEFAULT_IDEA_SOURCES = [
  { name: "MIT Technology Review", url: "https://www.technologyreview.com/feed/", category: "Innovation" },
  { name: "Harvard Business Review", url: "https://feeds.hbr.org/harvardbusiness", category: "Management" },
  { name: "McKinsey Insights", url: "https://www.mckinsey.com/insights/rss", category: "Management" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", category: "Innovation" },
  { name: "Microsoft Research Blog", url: "https://www.microsoft.com/en-us/research/feed/", category: "Innovation" },
  { name: "Stanford HAI", url: "https://hai.stanford.edu/news/rss.xml", category: "Innovation" },
  { name: "Farnam Street", url: "https://fs.blog/feed/", category: "Psychology" },
  { name: "James Clear", url: "https://jamesclear.com/feed", category: "Personal Growth" },
  { name: "HubSpot Marketing", url: "https://blog.hubspot.com/marketing/rss.xml", category: "Marketing" },
] as const;

// Five reader-facing lanes; the detailed classifier taxonomy remains unchanged.
export const IDEA_CATEGORY_GROUPS = [
  { label: "Business & Growth", categories: ["Entrepreneurship", "Marketing"] },
  { label: "Leadership & Management", categories: ["Leadership", "Management"] },
  { label: "Career & Productivity", categories: ["Career", "Productivity"] },
  { label: "Psychology & Personal Growth", categories: ["Psychology", "Personal Growth", "Motivation"] },
  { label: "Technology & Innovation", categories: ["Innovation"] },
] as const;

export function getIdeaCategoriesForGroup(label: string): readonly string[] {
  return IDEA_CATEGORY_GROUPS.find((group) => group.label === label)?.categories ?? [];
}
