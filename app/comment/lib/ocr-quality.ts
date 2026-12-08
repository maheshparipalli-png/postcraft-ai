export type OcrLine = { text: string; confidence: number };
export type OcrPass = { text: string; confidence: number; lines: OcrLine[] };
export type OcrResult = { text: string; confidence: number };

function evaluate(pass: OcrPass) {
  const lines = pass.lines.map(line => ({ ...line, text: line.text.trim() })).filter(line => line.text);
  // A high confidence fragment is not proof that the entire photo was read.
  // Compare the amount of readable content, weighting complete lines over noise.
  const retained = lines.filter(line => line.confidence >= 60 && /[\p{L}\p{N}]{2,}/u.test(line.text));
  const score = retained.reduce((total, line) => {
    const letters = (line.text.match(/[\p{L}\p{N}]/gu) ?? []).length;
    return total + letters * (line.confidence / 100) ** 2;
  }, 0);
  const text = retained.map(line => line.text).join("\n");
  const weight = retained.reduce((total, line) => total + line.text.length, 0);
  const confidence = weight ? Math.round(retained.reduce((total, line) => total + line.confidence * line.text.length, 0) / weight) : 0;
  return { text, confidence, score };
}

export function selectOcrResult(passes: OcrPass[]): OcrResult {
  if (!passes.length) return { text: "", confidence: 0 };
  // Prefer automatic page order unless the alternate reading recovers materially
  // more high-confidence content. This preserves normal multi-column screenshots.
  const primary = evaluate(passes[0]);
  const alternate = passes.slice(1).map(evaluate).sort((a, b) => b.score - a.score)[0];
  const selected = alternate && alternate.score > primary.score * 1.13 ? alternate : primary;
  if (selected.text.length >= 12) return { text: selected.text.slice(0, 12000), confidence: selected.confidence };
  const fallback = [...passes].sort((a, b) => b.confidence - a.confidence)[0];
  // Never label the raw, unverified fallback as high-confidence text.
  return { text: fallback.text.replace(/\r\n/g, "\n").trim().slice(0, 12000), confidence: Math.min(59, Math.round(fallback.confidence)) };
}
