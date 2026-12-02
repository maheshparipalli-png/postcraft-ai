import { IDEA_CATEGORIES } from "@/lib/idea-radar/categories";
export { IDEA_CATEGORIES };

export const DEFAULT_IDEA_SOURCES = [
  { name: "MIT Technology Review", url: "https://www.technologyreview.com/feed/", category: "AI & Technology" },
  { name: "Harvard Business Review", url: "https://feeds.hbr.org/harvardbusiness", category: "Business" },
  { name: "McKinsey Insights", url: "https://www.mckinsey.com/insights/rss", category: "Business" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", category: "AI & Technology" },
  { name: "Microsoft Research Blog", url: "https://www.microsoft.com/en-us/research/feed/", category: "AI & Technology" },
  { name: "Stanford HAI", url: "https://hai.stanford.edu/news/rss.xml", category: "AI & Technology" },
  { name: "Farnam Street", url: "https://fs.blog/feed/", category: "Psychology" },
  { name: "James Clear", url: "https://jamesclear.com/feed", category: "Personal Growth" },
  { name: "HubSpot Marketing", url: "https://blog.hubspot.com/marketing/rss.xml", category: "Marketing" },
  { name: "Fast Company", url: "https://www.fastcompany.com/rss.xml", category: "Interesting Stories" },
  { name: "ScienceDaily Psychology", url: "https://www.sciencedaily.com/rss/mind_brain/psychology.xml", category: "Psychology" },
  { name: "Google News Business", url: "https://news.google.com/rss/search?q=business%20OR%20economy&hl=en-IN&gl=IN&ceid=IN:en", category: "Business" },
  { name: "Google News AI & Technology", url: "https://news.google.com/rss/search?q=artificial%20intelligence%20OR%20technology&hl=en-IN&gl=IN&ceid=IN:en", category: "AI & Technology" },
  { name: "Google News Work & Career", url: "https://news.google.com/rss/search?q=jobs%20OR%20hiring%20OR%20workplace&hl=en-IN&gl=IN&ceid=IN:en", category: "Career" },
  { name: "Google News Innovation", url: "https://news.google.com/rss/search?q=innovation%20OR%20research&hl=en-IN&gl=IN&ceid=IN:en", category: "Innovation" },
] as const;
