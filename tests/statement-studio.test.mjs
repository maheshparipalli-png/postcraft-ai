import test from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  validate,
  inspiration,
  similar,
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
