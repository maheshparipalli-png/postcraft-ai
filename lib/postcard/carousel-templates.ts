import type { CarouselFormat, CarouselTemplate } from "./composer.ts";

export const carouselFormats: { id: CarouselFormat; title: string; summary: string; slideMap: string }[] = [
  { id: "explainer", title: "Explainer / framework", summary: "Teach a model, process, or practical idea.", slideMap: "Promise → context → steps → application → takeaway" },
  { id: "news-insight", title: "News → business insight", summary: "Turn a verified development into a relevant professional lesson.", slideMap: "What happened → evidence → implications → takeaway" },
  { id: "short-story", title: "Short story", summary: "Tell a source-grounded story with a clear turning point and lesson.", slideMap: "Setup → challenge → action → outcome → lesson" },
];

export const carouselTemplates: { id: CarouselTemplate; title: string; summary: string; swatches: string[]; suitable: string }[] = [
  { id: "editorial", title: "Editorial", summary: "Typography-led, restrained, and professional.", swatches: ["#153d35", "#f7f6f0", "#bfe2ce"], suitable: "Frameworks and business commentary" },
  { id: "infographic", title: "Infographic", summary: "Numbered steps, clear visual grouping, and a stronger data feel.", swatches: ["#123c32", "#f4f6f1", "#175c49"], suitable: "Processes, comparisons, and supported statistics" },
  { id: "illustrated", title: "Illustrated story", summary: "Soft color fields and abstract picture-book motifs.", swatches: ["#203a56", "#e6f2f5", "#f2be72"], suitable: "Narratives and human-centered lessons" },
];

export const carouselAccentColors = ["#175c49", "#2456a6", "#7e3f98", "#a94b30", "#1d6e78", "#30343b"];
