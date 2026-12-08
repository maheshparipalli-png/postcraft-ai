import { PDFDocument } from "pdf-lib";
import type { CarouselDocument, CarouselSlide } from "./composer";

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
function wrap(value: string, max: number, maxLines: number) {
  const words = value.trim().split(/\s+/).filter(Boolean), lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (next.length > max && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) lines.length = maxLines;
  if (words.join(" ").length > lines.join(" ").length && lines.length) lines[lines.length - 1] = lines.at(-1)!.replace(/[. …]*$/, "") + "…";
  return lines;
}

export function carouselSlideSvg(slide: CarouselSlide, index: number, total: number, theme: { template?: string; accentColor?: string; imageDataUrl?: string } = {}) {
  const cover = slide.role === "cover", takeaway = slide.role === "takeaway";
  const template = theme.template || "editorial";
  const accentColor = /^#[0-9a-f]{6}$/i.test(theme.accentColor || "") ? theme.accentColor! : "#175c49";
  const bg = template === "illustrated" ? (cover ? "#203a56" : takeaway ? "#e6f2f5" : "#f3f7f5") : template === "infographic" ? (cover ? "#123c32" : takeaway ? "#e5efe8" : "#f4f6f1") : (cover ? "#153d35" : takeaway ? "#e5eee8" : "#f7f6f0");
  const fg = cover ? "#ffffff" : "#202923";
  const accent = cover ? "#bfe2ce" : accentColor;
  const titleLines = wrap(slide.title, cover ? 22 : 29, cover ? 4 : 3);
  const bodyLines = wrap(slide.body, 42, 7);
  const titleSize = cover ? 76 : 62;
  const titleStart = cover ? 390 : 330;
  const bodyStart = titleStart + titleLines.length * (titleSize + 18) + 45;
  const titleSvg = titleLines.map((line, i) => `<text x="96" y="${titleStart + i * (titleSize + 18)}" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="700" fill="${fg}">${escapeXml(line)}</text>`).join("");
  const bodySvg = bodyLines.map((line, i) => `<text x="100" y="${bodyStart + i * 51}" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="${cover ? "#e8f1eb" : "#46534a"}">${escapeXml(line)}</text>`).join("");
  const illustration = template === "illustrated" ? `<g opacity=".95"><circle cx="850" cy="250" r="64" fill="#f2be72"/><path d="M760 300 Q810 240 860 300 T960 300" fill="none" stroke="#78a6aa" stroke-width="24" stroke-linecap="round"/><circle cx="980" cy="210" r="18" fill="#b8d4c7"/></g>` : "";
  const infographic = template === "infographic" ? `<rect x="72" y="275" width="14" height="690" rx="7" fill="${accentColor}" opacity=".16"/><circle cx="79" cy="330" r="18" fill="${accentColor}"/><rect x="130" y="${bodyStart - 40}" width="850" height="${Math.max(130, bodyLines.length * 54 + 46)}" rx="24" fill="#ffffff" opacity=".7"/>` : "";
  const illustratedFrame = "";
  const roleLabel = slide.role === "cover" ? "THE IDEA" : slide.role === "takeaway" ? "TAKEAWAY" : slide.role === "story" ? "THE STORY" : "KEY INSIGHT";
  const barWidth = Math.round(888 * ((index + 1) / total));
  const rawImage = theme.imageDataUrl || slide.imageUrl || "";
  const safeImage = /^https:\/\//i.test(rawImage) || /^data:image\/(?:png|jpeg|webp);base64,/i.test(rawImage) ? escapeXml(rawImage) : "";
  const generatedArtwork = safeImage ? `<rect x="96" y="194" width="888" height="188" rx="24" fill="#102319"/><image href="${safeImage}" x="96" y="194" width="888" height="188" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escapeXml(slide.imageAltText || "Illustrative editorial artwork")}"/><rect x="112" y="338" width="220" height="28" rx="14" fill="#102319" opacity=".82"/><text x="126" y="358" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" letter-spacing="1.5" fill="#ffffff">ILLUSTRATIVE ART</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="${bg}"/>${illustratedFrame}${illustration}${infographic}<circle cx="1015" cy="110" r="175" fill="${accent}" opacity=".09"/><rect x="96" y="104" width="60" height="8" rx="4" fill="${accent}"/><text x="96" y="166" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="700" letter-spacing="4" fill="${template === "illustrated" && cover ? "#ffffff" : accent}">${roleLabel}</text>${generatedArtwork}${titleSvg}${bodySvg}<rect x="96" y="1192" width="888" height="5" rx="2.5" fill="${cover ? "#ffffff" : "#d7ded8"}" opacity=".35"/><rect x="96" y="1192" width="${barWidth}" height="5" rx="2.5" fill="${accent}"/><text x="96" y="1250" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="${cover ? "#dce9e0" : "#657269"}">POSTCRAFT</text><text x="984" y="1250" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="${cover ? "#dce9e0" : "#657269"}">${index + 1} / ${total}</text></svg>`;
}

async function imageAsDataUrl(url: string) {
  if (!/^https:\/\//i.test(url)) throw new Error("Carousel artwork must use a secure image URL.");
  const response = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error("Could not load generated artwork for PDF export.");
  const blob = await response.blob();
  if (!/^image\/(?:png|jpeg|webp)$/.test(blob.type) || blob.size > 5 * 1024 * 1024) throw new Error("Artwork must be a PNG, JPEG, or WebP under 5 MB.");
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not prepare artwork for the PDF."));
    reader.onerror = () => reject(new Error("Could not prepare artwork for the PDF."));
    reader.readAsDataURL(blob);
  });
}

function svgToPng(svg: string) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1350;
        const context = canvas.getContext("2d"); if (!context) throw new Error("Canvas rendering is unavailable.");
        context.fillStyle = "#f7f6f0"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, 1080, 1350);
        const base64 = canvas.toDataURL("image/png").split(",")[1];
        resolve(Uint8Array.from(atob(base64), character => character.charCodeAt(0)));
      } catch (error) { reject(error); }
      finally { URL.revokeObjectURL(url); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not render a carousel slide.")); };
    image.src = url;
  });
}

export async function renderCarouselPdf(carousel: CarouselDocument) {
  if (!carousel.enabled || carousel.slides.length < 3 || carousel.slides.length > 20) throw new Error("A carousel needs between 3 and 20 slides.");
  const pdf = await PDFDocument.create();
  pdf.setTitle(carousel.documentTitle.slice(0, 200));
  pdf.setProducer("PostCraft LinkedIn Carousel");
  for (const [index, slide] of carousel.slides.entries()) {
    const imageDataUrl = slide.imageUrl ? await imageAsDataUrl(slide.imageUrl) : undefined;
    const png = await svgToPng(carouselSlideSvg(slide, index, carousel.slides.length, { template: carousel.template, accentColor: carousel.accentColor, imageDataUrl }));
    const image = await pdf.embedPng(png);
    const page = pdf.addPage([612, 765]);
    page.drawImage(image, { x: 0, y: 0, width: 612, height: 765 });
  }
  const bytes = await pdf.save();
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: "application/pdf" });
}
