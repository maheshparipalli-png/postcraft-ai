import type { CarouselDocument, CarouselSlide } from "./composer.ts";

export const carouselContentWidth = 888;
const contentBottom = 1128;
let measurement: CanvasRenderingContext2D | null | undefined;

function wrap(text: string, size: number, weight: number, fallbackChars: number) {
  if (measurement === undefined && typeof document !== "undefined") {
    measurement = document.createElement("canvas").getContext("2d");
  }
  const context = measurement;
  if (context) context.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
  const fits = (line: string) => context
    ? context.measureText(line).width <= carouselContentWidth
    : line.length <= fallbackChars;
  const lines: string[] = [];
  let line = "";
  let tooWide = false;
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (!fits(word)) tooWide = true;
    const next = line ? `${line} ${word}` : word;
    if (line && !fits(next)) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return { lines, tooWide };
}

export function carouselSlideLayout(slide: CarouselSlide, hasArtwork = Boolean(slide.imageUrl)) {
  const cover = slide.role === "cover";
  const compact = slide.compactLayout === true;
  const titleSize = compact ? 52 : cover ? 76 : 62;
  const bodySize = compact ? 30 : 34;
  const titleStep = titleSize + 18;
  const bodyStep = bodySize + 17;
  // Artwork occupies y=194 through y=382. Leave room for the title ascenders.
  const titleStart = hasArtwork ? 490 : cover ? 390 : 330;
  const title = wrap(slide.title, titleSize, 700, compact ? 35 : cover ? 22 : 29);
  const body = wrap(slide.body, bodySize, 400, compact ? 49 : 42);
  const maxTitleLines = compact || cover ? 4 : 3;
  const titleLines = title.lines.slice(0, maxTitleLines);
  const bodyStart = titleStart + Math.max(0, titleLines.length - 1) * titleStep + bodySize + 46;
  const maxBodyLines = Math.max(0, Math.floor((contentBottom - bodyStart) / bodyStep) + 1);
  return {
    titleSize, bodySize, titleStep, bodyStep, titleStart, bodyStart,
    titleLines,
    bodyLines: body.lines.slice(0, maxBodyLines),
    headingOverflow: title.tooWide || title.lines.length > maxTitleLines,
    bodyOverflow: body.tooWide || body.lines.length > maxBodyLines,
  };
}

export function carouselLayoutIssues(carousel: CarouselDocument) {
  return carousel.slides.flatMap((slide, index) => {
    const fit = carouselSlideLayout(slide);
    return [
      ...(fit.headingOverflow ? [{ index, field: "title" as const, message: `Slide ${index + 1}: shorten the heading or use the compact layout.` }] : []),
      ...(fit.bodyOverflow ? [{ index, field: "body" as const, message: `Slide ${index + 1}: shorten the copy or use the compact layout.` }] : []),
    ];
  });
}
