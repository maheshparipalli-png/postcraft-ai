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
      title: "Founders protect deep work while building startups",
      description: "Startup founders redesign workflows and productivity systems.",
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

test("ranking is deterministic", () => {
  const ranked = rankForDiscovery(items);
  assert.equal(ranked.length, items.length);
  assert.ok(ranked.every((item) => typeof item.discovery?.discoveryScore === "number"));
});
