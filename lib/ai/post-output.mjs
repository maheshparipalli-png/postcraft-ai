function parseStrictJsonObject(text) {
  const candidates = [
    text.trim(),
    text.trim().replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim(),
  ];
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // Try the next strict candidate.
    }
  }
  return null;
}

export function extractFinishedPost(raw) {
  let parsed = parseStrictJsonObject(raw);
  // Gateways sometimes prepend a short status line or wrap the JSON in prose.
  // Recover one balanced JSON object, but only accept a recognized post field.
  if (!parsed) {
    const start = raw.indexOf("{");
    if (start >= 0) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let index = start; index < raw.length; index += 1) {
        const char = raw[index];
        if (inString) {
          if (escaped) escaped = false;
          else if (char === "\\") escaped = true;
          else if (char === "\"") inString = false;
          continue;
        }
        if (char === "\"") inString = true;
        else if (char === "{") depth += 1;
        else if (char === "}") {
          depth -= 1;
          if (depth === 0) {
            parsed = parseStrictJsonObject(raw.slice(start, index + 1));
            break;
          }
        }
      }
    }
  }
  const structuredKeys = ["post", "linkedin_post", "linkedinPost", "content", "text", "output"];
  for (const key of structuredKeys) {
    const value = parsed?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }

  // Some OpenAI-compatible model gateways return a nearly valid JSON envelope
  // (for example, a trailing comma or a short preamble). Recover only a quoted
  // value under an explicitly supported post key; never scrape arbitrary prose.
  const fieldPattern = /["'](post|linkedin_post|linkedinPost|content|text|output)["']\s*:\s*("(?:\\.|[^"\\])*")/i;
  const fieldMatch = raw.match(fieldPattern);
  if (fieldMatch?.[2]) {
    try {
      const recovered = JSON.parse(fieldMatch[2]);
      if (typeof recovered === "string" && recovered.trim()) return recovered.trim();
    } catch {
      // Malformed string values remain rejected.
    }
  }

  const candidate = raw.trim()
    .replace(/^\s*```(?:text|markdown)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .replace(/^\s*(?:LinkedIn post|Post)\s*:\s*/i, "")
    .trim();
  if (!candidate || candidate.startsWith("{") || candidate.startsWith("[") || candidate.length > 10000) return "";
  if (/^(?:here(?:'s| is)|linkedin post:|draft:|post:)/i.test(candidate)) return "";
  const wordCount = candidate.split(/\s+/).filter(Boolean).length;
  // Accept bounded long-form provider output here; the editorial pipeline applies
  // sentence-safe compaction and then runs the full quality gate.
  // Match the editorial quality gate's minimum. The later pipeline applies a
  // title-aware word limit and always enforces LinkedIn's 3,000-character cap.
  return wordCount >= 60 && wordCount <= 600 ? candidate : "";
}

export function parseGroundingDecision(raw) {
  const text = raw.trim();
  if (/^SUPPORTED[.!]?$/i.test(text)) return { supported: true, unsupportedClaims: [] };
  const rejected = text.match(/^UNSUPPORTED\s*:\s*([^\r\n]{3,700})$/i);
  if (rejected) return { supported: false, unsupportedClaims: [rejected[1].trim().slice(0, 180)] };
  const result = parseStrictJsonObject(text);
  if (!result || typeof result.supported !== "boolean" || !Array.isArray(result.unsupportedClaims)) return null;
  if (result.unsupportedClaims.some((entry) => typeof entry !== "string" || !entry.trim())) return null;
  const claims = result.unsupportedClaims.map((claim) => claim.trim().slice(0, 180)).slice(0, 4);
  if (result.supported !== (claims.length === 0)) return null;
  return { supported: result.supported, unsupportedClaims: claims };
}

export function hasForbiddenPostFormatting(post) {
  return /(?:^|\n)\s*(?:#{1,6}\s|[-*\u2022]\s|\d+[.)]\s)|\*\*|__|[\x60]|https?:\/\/|[\p{Extended_Pictographic}\p{So}\p{Cf}\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/u.test(post);
}

/** Direct quotations must exist in the supplied source, even when paraphrasing is allowed. */
export function findUnsupportedQuotes(post, source) {
  const normalized = (value) => value.normalize("NFKC").toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—‑]/g, "-").replace(/\s+/g, " ").trim();
  const quoted = [...normalized(post).matchAll(/"([^"\n]{3,300})"|(?:^|\s)'([^'\n]{3,300})'(?=[\s.,!?;:]|$)/g)]
    .map((match) => (match[1] || match[2]).trim())
    .filter((value) => value.split(/\s+/).length >= 2);
  const searchable = normalized(source);
  return [...new Set(quoted.filter((value) => !searchable.includes(value)))];
}

/** Use the already reviewed post itself for the displayed editorial takeaway. */
export function reviewedDraftTakeaway(post) {
  const sentences = post.trim().split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  return [...sentences].reverse().find((sentence) => sentence.length >= 30 && !sentence.endsWith("?")) || sentences.at(-1) || post.trim();
}
