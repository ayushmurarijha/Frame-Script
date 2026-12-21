export interface PickablePhoto {
  url: string;
  proxyUrl: string;
}

/** How many of the best-ranked results may be swapped for an unused photo. */
export const FRESH_PHOTO_WINDOW = 3;

/**
 * Chooses a photo for a scene while limiting repeats across a long video.
 *
 * The earlier version scanned every candidate for one that was never used, so once the
 * best matches were taken it kept walking down the search results and picked weak, off-topic
 * photos (a problem that grows with 60-90 scene videos). Now only the top few results may be
 * swapped for an unused one; otherwise the best matches are reused in rotation.
 */
export function createDistinctPicker<T extends PickablePhoto>(alreadyUsed: Iterable<string> = []) {
  const used = new Set<string>(alreadyUsed);
  const usageByPool = new Map<string, number>();

  return function pickDistinct(poolKey: string, candidates: T[]): T | undefined {
    if (candidates.length === 0) return undefined;
    const window = candidates.slice(0, Math.min(candidates.length, FRESH_PHOTO_WINDOW));
    const fresh = window.find((c) => !used.has(c.proxyUrl) && !used.has(c.url));
    if (fresh) {
      used.add(fresh.proxyUrl);
      used.add(fresh.url);
      return fresh;
    }
    const idx = usageByPool.get(poolKey) ?? 0;
    usageByPool.set(poolKey, idx + 1);
    return window[idx % window.length];
  };
}
