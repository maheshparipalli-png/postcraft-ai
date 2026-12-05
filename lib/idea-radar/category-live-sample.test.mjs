import test from "node:test";
import assert from "node:assert/strict";
import { classifyIdea } from "./category-intelligence.mjs";

const recentStories = [
  { title: "Young Africans increasingly keen to study and work in China, report shows", description: "Economic and educational opportunities remain key drivers of migration in several African countries.", expected: "Interesting Stories" },
  { title: "From Adidas to the UN: Why mosaic art is fuelling a row between Morocco and Algeria", description: "The UN cultural agency recognises the zellige tile as part of Algeria's heritage, despite fierce opposition from Morocco.", expected: "Interesting Stories" },
  { title: "Five dead in serious incident at Russian nuclear centre, officials say", description: "A key research facility in the closed town of Sarov has reported an emergency, but local officials say there is no cause for concern.", expected: "Interesting Stories" },
  { title: "Jensen Huang says AI chips were smuggled into China in bruising Senate hearing", description: "The Nvidia boss faced an intense grilling from US lawmakers over AI chip smuggling and national security concerns.", expected: "Innovation" },
  { title: "US concerned by reported plans to extend BBC licence fee to streaming platforms", description: "The UK government has not confirmed speculation around extra charges for streaming customers who do not watch live TV or use iPlayer.", expected: "Interesting Stories" },
  { title: "Australian grocery giant Woolworths misled customers with fake discounts, court rules", description: "Australia's supermarket duopoly have come under increasing scrutiny over alleged price gouging and anti-competitive practices.", expected: "Interesting Stories" },
  { title: "Hong Kong influencer Abby Choi's ex-husband and in-laws convicted of her brutal murder", description: "The case sent shockwaves through Hong Kong due to Choi's prominence and the violent nature of her death.", expected: "Interesting Stories" },
  { title: "Exiled opposition leader Edmundo Gonz?lez returns to Venezuela", description: "He is seen by many as the rightful winner of disputed 2024 elections, which were claimed by Nicol?s Maduro.", expected: "Interesting Stories" },
];

test("live RSS sample stories match their reviewed editorial categories", () => {
  const failures = recentStories.flatMap((story) => {
    const result = classifyIdea(story);
    return result.primaryCategory === story.expected ? [] : [`${story.title}: expected ${story.expected}, got ${result.primaryCategory}`];
  });
  assert.deepEqual(failures, []);
});

test("political opposition leaders are not misclassified as professional leadership", () => {
  const result = classifyIdea({ title: "Exiled opposition leader returns to Venezuela", description: "A disputed election and political transition dominate the story." });
  assert.equal(result.primaryCategory, "Interesting Stories");
});

test("influencer is not counted as a leadership influence signal", () => {
  const result = classifyIdea({ title: "A social media influencer shares a personal story", description: "The creator's prominence attracted attention." });
  assert.equal(result.primaryCategory, "Interesting Stories");
  assert.equal(result.scores.Leadership, 0);
});
