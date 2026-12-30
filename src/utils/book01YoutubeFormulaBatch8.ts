export interface ApvLengthComparison {
  durationMin: number;
  avgPctViewed: number;
  expectedMinPct: number;
  status: 'above-benchmark' | 'on-track' | 'below-benchmark';
  note: string;
}

export interface ViewsPerUniqueResult {
  ratio: number;
  tier: 'high-binge' | 'healthy-repeat' | 'single-pass';
  note: string;
}

export interface PlaylistBingeItem {
  order: number;
  videoId: string;
  title: string;
  bridgeToNext?: string;
}

export interface RashDeletionGuardResult {
  allowDelete: boolean;
  reason: string;
  resurfacingCandidate: boolean;
}

export interface SatisfactionSignalScore {
  score: number; // 0..100
  tier: 'high-satisfaction' | 'mixed' | 'low-satisfaction';
}

// 36. Check Average Percentage Viewed alongside AVD for different video lengths
export function compareApvByVideoLength(durationSec: number, avgPctViewed: number): ApvLengthComparison {
  const durationMin = Number((Math.max(1, durationSec) / 60).toFixed(1));
  const safeApv = Math.min(100, Math.max(0, avgPctViewed));
  const expectedMinPct = durationMin <= 3 ? 58 : durationMin <= 8 ? 44 : durationMin <= 15 ? 36 : 30;

  let status: ApvLengthComparison['status'] = 'on-track';
  let note = `APV (${safeApv}%) aligns with ${durationMin}m documentary expectations (${expectedMinPct}%+ target).`;
  if (safeApv >= expectedMinPct + 8) {
    status = 'above-benchmark';
    note = `Outperforming length benchmark (${safeApv}% vs ${expectedMinPct}% target).`;
  } else if (safeApv < expectedMinPct) {
    status = 'below-benchmark';
    note = `Below ${durationMin}m benchmark (${safeApv}% vs ${expectedMinPct}% target) — tighten mid-video stakes.`;
  }

  return { durationMin, avgPctViewed: safeApv, expectedMinPct, status, note };
}

// 37. Track Views per Unique Viewer to measure channel bingeability
export function computeViewsPerUniqueViewer(views: number, uniqueViewers: number): ViewsPerUniqueResult {
  const safeViews = Math.max(0, views);
  const safeUnique = Math.max(1, uniqueViewers);
  const ratio = Number((safeViews / safeUnique).toFixed(2));
  if (ratio >= 1.8) {
    return { ratio, tier: 'high-binge', note: 'Strong rewatch & multi-video binge behavior.' };
  }
  if (ratio >= 1.25) {
    return { ratio, tier: 'healthy-repeat', note: 'Healthy repeat viewing across the catalog.' };
  }
  return { ratio, tier: 'single-pass', note: 'Mostly one-and-done views — strengthen playlists and end-screen bridges.' };
}

// 38. Use playlists to shape logical binge sessions from one video to the next
export function buildPlaylistBingeSession(
  videos: Array<{ id: string; title: string }>,
): PlaylistBingeItem[] {
  return (videos || []).map((v, idx) => {
    const next = videos[idx + 1];
    return {
      order: idx + 1,
      videoId: v.id,
      title: v.title.trim(),
      bridgeToNext: next ? `Next up: "${next.title.trim()}"` : undefined,
    };
  });
}

// 39. Don't delete underperforming videos rashly; older videos can resurface months later
export function evaluateRashDeletionGuard(input: {
  ageDays: number;
  hasSearchOrEvergreenTopic: boolean;
  recent30dViews: number;
  forceArchive?: boolean;
}): RashDeletionGuardResult {
  const resurfacingCandidate = input.ageDays >= 60 && (input.hasSearchOrEvergreenTopic || input.recent30dViews > 0);
  if (resurfacingCandidate && !input.forceArchive) {
    return {
      allowDelete: false,
      reason: 'Keep published — evergreen/older videos can resurface months later via Browse or Search.',
      resurfacingCandidate: true,
    };
  }
  return {
    allowDelete: true,
    reason: input.forceArchive ? 'Manual override allowed — move to private/archive instead of permanent delete.' : 'Safe to prune or unlist.',
    resurfacingCandidate,
  };
}

// 40. Study viewer satisfaction signals (likes, comments, shares, post-watch surveys)
export function scoreViewerSatisfactionSignals(input: {
  likeRatePct: number;
  commentRatePct: number;
  shareRatePct: number;
  surveyPositivePct?: number;
}): SatisfactionSignalScore {
  const likeScore = Math.min(35, (Math.max(0, input.likeRatePct) / 6) * 35);
  const commentScore = Math.min(25, (Math.max(0, input.commentRatePct) / 0.8) * 25);
  const shareScore = Math.min(25, (Math.max(0, input.shareRatePct) / 0.6) * 25);
  const surveyScore =
    typeof input.surveyPositivePct === 'number'
      ? Math.min(15, (Math.max(0, Math.min(100, input.surveyPositivePct)) / 100) * 15)
      : 10;

  const score = Math.round(likeScore + commentScore + shareScore + surveyScore);
  const tier: SatisfactionSignalScore['tier'] =
    score >= 70 ? 'high-satisfaction' : score >= 45 ? 'mixed' : 'low-satisfaction';
  return { score, tier };
}
