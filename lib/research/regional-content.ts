const LOCAL_SIGNALS = /\b(?:district|municipal(?:ity)?|panchayat|village|ward|local train|metro line|city council|pink line|traffic diversion|road closure|water cut|power cut)\b/i;

/** Exclude regional-language and clearly locality-bound topics from professional trends. */
export function isRegionalContent(value: string) {
  const text = value.trim();
  if (!text) return true;
  return /[^\u0000-\u024f\u2000-\u206f\u20a0-\u20cf\u2100-\u214f]/u.test(text) || LOCAL_SIGNALS.test(text);
}
