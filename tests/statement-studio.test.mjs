import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  fresh,
  validate,
  inspiration,
  similar,
  reviewUserStatement,
} from "../app/statement-studio/core.ts";
import {
  templates,
  design,
  draw,
} from "../app/statement-studio/layout-card.ts";
const src = {
  title: "Teams",
  description: "Planning",
  type: "News",
  date: "2026-01-01",
};
test("fresh, expired, future, unknown and evergreen", () => {
  for (const h of [1, 24, 73, -1])
    assert.equal(
      fresh(src, 72, Date.parse(src.date) + h * 3600000),
      h >= 0 && h <= 72,
    );
  assert.ok(!fresh({ ...src, date: null }, 24));
  assert.ok(fresh({ type: "Evergreen" }, 24));
});
test("post reference requires pasted content", () => {
  const url = "https://www.linkedin.com/posts/example";
  assert.throws(() => inspiration(url, ""));
  assert.throws(() => inspiration("https://example.com", "post"));
  assert.equal(inspiration(url, "body").url, url);
  assert.equal(inspiration("", "body").description, "body");
});
test("pasted wording receives only a blind standalone check", async () => {
  const result = await reviewUserStatement(
    "Clear plans reduce confusion.",
    async (prompt) => {
      assert.match(prompt, /^Read this user-provided statement/);
      assert.match(prompt, /Accept concrete statements about a subject and a practical consequence/);
      assert.deepEqual(JSON.parse(prompt.split("Data: ").at(-1)), [
        { id: 0, text: "Clear plans reduce confusion." },
      ]);
      return JSON.stringify([
        {
          id: 0,
          subject: "Clear plans",
          clear: true,
          insight: true,
        },
      ]);
    },
  );
  assert.equal(result, "Clear plans");
  assert.equal(await reviewUserStatement("Too short.", async () => "[]"), "");
});
test("paste action opens the existing card designer", () => {
  const page = readFileSync(
    new URL("../app/statement-studio/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /"Paste a statement"/);
  assert.match(page, /name="text"/);
  assert.match(page, /action: \["discover", "topic", "linkedin", "manual"\]/);
  assert.match(page, /S\(design\(plain\(pasted\.text\)\)\)/);
});
test("partial topic batches stay open and offer a refill for the missing statements", () => {
  const page = readFileSync(
    new URL("../app/statement-studio/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /result\.partial && result\.missing > 0/);
  assert.match(page, /targetCount: requestedMissing/);
  assert.match(page, /Generate \$\{missingStatements\} remaining/);
  assert.match(page, /Your batch is complete/);
});
test("LinkedIn preview requires a separate caption instead of repeating card text", () => {
  const page = readFileSync(
    new URL("../app/statement-studio/page.tsx", import.meta.url),
    "utf8",
  );
  const css = readFileSync(
    new URL("../app/statement-studio/studio.css", import.meta.url),
    "utf8",
  );
  assert.match(page, /commentary: caption\.trim\(\)/);
  assert.match(page, /Add a caption to accompany this statement card\./);
  assert.match(page, /!caption\.trim\(\)/);
  assert.doesNotMatch(page, /caption \|\| d\.text/);
  assert.match(css, /linkedin-feed-caption-placeholder[\s\S]*?float: none/);
});
test("scores, attribution, repeats, overlap, malformed responses and tone", () => {
  const rows = [
    "Silence can hide a decision.",
    "The agenda left no room for disagreement.",
    "A calendar records priorities better than promises.",
    "Delegation ends where vetoes begin.",
    "Who owns the cost of a quick call?",
  ].map((text) => ({
    text,
    topic: "Meetings",
    perspective: "Manager",
    insight: "Cost of time",
    index: 0,
    safe: true,
    scores: Array(7).fill(85),
  }));
  const run = (input, tone = "Bold") =>
    validate(JSON.stringify(input), [src], [], "Workplace", tone, false);
  for (const tone of ["Bold", "Direct"]) {
    const out = run([...rows, ...rows], tone);
    assert.equal(out.length, 5);
    assert.equal(out[0].source, src);
    assert.equal(out[0].tone, tone);
  }
  assert.equal(run([]).length, 0);
  assert.equal(run([{ ...rows[0], safe: false }]).length, 0);
  assert.equal(
    run([
      {
        ...rows[0],
        text: "Outcome tracking clarifies goals. Peer ranking can weaken collaboration.",
      },
    ]).length,
    0,
  );
  assert.throws(() => run(null));
  assert.ok(similar(rows[1].text, rows[1].text + " Indeed."));
});
test("accepts model arrays wrapped in prose or markdown fences", async () => {
  const text = "A fast customer reply can hide an unresolved case.";
  const source = {
    title: "Customer support",
    description: "Fast replies can hide unresolved cases.",
    type: "News",
    url: "",
  };
  const row = {
    index: 0,
    topic: "Customer support",
    perspective: "Operations",
    insight: "Reply speed is not resolution.",
    text,
    safe: true,
    scores: Array(7).fill(85),
  };
  assert.equal(
    validate(
      "Here is the JSON:\n```json\n" + JSON.stringify([row]) + "\n```",
      [source],
      [],
      "Business",
      "Direct",
      false,
    ).length,
    1,
  );
  const subject = await reviewUserStatement(text, async () =>
    "Review result:\n```json\n" +
    JSON.stringify([
      { id: 0, subject: "customer reply", clear: true, insight: true },
    ]) +
    "\n```",
  );
  assert.equal(subject, "customer reply");
});
for (const [i, [name]] of templates.entries())
  for (const ratio of ["1080×1350", "1080×1080", "1200×675"])
    test(name + " " + ratio, () => {
      let words = [],
        marks = 0;
      const ctx = {
        measureText(t) {
          return {
            width: t.length * parseInt(this.font.match(/(\d+)px/)[1]) * 0.51,
          };
        },
        fillText(t, x, y) {
          assert.ok(x >= 0 && y <= canvas.height);
          words.push(t);
        },
        fillRect(x) {
          if (x === -5) marks++;
        },
        save() {},
        restore() {},
        translate() {},
        rotate() {},
      };
      const canvas = { getContext: () => ctx };
      for (const text of [
        "Think twice.",
        "The cost of a meeting includes the work that everyone had to stop doing.",
      ]) {
        words = [];
        marks = 0;
        assert.equal(draw(canvas, { ...design(text, i), ratio }), "");
        assert.equal(words.join(" "), text);
        assert.ok(marks);
      }
      assert.ok(draw(canvas, { ...design("X".repeat(220), i), ratio }));
    });
import {
  plain,
  standaloneIssue,
  generatedStatementIssue,
  reviewCards,
  reviewCardsWithDiagnostics,
} from "../app/statement-studio/core.ts";
test("Audit regressions and plain typography", () => {
  for (const text of [
    "Six replies. One unresolved problem. Which number made the dashboard?",
    "The last five minutes are where the real value happens.",
    "Innovation comes with responsibility.",
    "The numbers don’t tell the whole story.",
    "This proves that change is inevitable.",
  ])
    assert.ok(standaloneIssue(text));
  for (const text of [
    "If only five minutes of a meeting solve problems, why schedule an hour?",
    "A company can meet every performance target and still disappoint its customers.",
    "Fast customer service means resolving problems quickly, not just replying quickly.",
  ])
    assert.equal(standaloneIssue(text), "");
  assert.equal(
    plain("**Customer service** means solving problems."),
    "Customer service means solving problems.",
  );
});
test("generated statement wording rejects multi-sentence and overlong cards", () => {
  assert.match(
    generatedStatementIssue(
      "Outcome tracking clarifies goals. Peer ranking can weaken collaboration.",
    ),
    /one sentence/,
  );
  assert.match(
    generatedStatementIssue(
      "A team that measures every task against a peer ranking can overlook whether customers received a useful and complete resolution, especially when managers reward visible speed instead of verifying the actual outcome for each customer.",
    ),
    /24 words or fewer/,
  );
  assert.equal(
    generatedStatementIssue(
      "A customer support team that rewards reply speed can overlook whether each case is actually resolved.",
    ),
    "",
  );
});
test("Blind reader sees only the isolated wording, and must cite an actual subject", async () => {
  const row = {
    text: "A fast customer reply can hide an unresolved case.",
    source: { ...src, title: "Secret context" },
    caption: "Hidden caption",
  };
  const good = { id: 0, subject: "customer reply", clear: true, insight: true };
  for (const votes of [
    [],
    [good, good],
    [{ ...good, subject: "warehouse" }],
    [good],
  ]) {
    const result = await reviewCards([row], async (prompt) => {
      if (prompt.startsWith("Read each")) {
        assert.match(
          prompt,
          /links its named subject to a concrete choice, tension or consequence/,
        );
        assert.deepEqual(JSON.parse(prompt.split("Data: ").at(-1)), [
          { id: 0, text: row.text },
        ]);
        return JSON.stringify(votes);
      }
      return JSON.stringify([
        { id: 0, grounded: true, relevant: true, originalAngle: true },
      ]);
    });
    assert.equal(
      result[0],
      votes[0] === good && votes.length === 1 ? "customer reply" : "",
    );
  }
});
test("Review diagnostics separate standalone clarity from evidence checks", async () => {
  const row = {
    text: "A fast customer reply can hide an unresolved case.",
    source: { ...src, title: "Secret context" },
  };
  const result = await reviewCardsWithDiagnostics([row], async (prompt) => {
    if (prompt.startsWith("Read each"))
      return JSON.stringify([
        { id: 0, subject: "customer reply", clear: true, insight: true },
      ]);
    assert.match(prompt, /\{id,grounded,opinion,relevant,originalAngle\}/);
    assert.match(prompt, /Do not use opinion=true to excuse an unsupported factual premise/);
    assert.match(prompt, /A hedge word alone does not make an unsupported factual result an opinion/);
    assert.match(prompt, /Reject invented experiences, metrics, changed units/);
    assert.match(prompt, /adds a distinct implication or trade-off beyond the topic's stated point/);
    assert.match(prompt, /may keep the same subject if it adds a different, context-supported implication/);
    return JSON.stringify([
      { id: 0, grounded: true, relevant: false, originalAngle: true },
    ]);
  });
  assert.deepEqual(result, {
    subjects: [""],
    clarityPassed: 1,
    insightPassed: 1,
    subjectPassed: 1,
    wordingPassed: 1,
    standalonePassed: 1,
    groundedPassed: 1,
    opinionPassed: 0,
    relevantPassed: 0,
    originalAnglePassed: 1,
    evidencePassed: 0,
  });
});

test("Evidence review accepts a qualified opinion without accepting it as grounded fact", async () => {
  const row = {
    text: "Outcome reviews may encourage more useful leadership conversations.",
    source: { ...src, title: "Outcome tracking versus peer ranking in leadership reviews" },
  };
  const result = await reviewCardsWithDiagnostics([row], async (prompt) => {
    if (prompt.startsWith("Read each"))
      return JSON.stringify([
        { id: 0, subject: "Outcome reviews", clear: true, insight: true },
      ]);
    return JSON.stringify([
      { id: 0, grounded: false, opinion: true, relevant: true, originalAngle: true },
    ]);
  });
  assert.deepEqual(result.subjects, ["Outcome reviews"]);
  assert.equal(result.groundedPassed, 0);
  assert.equal(result.opinionPassed, 1);
  assert.equal(result.evidencePassed, 1);
});
