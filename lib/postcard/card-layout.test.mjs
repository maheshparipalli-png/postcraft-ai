import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { cardFormats, buildCardSvg, fitCardText } from "./card-layout.ts";

const fixture = {
  template: "story", background: "gradient", name: "PostCraft Studio", handle: "@postcraft",
  headline: "Three ways to make knowledge useful",
  body: "Find the original evidence before drawing a conclusion.\nMake the implications concrete with an example.\nShare a clear next step with your audience.",
  closing: "Good information is useful when it leads to better decisions.",
  source: "Source: Example research", photo: null,
};

test("portrait, square, landscape have exact lossless raster dimensions", async () => {
  for (const [format, dimensions] of Object.entries(cardFormats)) {
    for (const template of ["quote", "story", "success"]) {
      const card = buildCardSvg({ ...fixture, template, format });
      assert.equal(card.clipped, false, format + " " + template);
      const png = await sharp(Buffer.from(card.svg)).png().toBuffer();
      const image = await sharp(png).metadata();
      assert.equal(image.format, "png");
      assert.equal(image.width, dimensions.width);
      assert.equal(image.height, dimensions.height);
    }
  }
});

test("oversized copy is visibly shortened rather than overflowing", () => {
  const long = "An exceptionally long piece of text with multiple words. ".repeat(30);
  for (const [format, dimensions] of Object.entries(cardFormats)) {
    for (const template of ["story", "quote", "success"]) {
      const { svg, clipped } = buildCardSvg({ ...fixture, format, template,
        name: long, handle: long, headline: long, body: [long, long, long].join("\n"), closing: long, source: long });
      assert.equal(clipped, true);
      assert.match(svg, /…/);
      for (const [, x, y, size] of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]+font-size="([\d.]+)"/g)) {
        assert.ok(Number(x) >= 0 && Number(x) < dimensions.width);
        assert.ok(Number(y) + Number(size) * .25 < dimensions.height);
      }
    }
  }
});

test("unbroken words wrap, and XML special characters are escaped", () => {
  const fit = fitCardText("X".repeat(200), 300, 2, 32, 24, 400);
  assert.equal(fit.lines.length, 2);
  assert.equal(fit.clipped, true);
  assert.ok(fit.lines.at(-1).endsWith("…"));
  const { svg } = buildCardSvg({ ...fixture, format: "square", name: "A & B <Studio>" });
  assert.match(svg, /A &amp; B &lt;Studio&gt;/);
});

test("all seven background themes rasterize", async () => {
  for (const background of ["gradient", "dark", "photo", "minimal", "abstract", "ink", "nature"]) {
    const { svg } = buildCardSvg({ ...fixture, format: "portrait", background });
    assert.ok((await sharp(Buffer.from(svg)).png().toBuffer()).length > 1000);
  }
});

test("Stage 4 infographic, stat, comparison, timeline, process, and before_after styles rasterize cleanly", async () => {
  for (const visualStyle of ["infographic", "stat", "comparison", "timeline", "process", "before_after"]) {
    const { svg, clipped } = buildCardSvg({ ...fixture, format: "portrait", visualStyle });
    assert.equal(clipped, false, visualStyle);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const meta = await sharp(png).metadata();
    assert.equal(meta.width, 1080);
    assert.equal(meta.height, 1350);
  }
});
