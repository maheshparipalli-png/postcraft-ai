export const cardFormats = {
  square: { label: "Square", width: 1080, height: 1080, ratio: "1:1" },
  portrait: { label: "Portrait", width: 1080, height: 1350, ratio: "4:5" },
  landscape: { label: "Landscape", width: 1200, height: 628, ratio: "1.91:1" },
} as const;

export type CardFormat = keyof typeof cardFormats;
type Measure = (text: string, size: number, weight: number) => number;
type CardInput = {
  template: string; background: string; format: CardFormat; name: string; handle: string;
  headline: string; body: string; closing: string; source: string; photo: string | null;
  label?: string;
  visualStyle?:
    | "news"
    | "insights"
    | "data"
    | "trend"
    | "perspective"
    | "headline"
    | "infographic"
    | "stat"
    | "comparison"
    | "timeline"
    | "process"
    | "before_after";
};

const escapeXml = (text: string) => text.replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[c]!));

const estimate: Measure = (text, size, weight) =>
  Array.from(text).reduce((sum, c) => sum + (/^[ilI.,' ]$/.test(c) ? .32 : /^[MW@]$/.test(c) ? .94 : /[^\x00-\x7F]/.test(c) ? 1 : .62), 0) * size * (weight >= 600 ? 1.05 : 1);

export function browserMeasure(): Measure {
  const context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  return context ? (text, size, weight) => {
    context.font = `${weight} ${size}px Arial`;
    return context.measureText(text).width;
  } : estimate;
}

function wrap(text: string, width: number, size: number, weight: number, measure: Measure) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? line + " " + word : word;
    if (measure(candidate, size, weight) <= width) { line = candidate; continue; }
    if (line) { lines.push(line); line = ""; }
    for (const char of Array.from(word)) {
      if (line && measure(line + char, size, weight) > width) { lines.push(line); line = ""; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function fitCardText(text: string, width: number, maxLines: number, preferred: number, minimum: number, weight: number, measure: Measure = estimate) {
  for (let size = preferred; size >= minimum; size--) {
    const lines = wrap(text, width, size, weight, measure);
    if (lines.length <= maxLines) return { lines, size, clipped: false };
  }
  const lines = wrap(text, width, minimum, weight, measure).slice(0, maxLines);
  let end = lines.pop() || "";
  while (end && measure(end + "…", minimum, weight) > width) end = Array.from(end).slice(0, -1).join("");
  return { lines: [...lines, end.trimEnd() + "…"], size: minimum, clipped: true };
}

const palettes: Record<string, [string, string, string, string, string]> = {
  gradient: ["#f7e0d5", "#c9d8ff", "#17172b", "#4e4a65", "#7256b5"],
  dark: ["#17191e", "#252934", "#ffffff", "#c1c9d8", "#edbd73"],
  photo: ["#e2edf0", "#c5dce1", "#1a3037", "#43616b", "#476c78"],
  minimal: ["#f7f5ef", "#f7f5ef", "#25231e", "#625e54", "#a2824f"],
  abstract: ["#e9edf4", "#d7deea", "#20293b", "#4a586c", "#697caa"],
  ink: ["#f4e9dc", "#e4d6c1", "#232936", "#5d5145", "#a36d27"],
  nature: ["#f2f0e7", "#d5dfc9", "#263b2b", "#4e634a", "#718c58"],
};

export function buildCardSvg(input: CardInput, measure: Measure = estimate) {
  const { width, height } = cardFormats[input.format];
  const landscape = input.format === "landscape";
  const portrait = input.format === "portrait";
  const [base, shade, color, muted, accent] = palettes[input.background] || palettes.minimal;
  const pad = landscape ? 52 : 70;
  const usable = width - 2 * pad;
  const headerY = landscape ? 47 : 60;
  const avatarSize = landscape ? 60 : 84;
  const headerX = pad + avatarSize + 20;
  const footerY = height - (landscape ? 38 : 54);
  const contentTop = landscape ? 166 : 250;
  const bottom = footerY - (landscape ? 42 : 66);
  let clipped = false;
  const fit = (text: string, w: number, lines: number, preferred: number, min: number, weight: number) => {
    const result = fitCardText(text, w, lines, preferred, min, weight, measure);
    clipped ||= result.clipped;
    return result;
  };
  const text = (value: string, x: number, y: number, size: number, weight: number, fill = color, anchor = "start") =>
    `<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
  const draw = (f: ReturnType<typeof fit>, x: number, top: number, weight: number, fill = color, spacing = 1.23) =>
    f.lines.map((line, i) => text(line, x, top + f.size + i * f.size * spacing, f.size, weight, fill)).join("");
  const blockHeight = (f: ReturnType<typeof fit>, spacing = 1.23) => f.lines.length * f.size * spacing;
  const name = fit(input.name, width - headerX - pad, 1, landscape ? 26 : 32, 20, 700);
  const handle = fit(input.handle, width - headerX - pad, 1, landscape ? 19 : 23, 16, 400);
  const source = fit(input.source, usable, 1, landscape ? 18 : 22, 16, 400);
  const avatar = input.photo
    ? `<image href="${escapeXml(input.photo)}" x="${pad}" y="${headerY}" width="${avatarSize}" height="${avatarSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatar)"/>`
    : `<circle cx="${pad + avatarSize/2}" cy="${headerY + avatarSize/2}" r="${avatarSize/2}" fill="${color}"/>${text(Array.from(input.name.trim())[0]?.toUpperCase() || "P", pad + avatarSize/2, headerY + avatarSize*.66, avatarSize*.43, 700, base, "middle")}`;
  const title = input.headline || "Your PostCard headline";
  let bodyMarkup = "";
  if (input.template === "quote") {
    const quote = fit(title, usable, landscape ? 4 : portrait ? 8 : 6, landscape ? 50 : 68, landscape ? 34 : 40, 600);
    const attribution = fit(input.body, usable, landscape ? 2 : 3, landscape ? 28 : 32, 24, 400);
    const total = blockHeight(quote) + (attribution.lines.length ? 26 + blockHeight(attribution) : 0);
    const top = contentTop + Math.max(0, (bottom - contentTop - total) / 2);
    if (input.visualStyle === "headline") {
      bodyMarkup = quote.lines.map((line, i) => text(line, width / 2, top + quote.size + i * quote.size * 1.23, quote.size, 600, color, "middle")).join("");
    } else bodyMarkup = draw(quote, pad, top, 600) + draw(attribution, pad, top + blockHeight(quote) + 26, 400, muted);
  } else {
    const story = input.template === "story";
    const points = story ? input.body.split(/\n+/).map(s => s.trim()).filter(Boolean) : [input.body];
    const multiple = points.length > 1;
    const titleWidth = landscape ? 430 : usable;
    const detailX = landscape ? pad + 475 : pad;
    const detailWidth = landscape ? width - detailX - pad : usable;
    const titleFit = fit(title, titleWidth, landscape ? 5 : 3, landscape ? 49 : portrait ? 66 : 58, landscape ? 34 : 38, 700);
    const detailTop = landscape ? contentTop : contentTop + blockHeight(titleFit) + 27;
    const closingFit = fit(input.closing, detailWidth, landscape ? 2 : 3, landscape ? 27 : portrait ? 40 : 35, landscape ? 22 : 27, 700);
    const closingHeight = closingFit.lines.length ? blockHeight(closingFit) + 36 : 0;
    const available = Math.max(0, bottom - detailTop - closingHeight);
    const bodySize = landscape ? 29 : portrait ? 40 : 35;
    const minSize = landscape ? 23 : 26;
    const shown = points.slice(0, multiple ? 3 : 1);
    clipped ||= shown.length < points.length;
    const pointBudget = (available - Math.max(0, shown.length - 1)*12) / Math.max(1, shown.length);
    const numbered = ["insights", "timeline", "process", "infographic"].includes(input.visualStyle || "");
    const markerWidth = multiple ? numbered ? 64 : 32 : 0;
    const isStat = input.visualStyle === "data" || input.visualStyle === "stat";
    const isComparison = input.visualStyle === "comparison" || input.visualStyle === "before_after";
    const pointWeight = (index: number) => (isStat && index === 0) || (isComparison && index === 1) ? 700 : 400;
    const pointFits = shown.map((point, index) => {
      const w = detailWidth - markerWidth;
      for (let size = bodySize; size >= minSize; size--) {
        const lines = Math.max(1, Math.min(multiple ? 4 : 12, Math.floor(pointBudget / (size * 1.23))));
        const attempt = fitCardText(point, w, lines, size, size, pointWeight(index), measure);
        if (!attempt.clipped) return attempt;
      }
      return fit(point, w, Math.max(1, Math.min(multiple ? 4 : 12, Math.floor(pointBudget / (minSize * 1.23)))), minSize, minSize, pointWeight(index));
    });
    const spare = Math.max(0, available - pointFits.reduce((total, item) => total + blockHeight(item), 0) - Math.max(0, pointFits.length - 1) * 12);
    const extraGap = landscape ? 0 : Math.min(portrait ? 48 : 22, spare / (pointFits.length + 2));
    let cursor = detailTop + extraGap;
    bodyMarkup = draw(titleFit, pad, contentTop, 700);
    for (const [index, item] of pointFits.entries()) {
      const markerY = cursor + item.size*.70;
      const itemHeight = blockHeight(item);
      if (isComparison && multiple) {
        const isAfter = input.visualStyle === "before_after" && index > 0;
        bodyMarkup += `<rect x="${detailX - 10}" y="${cursor - 6}" width="${detailWidth + 16}" height="${itemHeight + 10}" rx="12" fill="${isAfter || index % 2 === 1 ? accent : muted}" opacity="${isAfter ? ".16" : ".09"}"/>`;
      }
      if (multiple) {
        if (input.visualStyle === "timeline" || input.visualStyle === "infographic") {
          if (index < pointFits.length - 1) {
            bodyMarkup += `<line x1="${detailX + 16}" y1="${markerY + 14}" x2="${detailX + 16}" y2="${cursor + itemHeight + 12 + extraGap}" stroke="${accent}" stroke-width="3" opacity=".35"/>`;
          }
          bodyMarkup += `<circle cx="${detailX + 16}" cy="${markerY - 2}" r="16" fill="${accent}"/>${text(String(index + 1), detailX + 16, markerY + 5, 16, 700, base, "middle")}`;
        } else if (input.visualStyle === "process") {
          bodyMarkup += `<rect x="${detailX}" y="${markerY - 17}" width="44" height="28" rx="14" fill="${accent}"/>${text(String(index + 1).padStart(2, "0"), detailX + 22, markerY + 3, 15, 700, base, "middle")}`;
        } else if (numbered) bodyMarkup += text(String(index+1).padStart(2,"0"), detailX, markerY + 4, 19, 700, muted);
        else if (input.visualStyle === "news") bodyMarkup += `<rect x="${detailX}" y="${markerY-3}" width="13" height="6" rx="2" fill="${accent}"/>`;
        else if (input.visualStyle === "trend") bodyMarkup += `<path d="M${detailX} ${markerY+6}l7 -9 6 4 8 -10" stroke="${accent}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
        else if (input.visualStyle === "perspective") bodyMarkup += `<rect x="${detailX}" y="${cursor+2}" height="${item.size}" width="5" rx="2" fill="${accent}"/>`;
        else if (isStat && index === 0) bodyMarkup += `<rect x="${detailX-12}" y="${cursor-7}" width="${detailWidth+12}" height="${itemHeight+12}" rx="8" fill="${accent}" opacity=".13"/>`;
        else bodyMarkup += `<circle cx="${detailX + 7}" cy="${markerY}" r="5" fill="${accent}"/>`;
      }
      bodyMarkup += draw(item, detailX + markerWidth, cursor, pointWeight(index));
      cursor += itemHeight + 12 + extraGap;
    }
    if (closingFit.lines.length) {
      const closingTop = Math.min(bottom - blockHeight(closingFit), cursor + 20 + extraGap);
      bodyMarkup += `<rect x="${detailX}" y="${closingTop - 14}" width="64" height="4" rx="2" fill="${accent}"/>` + draw(closingFit, detailX, closingTop, 700);
    }
  }
  const labels: Record<string, string> = { quote: "QUOTE", story: "A SHORT STORY", success: "A SUCCESS STORY", person: "PERSON OF THE DAY", history: "A MOMENT IN HISTORY", thought: "THOUGHT EXPERIMENT" };
  const styleLabels: Record<string, string> = {
    infographic: "INFOGRAPHIC",
    stat: "KEY METRIC",
    comparison: "COMPARISON",
    timeline: "TIMELINE",
    process: "PROCESS FRAMEWORK",
    before_after: "BEFORE & AFTER",
  };
  const resolvedLabel = input.label || (input.visualStyle && styleLabels[input.visualStyle]) || labels[input.template] || "POSTCARD";
  // Keep the established background personalities while using subtle motifs so
  // text remains legible over the entire canvas, not only in one quadrant.
  const motifs: Record<string, string> = {
    gradient: `<path d="M0 870 Q260 650 570 810 T1080 730 V1080 H0Z" fill="${accent}" opacity=".07"/>`,
    photo: `<circle cx="885" cy="300" r="100" fill="#f1c982" opacity=".26"/><path d="M0 850L230 620 450 810 710 510 1080 850V1080H0Z" fill="${accent}" opacity=".10"/><path d="M0 960L320 730 560 930 810 740 1080 940V1080H0Z" fill="${accent}" opacity=".08"/>`,
    abstract: `<path d="M-50 680Q300 380 630 710T1130 610V1080H-50Z" fill="${accent}" opacity=".08"/>`,
    ink: `<path d="M1040 -40Q680 310 930 570T820 1120" fill="none" stroke="${accent}" stroke-width="28" opacity=".14"/><path d="M1080 -40Q740 310 985 570T880 1120" fill="none" stroke="${accent}" stroke-width="4" opacity=".25"/>`,
    nature: `<path d="M1015 580Q740 680 780 965Q1010 940 1015 580Z" fill="${accent}" opacity=".11"/><path d="M1030 640Q870 800 790 1020" fill="none" stroke="${accent}" stroke-width="8" opacity=".16"/>`,
  };
  const decoration = motifs[input.background] || "";
  return { clipped, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${base}"/><stop offset="1" stop-color="${shade}"/></linearGradient><clipPath id="avatar"><circle cx="${pad + avatarSize/2}" cy="${headerY + avatarSize/2}" r="${avatarSize/2}"/></clipPath></defs>
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <circle cx="${width}" cy="0" r="${landscape ? 240 : 370}" fill="${accent}" opacity=".08"/>
    <g transform="scale(${width/1080} ${height/1080})">${decoration}</g>
    <rect x="${pad}" y="${landscape ? 126 : 188}" width="58" height="5" rx="2" fill="${accent}"/>
    ${text(resolvedLabel, pad + 76, landscape ? 135 : 198, landscape ? 17 : 20, 700, muted)}
    ${avatar}${draw(name, headerX, headerY + 2, 700)}${draw(handle, headerX, headerY + name.size + 12, 400, muted)}
    ${bodyMarkup}
    <line x1="${pad}" y1="${footerY - 28}" x2="${width-pad}" y2="${footerY - 28}" stroke="${accent}" opacity=".4"/>
    ${text(source.lines[0] || "", pad, footerY, source.size, 400, muted)}
    </svg>` };
}
