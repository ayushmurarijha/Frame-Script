/**
 * Picks the two labels of a versus card. The scene AI sometimes returns the same text for
 * both sides ("Linear TV -18.8%" twice), which makes the card meaningless, so the right side
 * falls back to the next different beat.
 */
const key = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}%.]+/gu, ' ').trim();

export function pickVersusSides(cfg: {
  metricStart?: string;
  metricEnd?: string;
  beats: string[];
}): { left: string; right: string } {
  const beats = (cfg.beats || []).filter((b) => b && b.trim());
  const left = cfg.metricStart || beats[0] || 'BEFORE';
  const rightCandidates = [cfg.metricEnd, ...[...beats].reverse()].filter((c): c is string => !!c && !!c.trim());
  const right = rightCandidates.find((c) => key(c) !== key(left)) ?? 'BREAKTHROUGH';
  return { left, right };
}
