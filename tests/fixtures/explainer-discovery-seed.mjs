/**
 * Deterministic source items for Visual Explainer end-to-end coverage.
 * These are served by Playwright route mocks; they are never inserted into
 * the production database or sent to LinkedIn.
 */
export function createExplainerDiscoverySeed(now = Date.now()) {
  const publishedAt = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
  const article = (id, title, source, category, summary, minutesAgo) => ({
    id,
    title,
    source,
    category,
    summary,
    url: `https://fixture.example.test/articles/${id}`,
    publishedAt: publishedAt(minutesAgo),
  });

  return {
    discover: [
      article("discover-ai", "Hospitals test AI assistants that explain clinical evidence", "NPR Technology", "Healthcare", "A hospital pilot is evaluating whether AI assistants can help clinicians find and explain supporting evidence while keeping final decisions with medical staff.", 12),
      article("discover-startup", "Climate startup expands battery reuse after new funding", "TechCrunch", "Entrepreneurship", "The company plans to use its new funding to build battery testing and reuse capacity, targeting lower costs and less material waste for energy storage operators.", 24),
      article("discover-work", "Researchers study how shorter meetings affect team decisions", "MIT Sloan Management Review", "Leadership", "A workplace study compares meeting length, participation and decision follow-through across teams, offering practical evidence about when shorter meetings help or hinder collaboration.", 39),
    ],
    ideaRadarV2: [
      article("radar-leadership", "Managers improve team trust through clearer decision ownership", "MIT Sloan Management Review", "Leadership", "A multi-team study links clearly assigned decision ownership with stronger trust and faster execution, while noting that accountability still depends on open discussion and feedback.", 18),
      article("radar-startups", "Early-stage founders shift growth plans toward durable revenue", "Entrepreneur", "Startups", "Several early-stage companies are prioritizing repeat customer revenue and operating discipline over rapid expansion as financing conditions reward stronger evidence of sustainable demand.", 31),
      article("radar-research", "New research measures when AI summaries omit important evidence", "Google Research", "Research", "Researchers evaluate generated summaries against source documents and find that concise outputs can omit qualifying details, motivating evidence links and review for high-impact use.", 52),
    ],
    trends: {
      google: [
        article("trend-business", "Indian banks report higher digital payment activity", "Google Trends", "Business and finance", "Search interest rose alongside reporting on digital payment activity, providing a timely entry point to discuss adoption, infrastructure and consumer trust.", 8),
        article("trend-entertainment", "New documentary release drives streaming discussion", "Google Trends", "Entertainment", "A new documentary release is prompting discussion about streaming discovery and audience interest; the underlying reporting distinguishes confirmed release details from speculation.", 21),
        article("trend-climate", "Heat planning returns to the conversation after early warnings", "Google Trends", "Climate", "Search interest in heat planning increased as public agencies reviewed preparedness measures, including worker safety, cooling access and early communication during extreme temperatures.", 43),
      ],
      mastodon: [
        article("mastodon-leadership", "A team lead shares a decision review template", "Mastodon", "leadership", "The post describes a lightweight team review that records the decision, evidence considered, owner and revisit date so colleagues can learn from outcomes rather than blame individuals.", 16),
        article("mastodon-startups", "Founders discuss validating demand before hiring", "Mastodon", "startups", "Several founders compare low-cost customer interviews and pilot commitments as ways to validate demand before taking on a larger fixed payroll.", 29),
        article("mastodon-research", "Researchers publish an open checklist for reproducible studies", "Mastodon", "research", "The checklist covers data provenance, analysis decisions and limitations, helping research teams make results easier to inspect and reproduce.", 47),
      ],
      youtube: [],
    },
  };
}
