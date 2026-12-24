export const categories =
  "Leadership|Business|Technology|Workplace|Career|Productivity|Entrepreneurship|Social observations|Life lessons|Uncomfortable truths|Contrarian opinions|Workplace etiquette|One-line wisdom|Provocative statements".split(
    "|",
  );
export const tones =
  "Bold|Thought-provoking|Professional|Contrarian|Direct|Conversational|Analytical|Humorous|Inspirational".split(
    "|",
  );
export const dimensions =
  "Clarity|Originality|Relevance|Emotional impact|Professional suitability|Memorability|Discussion potential".split(
    "|",
  );
export type Source = {
  title: string;
  url: string;
  description: string;
  type: string;
  date?: string;
};
export const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function similar(a: string, b: string) {
  const words = new Set(key(a).split(" ")),
    other = new Set(key(b).split(" "));
  return (
    key(a) === key(b) ||
    [...words].filter((w) => other.has(w)).length /
      Math.max(words.size, other.size) >
      0.72 ||
    key(a)
      .split(" ")
      .some(
        (_, i, x) =>
          i + 5 <= x.length && key(b).includes(x.slice(i, i + 5).join(" ")),
      )
  );
}
export function fresh(s: Source, hours: number, now = Date.now()) {
  const age = now - Date.parse(s.date || "");
  return s.type === "Evergreen" || (age >= 0 && age <= hours * 3600000);
}
export function validate(
  raw: string,
  sources: Source[],
  previous: string[],
  category: string,
  tone: string,
  discover: boolean,
) {
  const rows = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  if (!Array.isArray(rows)) throw Error("Invalid output");
  const used = new Set<number>(),
    seen = [...previous],
    results = [];
  for (const row of rows.slice(0, 24)) {
    const source = sources[row?.index],
      text = row?.text,
      s = row?.scores;
    if (
      !source ||
      !Number.isInteger(row.index) ||
      (discover && used.has(row.index)) ||
      typeof text !== "string" ||
      text.length < 16 ||
      text.length > 190 ||
      !key(text) ||
      /believe in yourself|never give up|agree\?|success is a journey|\d+%|[“”"]|—\s*[A-Z]|click here|you won't believe/i.test(
        text,
      )
    )
      continue;
    if (
      ![row.topic, row.insight, row.perspective].every(
        (x) => typeof x === "string" && x.trim() && x.length < 500,
      ) ||
      !Array.isArray(s) ||
      s.length !== 7 ||
      s.some((x) => !Number.isInteger(x) || x < 60 || x > 100) ||
      s[1] < 75 ||
      s[2] < 75 ||
      row.safe !== true
    )
      continue;
    if (
      [source.title, source.description, ...seen].some((x) => similar(text, x))
    )
      continue;
    seen.push(text);
    used.add(row.index);
    results.push({
      text,
      source,
      topic: row.topic,
      insight: row.insight,
      perspective: row.perspective,
      scores: s,
      score: Math.round(s.reduce((a, b) => a + b, 0) / 7),
      category:
        discover && categories.includes(row.category) ? row.category : category,
      tone,
    });
    if (results.length === (discover ? 20 : 10)) break;
  }
  return results;
}
export function inspiration(url: string, body: string) {
  if (
    url &&
    !/^https:\/\/([a-z]+\.)?linkedin\.com\/(posts|feed\/update)\//i.test(url)
  )
    throw Error("Enter a LinkedIn post URL.");
  if (!body.trim() || /^https?:\/\/\S+$/.test(body.trim()))
    throw Error("URL retrieval unavailable. Paste the post text.");
  return {
    title: "LinkedIn inspiration",
    type: "LinkedIn",
    description: body,
    url,
  };
}
