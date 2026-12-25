import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHandoff, formatImportedText, publicationText, publicationIssues, visualAltText, isSavedDraft, sourceEvidence, safeSourceUrl, trendSourceFallback, preservesPublicationAnchors } from "./composer.ts";
import sharp from "sharp";
import { validatePostCardPng } from "./validate-image.ts";
import { buildCardSvg } from "./card-layout.ts";
import { carouselSlideSvg, renderCarouselPdf } from "./carousel-pdf.ts";
import { sendToPostCard, readPostCardHandoff, consumePostCardHandoff } from "./handoff.ts";
import { findEquivalentDraft, readDrafts, storeDraft, removeDraft } from "./draft-store.ts";

const source = "https://example.org/research/report";
const post = "A specific insight matters.\n\nExplain the evidence and what it means for the reader.";
const factual = { origin: "discover", headline: "Research report", body: "First grounded point.\nSecond grounded point.\nThird grounded point.", closing: "Review the underlying evidence.", linkedinPost: post, sourceUrl: source, source: "Research journal", sourceProvenance: { contentSource: "article" }, angle: "Evidence and implementation" };
const draft = normalizeHandoff(factual, "discover-1", "2026-12-05T00:00:00Z");

test("Discover preserves finished commentary, validated visual, angle, and source", () => {
  assert.equal(draft.commentary, post);
  assert.equal(draft.originalCommentary, post);
  assert.equal(draft.angle, factual.angle);
  assert.equal(draft.sources[0].url, source);
  assert.equal(draft.evidence, "verified");
  assert.equal(draft.visual.enabled, true);
  assert.equal(draft.visual.layout, "news");
  assert.equal(draft.visual.format, "portrait");
  assert.equal(draft.visual.points.length, 3);
  assert.equal(isSavedDraft(draft), true);
});

test("failed visual never discards a valid editorial draft", () => {
  const result = normalizeHandoff({ ...factual, body: "", closing: "" }, "discover-2");
  assert.equal(result.commentary, post);
  assert.equal(result.visual.enabled, false);
  assert.deepEqual(result.visual.points, []);
});

test("carousel idea handoffs preserve the selected carousel structure", () => {
  for (const format of ["explainer", "news-insight", "short-story"]) {
    const handoff = normalizeHandoff({
      origin: "carousel-ideas", sourceTitle: "A source-grounded idea", source: "Example publisher",
      sourceUrl: source, sourceSummary: "A sufficiently detailed source summary that supports a short professional carousel.",
      carouselFormat: format, carouselTemplate: "editorial",
    }, `carousel-${format}`);
    assert.equal(isSavedDraft(handoff), true);
    assert.equal(handoff.carousel?.enabled, false);
    assert.equal(handoff.carousel?.format, format);
    assert.equal(handoff.sources[0].url, source);
  }
});

test("Discover carries a one-fact visual without padding or a required takeaway", () => {
  const result = normalizeHandoff({ ...factual, cardMode: "facts", body: "Only one supported fact.", closing: "", sourceVerified: true }, "discover-fact");
  assert.equal(result.visual.enabled, true);
  assert.deepEqual(result.visual.points, ["Only one supported fact."]);
  assert.equal(result.visual.takeaway, "");
  assert.equal(result.visual.reviewed, false);
});

test("source fallback visuals transfer with attribution and stay subject to review", () => {
  const excerpt = normalizeHandoff({ ...factual, cardMode: "excerpt", body: '"A short publisher excerpt."', closing: "", sourceVerified: true }, "discover-excerpt");
  assert.equal(excerpt.visual.enabled, true);
  assert.equal(excerpt.visual.layout, "news");
  assert.match(excerpt.visual.sourceLabel, /Publisher excerpt/);
  const headline = normalizeHandoff({ ...factual, cardMode: "headline", body: "", closing: "", sourceVerified: true }, "discover-headline");
  assert.equal(headline.visual.enabled, true);
  assert.equal(headline.visual.layout, "headline");
  assert.deepEqual(headline.visual.points, []);
  assert.match(headline.visual.sourceLabel, /Publisher headline/);
  assert.ok(publicationIssues(headline, false).some(issue => issue.includes("confirm the visual")));
});

test("a failed publisher verification cannot silently attach a factual visual as verified", () => {
  const result = normalizeHandoff({ ...factual, cardMode: "facts", sourceVerified: false, body: "One fact", closing: "" }, "discover-unverified");
  assert.equal(result.evidence, "unverified");
  assert.equal(result.visual.enabled, false);
  assert.equal(result.commentary, post);
});

test("raw Idea Radar preserves input without inventing LinkedIn commentary or facts", () => {
  const result = normalizeHandoff({ origin: "idea-radar", ideaId: "idea-1", headline: "A new idea", body: "Discovery excerpt", sourceUrl: source, angle: "My viewpoint" }, "idea-1");
  assert.equal(result.ideaId, "idea-1");
  assert.equal(result.commentary, "");
  assert.equal(result.angle, "My viewpoint");
  assert.equal(result.visual.enabled, false);
  assert.equal(result.evidence, "unverified");
});

test("generated Idea Radar content stays separate from unvalidated visual text", () => {
  const result = normalizeHandoff({ ...factual, origin: "idea-radar", sourceVerified: true }, "idea-2");
  assert.equal(result.commentary, post);
  assert.equal(result.visual.enabled, false);
  assert.equal(result.evidence, "verified");
});

test("Trend Intelligence retains multiple supporting references", () => {
  const result = normalizeHandoff({ origin: "idea-radar-trend", headline: "Current signal", linkedinPost: post, body: "A long evidence summary", sources: [{ title: "A", publisher: "One", url: source, summary: "First" }, { title: "B", publisher: "Two", url: "https://example.net/story", summary: "Second" }] }, "trend-1");
  assert.equal(result.sources.length, 2);
  assert.equal(result.visual.layout, "trend");
  assert.equal(result.visual.enabled, false);
  assert.equal(result.commentary, post);
});

test("Write supports author text and factual imports without falsely verifying pasted material", () => {
  const author = normalizeHandoff({ origin: "create", headline: "Own thought", linkedinPost: post }, "write-1");
  assert.equal(author.evidence, "authored");
  assert.equal(author.visual.enabled, false);
  const pasted = normalizeHandoff({ origin: "create", factual: true, headline: "Pasted article", linkedinPost: post, body: factual.body, closing: factual.closing }, "write-2");
  assert.equal(pasted.evidence, "unverified");
  assert.equal(pasted.visual.enabled, true);
});

test("publication text preserves formatting and optional attribution exactly", () => {
  assert.equal(formatImportedText("Post: **Opening**\r\n\r\nhttps://example.org"), "Opening\n\nhttps://example.org");
  assert.equal(publicationText({ ...draft, appendSource: true }), post + "\n\nSource: " + source);
  assert.equal(publicationText({ ...draft, commentary: post + "\n" + source, appendSource: true }), post + "\n" + source);
  assert.equal(safeSourceUrl("javascript:alert(1)"), "");
  assert.equal(safeSourceUrl("https://user:secret@example.org"), "");
});

test("review and overflow checks prevent incomplete or oversized publication", () => {
  assert.ok(publicationIssues(draft, false).some(issue => issue.includes("Review")));
  const reviewed = { ...draft, visual: { ...draft.visual, reviewed: true } };
  assert.deepEqual(publicationIssues(reviewed, false), []);
  assert.ok(publicationIssues(reviewed, true).some(issue => issue.includes("clipped")));
  assert.ok(publicationIssues({ ...reviewed, commentary: "x".repeat(3001) }, false).some(issue => issue.includes("3,000")));
  assert.ok(publicationIssues({ ...reviewed, status: "published" }, false).some(issue => issue.includes("already")));
  assert.equal(visualAltText({ ...draft, visual: { ...draft.visual, layout: "headline" } }), draft.visual.headline);
});

test("saved source placeholders remain editable but cannot pass publication readiness", () => {
  const placeholder = "A recent source-backed development. Review the linked reporting and identify the practical consequence before publishing.";
  const imported = normalizeHandoff({ ...factual, linkedinPost: placeholder }, "legacy-filler");
  const reviewed = { ...imported, visual: { ...imported.visual, enabled: false } };
  assert.equal(reviewed.commentary, placeholder);
  assert.ok(publicationIssues(reviewed, false).some(issue => issue.includes("placeholder")));
  const copied = { ...reviewed, commentary: post, sources: [{ ...reviewed.sources[0], summary: post }] };
  assert.ok(publicationIssues(copied, false).some(issue => issue.includes("copied from the source")));
});

test("identical re-imports reopen existing edits instead of making another draft", () => {
  const edited = { ...draft, commentary: `${post}\n\nMy original take.`, id: "existing" };
  assert.equal(findEquivalentDraft([edited], { ...draft, id: "new" })?.id, "existing");
  assert.equal(findEquivalentDraft([edited], { ...draft, id: "new-angle", angle: "A second distinct angle" }), undefined);
  assert.equal(findEquivalentDraft([edited], { ...draft, id: "new-post", commentary: "A distinct post with fresh insights." }), undefined);
});

test("limited YouTube evidence never implies a verified transcript", () => {
  assert.equal(sourceEvidence({ contentSource: "youtube_description" }).status, "limited");
  assert.equal(sourceEvidence({ contentSource: "youtube_metadata" }).status, "limited");
  assert.equal(sourceEvidence({ contentSource: "youtube_transcript", transcriptConfidence: "low" }).status, "limited");
});

test("rejects malformed draft storage and unsafe source protocols", () => {
  assert.equal(normalizeHandoff({}, "empty"), null);
  assert.equal(isSavedDraft({ version: 2, id: "bad" }), false);
  assert.equal(isSavedDraft({ ...draft, visual: { ...draft.visual, points: [null] } }), false);
  assert.equal(isSavedDraft({ ...draft, sources: [{ title: "Unsafe", publisher: "", url: "javascript:alert(1)", summary: "" }] }), false);
});

test("separate handoff IDs and user-scoped draft storage keep publications isolated", () => {
  const storage = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }; };
  globalThis.window = { sessionStorage: storage(), localStorage: storage() };
  try {
    const a = sendToPostCard(factual).split("=")[1];
    const b = sendToPostCard({ ...factual, headline: "Second draft" }).split("=")[1];
    assert.notEqual(a, b);
    const first = readPostCardHandoff(a);
    assert.equal(first.title, factual.headline);
    assert.equal(readPostCardHandoff(b).title, "Second draft");
    storeDraft("account-a", first);
    consumePostCardHandoff(a);
    assert.equal(readPostCardHandoff(a), null);
    assert.equal(readDrafts("account-b").length, 0);
    storeDraft("account-a", { ...first, commentary: "Edited", visual: { ...first.visual, format: "landscape" } });
    assert.equal(readDrafts("account-a").length, 1);
    assert.equal(readDrafts("account-a")[0].commentary, "Edited");
    assert.equal(readDrafts("account-a")[0].visual.format, "landscape");
    removeDraft("account-a", a);
    assert.equal(readDrafts("account-a").length, 0);
    assert.ok(readPostCardHandoff(b));
  } finally { delete globalThis.window; }
});

test("each V2 visual style has a distinct graphic", () => {
  const sample = { template: "story", background: "minimal", format: "portrait", name: "Author", handle: "", photo: null, headline: "Evidence and clarity", body: "20% example data point\nSecond point\nThird point", closing: "A clear takeaway", source: "Research", label: "SAME LABEL" };
  const styles = ["news", "insights", "data", "trend", "perspective"];
  const images = styles.map(visualStyle => buildCardSvg({ ...sample, visualStyle }).svg);
  assert.equal(new Set(images).size, styles.length);
});

test("trend fallback discloses limited verified evidence without inferring a trend", () => {
  assert.equal(trendSourceFallback("Trend", []), null);
  const single = trendSourceFallback("Trend", [{ title: "One source headline", source: "Publisher" }]);
  assert.equal(single.headline, "One verified report");
  assert.deepEqual(single.points, ["Publisher: One source headline"]);
  assert.match(single.takeaway, /verification/);
  const multi = trendSourceFallback("Trend", [{ title: "A", source: "One" }, { title: "B", source: "Two" }]);
  assert.equal(multi.headline, "Trend");
  assert.deepEqual(multi.points, ["One: A", "Two: B"]);
});

test("multi-source publications retain each selected URL and Workspace identity", () => {
  const result = normalizeHandoff({ ...factual, origin: "workspace", postId: "post-123", sources: [
    { title: "A", publisher: "One", url: source, summary: "first" }, { title: "B", publisher: "Two", url: "https://example.net/story", summary: "second" },
  ] }, "workspace-1");
  assert.equal(result.workspacePostId, "post-123");
  assert.match(publicationText({ ...result, appendSource: true }), /Sources:\nhttps:\/\/example.org\/research\/report\nhttps:\/\/example.net\/story/);
});

test("server publication image validation accepts actual PNG dimensions and rejects invalid images", async () => {
  for (const [width, height] of [[1080, 1080], [1080, 1350], [1200, 628]]) {
    const png = await sharp({ create: { width, height, channels: 3, background: "#123456" } }).png().toBuffer();
    const url = "data:image/png;base64," + png.toString("base64");
    assert.equal(await validatePostCardPng(url, "Test image"), null);
    assert.match(await validatePostCardPng(url, ""), /alternative text/);
  }
  const wrong = await sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } }).png().toBuffer();
  assert.match(await validatePostCardPng("data:image/png;base64," + wrong.toString("base64"), "Test"), /dimensions/);
  assert.match(await validatePostCardPng("data:image/jpeg;base64,YWJj", "Test"), /PNG/);
  assert.match(await validatePostCardPng("data:image/png;base64,YWJj", "Test"), /decoded/);
});
test("optional polishing rejects new or changed numbers and stripped source links", () => {
  const original = "The company reported 12% growth in 2026. See https://example.org/report.";
  assert.equal(preservesPublicationAnchors(original, "In 2026, the company reported 12% growth. https://example.org/report"), true);
  assert.equal(preservesPublicationAnchors(original, "The company reported 13% growth in 2026. https://example.org/report"), false);
  assert.equal(preservesPublicationAnchors(original, "The company reported 12% growth in 2026."), false);
});

test("carousel SVG uses portrait 4:5 pages and escapes authored text", () => {
  const svg = carouselSlideSvg({ id: "slide-1", role: "cover", title: "A & B < C", body: "A readable cover." }, 0, 5);
  assert.match(svg, /width="1080" height="1350" viewBox="0 0 1080 1350"/);
  assert.match(svg, /A &amp; B &lt; C/);
  assert.match(svg, /THE IDEA/);
  assert.match(svg, /1 \/ 5/);
});

test("generated carousel artwork is labeled and must be reviewed before publishing", () => {
  const slide = { id: "slide-art", role: "story", title: "A visual metaphor", body: "A short supported point.", imageUrl: "https://images.example/art.png", imageAltText: "Abstract bridge illustration", illustrationReviewed: false };
  const svg = carouselSlideSvg(slide, 1, 5, { template: "illustrated" });
  assert.match(svg, /ILLUSTRATIVE ART/);
  assert.match(svg, /aria-label="Abstract bridge illustration"/);
  assert.doesNotMatch(carouselSlideSvg({ ...slide, imageUrl: "javascript:alert(1)" }, 1, 5), /javascript:/);
  const carouselDraft = { ...draft, visual: { ...draft.visual, enabled: false }, carousel: { enabled: true, documentTitle: "Artwork checks", template: "illustrated", slides: [
    { id: "cover", role: "cover", title: "Opening", body: "A clear opening." },
    slide,
    { id: "takeaway", role: "takeaway", title: "Takeaway", body: "A grounded ending." },
  ] } };
  assert.ok(publicationIssues(carouselDraft, false).some(issue => issue.includes("Review each generated illustration")));
  assert.deepEqual(publicationIssues({ ...carouselDraft, carousel: { ...carouselDraft.carousel, slides: carouselDraft.carousel.slides.map(item => item.id === slide.id ? { ...item, illustrationReviewed: true } : item) } }, false), []);
});

test("carousel publication checks preserve slide order and prevent text truncation", () => {
  const carouselDraft = { ...draft, visual: { ...draft.visual, enabled: false }, carousel: { enabled: true, documentTitle: "Evidence at work", slides: [
    { id: "cover", role: "cover", title: "Start with the evidence", body: "Separate what is known from what is assumed." },
    { id: "story", role: "story", title: "A useful next step", body: "Explain why the evidence matters to the reader." },
    { id: "takeaway", role: "takeaway", title: "The takeaway", body: "Make the next decision with better context." },
  ] } };
  assert.equal(isSavedDraft(carouselDraft), true);
  assert.deepEqual(publicationIssues(carouselDraft, false), []);
  const long = { ...carouselDraft, carousel: { ...carouselDraft.carousel, slides: carouselDraft.carousel.slides.map((slide, index) => index === 1 ? { ...slide, body: "word ".repeat(60) } : slide) } };
  assert.ok(publicationIssues(long, false).some(issue => issue.includes("45 words")));
});

test("limited source drafts require acknowledgement even without an image", () => {
  const limited = normalizeHandoff({ origin: "idea-radar", headline: "Limited source", linkedinPost: post, sourceUrl: source }, "limited");
  assert.ok(publicationIssues(limited, false).some(issue => issue.includes("source limitations")));
  assert.deepEqual(publicationIssues({ ...limited, evidenceReviewed: true }, false), []);
});

test("artwork reserves space and PDF export refuses an overflowing slide", async () => {
  const slide = { id: "art", role: "story", title: "Check the artwork layout",
    body: "A specific point.", imageUrl: "https://example.com/art.png" };
  const svg = carouselSlideSvg(slide, 1, 3);
  assert.match(svg, /<image[^>]*y="194"[^>]*height="188"/);
  assert.match(svg, /y="490"[^>]*>Check the artwork layout</);
  const carousel = {
    enabled: true, documentTitle: "Layout test",
    slides: [
      { ...slide, role: "cover", title: "Opening" },
      { ...slide, title: "W".repeat(170) },
      { ...slide, role: "takeaway", title: "Closing" },
    ],
  };
  await assert.rejects(renderCarouselPdf(carousel), /Slide 2: shorten the heading/);
});
