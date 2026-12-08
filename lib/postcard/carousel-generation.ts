import type { CarouselSlide } from "./composer.ts";

export type CarouselGeneration = { documentTitle: string; slides: CarouselSlide[] };

export function validateCarouselGeneration(value: unknown, createId: () => string): CarouselGeneration | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const generated = value as Record<string, unknown>;
  if (typeof generated.documentTitle !== "string" || !generated.documentTitle.trim() || !Array.isArray(generated.slides) || generated.slides.length !== 6) return null;
  const slides = generated.slides.map((entry): CarouselSlide | null => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const slide = entry as Record<string, unknown>;
    if (!(slide.role === "cover" || slide.role === "story" || slide.role === "insight" || slide.role === "takeaway")) return null;
    if (typeof slide.title !== "string" || !slide.title.trim() || typeof slide.body !== "string" || !slide.body.trim()) return null;
    return { id: createId(), role: slide.role, title: slide.title.trim().slice(0, 180), body: slide.body.trim().slice(0, 800) };
  });
  if (slides.some(slide => slide === null)) return null;
  const completeSlides = slides as CarouselSlide[];
  if (completeSlides[0].role !== "cover" || completeSlides.at(-1)?.role !== "takeaway") return null;
  return { documentTitle: generated.documentTitle.trim().slice(0, 160), slides: completeSlides };
}
