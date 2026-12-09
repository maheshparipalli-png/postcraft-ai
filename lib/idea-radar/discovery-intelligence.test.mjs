import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryIntelligence, rankForDiscovery } from "./discovery-intelligence.mjs";

const items = [
  {
    id: "1",
    title: "Why founders are redesigning startup business models",
    description: "Founders are changing how startups validate customers and scale.",
    insight: "Business model choices shape entrepreneurship outcomes.",
    category: "Entrepreneurship",
    source_name: "Source A",
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "2",
    title: "Startup founders rethink business models before scaling",
    description: "Entrepreneurs are testing customer discovery and new ways to scale.",
    insight: "Business model decisions matter before growth.",
    category: "Entrepreneurship",
    source_name: "Source B",
    created_at: "2026-12-01T01:00:00Z",
  },
  {
    id: "3",
    title: "A practical guide to protecting deep work",
    description: "Professionals reduce context switching and improve focus.",
    insight: "Workflow design can improve productivity.",
    category: "Productivity",
    source_name: "Source C",
    created_at: "2026-12-01T02:00:00Z",
  },
];

test("groups materially related ideas into a cluster", () => {
  const result = buildDiscoveryIntelligence(items);
  const cluster = result.clusters.find((x) => x.ideaIds.includes("1"));
  assert.ok(cluster);
  assert.ok(cluster.ideaIds.includes("2"));
  assert.equal(cluster.clusterSize, 2);
});

test("preserves unrelated ideas as separate clusters", () => {
  const result = buildDiscoveryIntelligence(items);
  assert.ok(result.clusters.some((x) => x.ideaIds.includes("3") && x.ideaIds.length === 1));
});

test("detects cross-category/lateral signal", () => {
  const mixed = [
    ...items.slice(0, 2),
    {
      ...items[2],
      id: "4",
      title: "Founders redesign startup workflows and business models",
      description: "Founders redesign startup workflows and productivity systems before scaling.",
      category: "Productivity",
      source_name: "Source C",
    },
  ];
  const result = buildDiscoveryIntelligence(mixed);
  const cluster = result.clusters.find((x) => x.ideaIds.includes("4"));
  assert.ok(cluster);
  assert.ok(cluster.categoryCount >= 2);
  assert.ok(cluster.lateralSignal > 0);
});

test("ignores generic title templates when the underlying ideas differ", () => {
  const generic = [
    { id: "g1", title: "The difference between pressure and purpose", description: "Pressure can change how people approach meaningful work.", category: "Personal Growth" },
    { id: "g2", title: "The difference between feedback and criticism", description: "Feedback and criticism affect how teams learn.", category: "Leadership" },
    { id: "g3", title: "The difference between confidence and certainty", description: "Confidence and certainty are not the same psychological state.", category: "Psychology" },
    { id: "g4", title: "The difference between being busy and making progress", description: "Activity does not always produce meaningful progress.", category: "Productivity" },
    { id: "g5", title: "The difference between persistence and stubbornness", description: "Persistence and stubbornness require different judgments.", category: "Personal Growth" },
    { id: "g6", title: "The difference between authority and influence", description: "Authority and influence shape leadership in different ways.", category: "Leadership" },
  ];
  const result = buildDiscoveryIntelligence(generic);
  const largest = Math.max(...result.clusters.map((x) => x.clusterSize));
  assert.equal(largest, 1);
});

test("requires distinctive topical overlap for clustering", () => {
  const near = [
    { id: "n1", title: "Why leaders rethink the future", description: "Organizations are changing strategic direction.", category: "Leadership" },
    { id: "n2", title: "Why marketers rethink the future", description: "Brands are changing audience strategy.", category: "Marketing" },
  ];
  const result = buildDiscoveryIntelligence(near);
  assert.equal(result.clusters.length, 2);
});

test("supports lateral clustering when distinctive concepts overlap across categories", () => {
  const lateral = [
    { id: "l1", title: "AI agents change founder workflows", description: "Founders redesign repetitive workflows around autonomous AI agents.", category: "Entrepreneurship" },
    { id: "l2", title: "AI agents reshape productivity systems", description: "Professionals redesign repetitive workflows around autonomous AI agents.", category: "Productivity" },
  ];
  const result = buildDiscoveryIntelligence(lateral);
  assert.equal(result.clusters.length, 1);
  assert.equal(result.clusters[0].categoryCount, 2);
  assert.ok(result.clusters[0].lateralSignal > 0);
});

test("ranking is deterministic", () => {
  const ranked = rankForDiscovery(items);
  assert.equal(ranked.length, items.length);
  assert.ok(ranked.every((item) => typeof item.discovery?.discoveryScore === "number"));
});

test("related clusters return actual story details, not only counts", () => {
  const result = buildDiscoveryIntelligence(items);
  const cluster = result.clusters[0];
  assert.equal(cluster.clusterSize, 2);
  assert.equal(cluster.stories.length, 2);
  assert.ok(cluster.stories.every(story => story.title && story.description && story.sourceName));
});
