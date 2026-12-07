import test from "node:test";
import assert from "node:assert/strict";
import { classifyTopics } from "./topic-intelligence.mjs";

const samples = [
  { title: "Jensen Huang says AI chips were smuggled into China in bruising Senate hearing", description: "The Nvidia boss faced an intense grilling from US lawmakers over AI chip smuggling and national security concerns.", expected: "ai-hardware-and-semiconductors" },
  { title: "AI is changing the way consumers shop. Are CMOs ready?", description: "The era of campaign-centric marketing is fast becoming obsolete, and marketing functions are rebuilding their work to keep pace.", expected: "ai-marketing-and-customer-experience" },
  { title: "Insurance's moonshot: Automated, end-to-end claims processing", description: "An insurance CEO explains how AI could automate claims and improve the efficiency frontier.", expected: "workflows-and-processes" },
  { title: "Here's how AI is hijacking the drug industry from the inside", description: "A frontier AI lab is changing how the pharmaceutical industry approaches drug discovery and development.", expected: "ai-drug-discovery" },
  { title: "Building for two complementary modes of AI work", description: "Deciding how much authority to grant an AI system depends on whether a human in the loop improves the outcome, balancing AI assistance and AI autonomy.", expected: "human-ai-collaboration" },
];

test("recent RSS stories receive precise canonical topics", () => {
  const failures = samples.flatMap((sample) => {
    const result = classifyTopics(sample);
    return result.primaryTopic === sample.expected && result.decision.decision === "ASSIGNED"
      ? []
      : [`${sample.title}: expected ${sample.expected}, got ${result.primaryTopic ?? "NO_TOPIC"} (${result.decision.decision})`];
  });
  assert.deepEqual(failures, []);
});

test("generic AI announcement without a specific subject remains unassigned", () => {
  const result = classifyTopics({ title: "The latest AI news we announced in November 2026", description: "A collection of new AI announcements and product updates." });
  assert.equal(result.primaryTopic, null);
  assert.equal(result.decision.decision, "NO_TOPIC");
});
