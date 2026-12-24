export const templates = [
  ["Minimal Editorial", "#fcf6e6", "#191915", "#ffdf54", "Georgia"],
  ["Bold Typography", "#171624", "#ffffff", "#ff7454", "Arial"],
  ["Bold Light", "#ffffff", "#182030", "#ff966c", "Arial"],
  ["Modern Minimal", "#d9efe9", "#123f39", "#96dec7", "Arial"],
  ["Magazine Editorial", "#efdcd3", "#482331", "#ffbb95", "Times New Roman"],
  ["Corporate Professional", "#e3eafb", "#132b56", "#afc6fe", "Arial"],
];
export function design(text: string, i = 0) {
  const [name, bg, ink, marker, font] = templates[i];
  return {
    name,
    bg,
    ink,
    marker,
    font,
    text,
    size: 108,
    spacing: 1.13,
    margin: 100,
    align: i === 3 ? "center" : "left",
    ratio: "1080×1350",
    highlight: true,
    phrase: text.split(/\s+/).sort((a, b) => b.length - a.length)[0] || "",
  };
}
export type Design = ReturnType<typeof design>;
function luminance(c: string) {
  return [0.2126, 0.7152, 0.0722].reduce((n, k, i) => {
    const v = parseInt(c.slice(i * 2 + 1, i * 2 + 3), 16) / 255;
    return n + k * (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0.05);
}
export function draw(canvas: HTMLCanvasElement, d: Design) {
  const [w, h] = d.ratio.split("×").map(Number);
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!,
    m = d.margin,
    width = w - 2 * m;
  c.fillStyle = d.bg;
  c.fillRect(0, 0, w, h);
  if (!d.text.trim()) return "Enter a statement.";
  const magazine = d.name.startsWith("Magazine"),
    bold = d.name.startsWith("Bold");
  if (magazine) {
    c.fillStyle = "#00000009";
    for (let i = 0; i < 30000; i++)
      c.fillRect((i * 103) % w, (i * i * 73 + i) % h, 1, 1);
  }
  if (magazine || d.name.startsWith("Corporate")) {
    c.fillStyle = d.ink;
    c.fillRect(m, m, magazine ? width : 115, magazine ? 3 : 14);
  }
  const contrast = luminance(d.bg) / luminance(d.ink);
  if (Math.max(contrast, 1 / contrast) < 4.5) return "Increase text contrast.";
  const words = d.text.trim().split(/\s+/),
    phrase = d.phrase.trim().split(/\s+/);
  const start = words.findIndex((_, i) =>
    phrase.every((p, j) => p.toLowerCase() === words[i + j]?.toLowerCase()),
  );
  for (let size = d.size; size >= 48; size -= 2) {
    c.font =
      (bold
        ? "900 "
        : magazine
          ? "italic "
          : d.font === "Arial"
            ? "600 "
            : "") +
      size +
      'px "' +
      d.font +
      '", ' +
      (d.font === "Arial" ? "sans-serif" : "serif");
    const space = c.measureText(" ").width,
      step = size * d.spacing;
    const lines = [{ width: 0, items: [] as number[] }];
    for (const [i, word] of words.entries()) {
      const length = c.measureText(word).width;
      let line = lines[lines.length - 1];
      if (line.width && line.width + space + length > width) {
        line = { width: 0, items: [] };
        lines.push(line);
      }
      line.width += length + (line.width ? space : 0);
      line.items.push(i);
    }
    if (
      lines.length * step > h - 2 * m - 42 ||
      lines.some((l) => l.width > width)
    )
      continue;
    lines.forEach((line, j) => {
      let x =
        m +
        (width - line.width) *
          (d.align === "center" ? 0.5 : d.align === "right" ? 1 : 0);
      const y =
        (h - lines.length * step) / 2 + step * (j + 0.5) + size * 0.33 + 15;
      for (const i of line.items) {
        const length = c.measureText(words[i]).width;
        c.fillStyle = d.ink;
        if (
          d.highlight &&
          start >= 0 &&
          i >= start &&
          i < start + phrase.length
        ) {
          c.fillStyle = d.marker;
          c.save();
          c.translate(x, y);
          c.rotate(-0.012);
          c.fillRect(-5, -size * 0.79, length + 10, size);
          c.restore();
          c.fillStyle = luminance(d.marker) > 0.18 ? "#000000" : "#ffffff";
        }
        c.fillText(words[i], x, y);
        x += length + space;
      }
    });
    return "";
  }
  return "Shorten the statement or reduce margins to fit.";
}
