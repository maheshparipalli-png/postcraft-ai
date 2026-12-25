import test from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  validate,
  inspiration,
  similar,
  reviewCards,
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
  assert.throws(() => run(null));
  assert.ok(similar(rows[1].text, rows[1].text + " Indeed."));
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
  reviewCards,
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


test("caption review can validate source grounding without requiring a standalone card", async () => {
  const row = {
    text: "AI that borrows expert names without consent shows the fine line between innovation and infringement.",
    source: {
      title: "Grammarly settles lawsuit over its AI Expert Review feature",
      description: "The feature used the names of journalists and other experts without permission; the lawsuit alleged privacy and publicity-rights violations.",
      type: "News",
    },
    caption: "A caption that develops the source-supported issue.",
  };
  const responses = [
    JSON.stringify([{ id: 0, subject: "", clear: false, insight: false }]),
    JSON.stringify([{ id: 0, grounded: true, relevant: true, originalAngle: true }]),
  ];
  const result = await reviewCards([row], async () => responses.shift());
  assert.deepEqual(result, ["caption-review"]);
  assert.equal(responses.length, 0);
});
