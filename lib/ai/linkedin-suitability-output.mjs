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

function normalizeEditorialText(value) {
  let text = String(value || "");
  // Cached feeds can contain HTML entities (sometimes escaped twice), tags,
  // typographic punctuation or full-width characters. Normalize before gating.
  for (let i = 0; i < 3; i += 1) {
    text = text.replace(/&amp;/gi, "&")
      .replace(/&#(x[0-9a-f]+|\d+);/gi, (match, code) => {
        const point = code[0].toLowerCase() === "x" ? Number.parseInt(code.slice(1), 16) : Number(code);
        return point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
      })
      .replace(/&(?:rsquo|lsquo|apos);/gi, "'")
      .replace(/&(?:nbsp|ndash|mdash|hyphen);/gi, " ");
  }
  return text.normalize("NFKC")
    .replace(/<[^>]+>/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑‒–—−]/g, " ")
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .replace(/\s+/g, " ").trim().toLowerCase();
}

const RETAIL = /\b(?:first (?:big |major )?discount|received (?:its|their) (?:first |big )?discount|back in stock|where to buy|how to buy|best deals|discount code|coupon code|black friday price|cyber monday price|half off|back down to (?:its|the) .* price|lowest price|price drop|on sale for)\b/;
const SYSTEMIC_SAFETY = /\b(?:workplace safety|occupational safety|industrial safety|worker safety|labour law|labor law|public safety (?:policy|reform|standards)|systemic safety|safety regulations?|safety standards?|safety reforms?)\b/;
// These are incidents and victim-centered stories, not opportunities for an
// inferred business lesson. Never admit them because a tech company is named.
const ACUTE_VIOLENCE = /\b(?:(?:school|mass|campus|mall|church|hospital|synagogue|university) shoot(?:er|ing)s?|shooting (?:attack|victims?|suspects?|at|outside|near)|active shooter|gunm[ae]n|murder(?:ed|er|s)?|homicide|assassin(?:ated|ation|s)?|shot (?:dead|and killed)|stabbed to death|found dead|slain|(?:fatal|deadly) (?:beating|shooting|stabbing|attack)|killing of|killings|killed in (?:a |an )?(?:shooting|attack)|(?:murder|shooting|bombing) suspect)\b/;
const PERSONAL_HARM = /\b(?:(?:son|sons|daughter|daughters|child|children|teen|teens|teenager|teenagers|student|students|victim|victims|family|families|parent|parents|wife|husband|mother|father|man|woman|people|passengers|workers)(?:'s|s')?\b[^.!?]{0,50}\b(?:deaths?|die[sd]?|dead|killed|suicide|self harm)|(?:deaths?|killings?|suicide) of (?:a |an |the |two |three |\d+ )?(?:son|daughter|child|children|teens?|teenagers?|students?|victims?|workers)|(?:took|ended) (?:his|her|their|own) (?:own )?life|(?:dies|died|dead|killed) (?:in|after|when|during|from) (?:a |an |the )?(?:attack|crash|shooting|stabbing|accident|fire)|(?:dies|died|dead) (?:aged|at age|at \d{1,3})|(?:fatal|deadly) (?:industrial |workplace |road |plane |train )?(?:accident|crash)|(?:death|deaths) toll)\b/;
// Headlines commonly omit the noun for people in casualty counts: "five dead in ...".
const FATALITY_COUNT = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens|hundreds|several|many)\s+(?:(?:people|workers|passengers|residents|staff|employees|civilians|victims)\s+)?(?:(?:were |are )?(?:killed|died|die|lose their lives)\b|dead(?=\s+(?:in|after|following|when|during|and|from|as|at)|[,.:]|$))/;
const OUTBREAK_FATALITY = /\b(?:outbreak|epidemic|pandemic|virus|viral infection|infectious disease|nipah|ebola|cholera|dengue|malaria|measles|covid(?:-?19)?|avian flu|bird flu|h5n1)\b[^.!?]{0,100}\b(?:deaths?|fatalities|lives|died|dead|killed)\b|\b(?:deaths?|fatalities)\b[^.!?]{0,100}\b(?:outbreak|epidemic|pandemic|virus|viral infection|infectious disease|nipah|ebola|cholera|dengue|malaria|measles|covid(?:-?19)?|avian flu|bird flu|h5n1)\b/;
const CONSUMER_PROMOTION = /\b(?:do[ -]it[ -]all|must[ -]have|best|review of|hands[ -]on|we tested)\b[^.!?]{0,55}\b(?:iphone case|phone case|phone charger|screen protector|power bank|earbuds|gaming headset)\b/;
const SENSATIONAL_VIOLENCE = /\b(?:(?:arms|arming|armed|rearms?|rearming|weaponizes) (?:the )?(?:taliban|isis|isil|al qaeda|terrorist(?:s| groups?)?)|(?:taliban|isis|isil|al qaeda) (?:rearms?|armed with|attacks?)|terror attack|terrorist attack|(?:mass|civilian) casualties|massacre|mass killing)\b/;
// Do not turn live emergency alerts and incident updates into generic business
// lessons. Keep reporting that substantively covers preparedness, policy,
// response systems, infrastructure, or a post-event review.
const ACTIVE_EMERGENCY_INCIDENT = /\b(?:emergency|urgent|breaking|evacuat(?:e|es|ed|ing|ion)|resc(?:ue|ues|ued|uing)|trapped|stranded|shelter in place|fire threat|fire flares?|flood(?:ing)?|storm warning|heat warning|landslide|earthquake strikes?|volcano erupts?|hikers rescued|missing hikers)\b/;
const EMERGENCY_SYSTEMIC_COVERAGE = /\b(?:preparedness|disaster planning|evacuation plan|response plan|response system|response protocol|early warning system|fire management plan|emergency management policy|resilience planning|infrastructure investment|safety standards?|safety regulations?|after.action review|investigation|inquiry|lessons learned|prevention strategy)\b/;
const ACTIVE_EMERGENCY_REASON = "Active emergency alerts and incident updates are not professional editorial opportunities";

const HARM_REASON = "Personal tragedy or violent crime is outside the professional discovery policy";
const WAR_REASON = "Sensational armed-conflict or extremist violence reporting is outside the professional discovery policy";

/** Keep individual tragedies and shopping notices out of the professional feed. */
export function headlineEditorialExclusion(title) {
  const headline = normalizeEditorialText(title);
  if (/\b(?:new|latest) (?:windows (?:11 |10 )?)?(?:wallpapers?|desktop backgrounds?)\b/.test(headline) && !/\b(?:accessibility|security|enterprise policy|design system)\b/.test(headline)) return "Routine cosmetic consumer update";
  if (RETAIL.test(headline) || CONSUMER_PROMOTION.test(headline)) return "Routine retail shopping or promotion";
  if (ACUTE_VIOLENCE.test(headline)) return HARM_REASON;
  if (FATALITY_COUNT.test(headline)) return HARM_REASON;
  if (OUTBREAK_FATALITY.test(headline)) return HARM_REASON;
  if (PERSONAL_HARM.test(headline) && !SYSTEMIC_SAFETY.test(headline)) return HARM_REASON;
  if (SENSATIONAL_VIOLENCE.test(headline)) return WAR_REASON;
  if (ACTIVE_EMERGENCY_INCIDENT.test(headline) && !EMERGENCY_SYSTEMIC_COVERAGE.test(headline)) return ACTIVE_EMERGENCY_REASON;
  return null;
}

/**
 * Apply the same deterministic gate at ingestion, display, and generation.
 * Check only the source's lead (or leading article text when no summary was
 * supplied) to avoid suppressing constructive reporting based on incidental
 * examples buried in an article. Systemic occupational safety policy may
 * describe a fatal industrial accident, but an active crime is still excluded.
 * @param {{ title?: string | null, summary?: string | null, content?: string | null }} source
 */
export function sourceEditorialExclusion({ title, summary, content }) {
  const headline = normalizeEditorialText(title);
  const exclusion = headlineEditorialExclusion(headline);
  const sourceContext = `${normalizeEditorialText(summary)} ${normalizeEditorialText(content)}`.slice(0, 2400);
  if (exclusion && (exclusion !== ACTIVE_EMERGENCY_REASON || !EMERGENCY_SYSTEMIC_COVERAGE.test(sourceContext))) return exclusion;
  for (const lead of [summary, content].map((value) => normalizeEditorialText(value).slice(0, 1200))) {
    if (ACUTE_VIOLENCE.test(lead)) return HARM_REASON;
    if ((PERSONAL_HARM.test(lead) || FATALITY_COUNT.test(lead)) && !SYSTEMIC_SAFETY.test(headline)) return HARM_REASON;
    if (OUTBREAK_FATALITY.test(lead)) return HARM_REASON;
    if (SENSATIONAL_VIOLENCE.test(lead)) return WAR_REASON;
    if (ACTIVE_EMERGENCY_INCIDENT.test(lead) && !EMERGENCY_SYSTEMIC_COVERAGE.test(`${headline} ${lead}`)) return ACTIVE_EMERGENCY_REASON;
  }
  return null;
}
