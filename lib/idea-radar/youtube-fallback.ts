/** Prefer the official API, but keep fresh stored candidates when the direct search
 * fails or returns no usable results. Eligibility remains the caller's policy. */
export async function loadYouTubeShortlist<T>(input: {
  officialConfigured: boolean;
  official: () => Promise<T[]>;
  stored: () => Promise<T[]>;
  usable: (item: T) => boolean;
}): Promise<T[]> {
  if (input.officialConfigured) {
    try {
      const direct = await input.official();
      if (direct.some(input.usable)) return direct;
    } catch {
      // The stored search is a distinct, bounded fallback, not invented metrics.
    }
  }
  return input.stored();
}
