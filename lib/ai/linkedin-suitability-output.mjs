function parseObject(raw) {
  const trimmed = raw.trim();
  const candidates = [trimmed, trimmed.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim()];
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // A gateway may wrap the object in a short status line.
    }
    const start = candidate.indexOf("{");
    if (start < 0) continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < candidate.length; index += 1) {
      const char = candidate[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{") depth += 1;
      else if (char === "}" && --depth === 0) {
        try {
          const value = JSON.parse(candidate.slice(start, index + 1));
          if (value && typeof value === "object" && !Array.isArray(value)) return value;
        } catch {
          break;
        }
      }
    }
  }
  return null;
}

function extractStringField(raw, key) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = raw.match(new RegExp(`(?:["']${escapedKey}["']|\\b${escapedKey})\\s*[:=]\\s*("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^\\r\\n,;]+)`, "i"));
  if (!match) return null;
  const value = match[1].trim();
  if (value.startsWith('"')) {
    try { return JSON.parse(value); } catch { return null; }
  }
  if (value.startsWith("'")) return value.slice(1, value.lastIndexOf("'")).replace(/\\'/g, "'").replace(/\\n/g, " ").trim();
  return value.replace(/[.!?]+$/, "").trim();
}

/** Parse a suitability result conservatively, including labelled JSON-like provider output. */
export function parseLinkedInSuitabilityOutput(raw) {
  const decision = raw.trim().match(/^(ELIGIBLE|INELIGIBLE)\s*:\s*([^\r\n]{12,500})$/i);
  if (decision) {
    const eligible = decision[1].toUpperCase() === "ELIGIBLE";
    const reason = decision[2].trim();
    return { eligible, reason, professionalRelevance: eligible ? reason : "" };
  }
  const object = parseObject(raw);
  if (object && typeof object.eligible === "boolean" && typeof object.reason === "string" && object.reason.trim().length && (!object.eligible || (typeof object.professionalRelevance === "string" && object.professionalRelevance.trim().length >= 12))) {
    return {
      eligible: object.eligible,
      reason: typeof object.reason === "string" ? object.reason : "",
      professionalRelevance: typeof object.professionalRelevance === "string" ? object.professionalRelevance : "",
    };
  }

  // Some compatible models omit braces or return a near-JSON labelled record.
  // Require every decision field; a vague prose opinion is never enough to pass.
  const eligibleMatch = raw.match(/(?:["']?eligible["']?)\s*[:=]\s*(true|false)\b/i);
  if (!eligibleMatch) return null;
  const reason = extractStringField(raw, "reason");
  const professionalRelevance = extractStringField(raw, "professionalRelevance");
  if (!reason) return null;
  const eligible = eligibleMatch[1].toLowerCase() === "true";
  if (eligible && (!professionalRelevance || professionalRelevance.trim().length < 12)) return null;
  return { eligible, reason, professionalRelevance: professionalRelevance || "" };
}

/** Keep individual tragedies and shopping notices out of the professional feed. */
export function headlineEditorialExclusion(title) {
  const headline = String(title || "").toLowerCase();
  if (/\b(?:back in stock|where to buy|how to buy|best deals|discount code|coupon code|black friday price|cyber monday price|half off|back down to (?:its|the) .* price|lowest price|price drop|on sale for)\b/.test(headline)) return "Routine retail shopping or promotion";
  const tragedy = /\b(?:murder(?:ed|er|s)?|killing of|killings|killed in (?:a |an )?(?:shooting|attack|crash|accident)|fatal (?:beating|shooting|stabbing|attack|crash)|shot dead|stabbed to death|found dead|homicide|slain)\b/.test(headline);
  const systemic = /\b(?:workplace safety|occupational safety|industrial safety|worker safety|labour law|labor law|public safety (?:policy|reform|standards)|systemic safety|safety regulations?|safety standards?|safety reforms?|corporate accountability)\b/.test(headline);
  if (tragedy && !systemic) return "Personal tragedy or violent crime without an explicit professional or systemic safety issue";
  return null;
}
