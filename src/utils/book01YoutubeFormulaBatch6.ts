export interface ChannelOutlierFinding {
  videoId: string;
  title: string;
  views: number;
  multiplier: number;
  tier: 'breakout-10x' | 'outlier-2x' | 'baseline';
}

export interface RankedTopicCandidate {
  topic: string;
  whoFitScore: number;
  whatNoveltyScore: number;
  compositeScore: number;
}

export interface AdjacentChannelComparison {
  matchedPatterns: string[];
  missingPatterns: string[];
  alignmentScore: number;
}

export interface SideBySideThumbBenchmark {
  draftScore: number;
  competitorAvgScore: number;
  leadsCompetitors: boolean;
  gapSummary: string;
}

export interface ImpressionFunnelDiagnostic {
  impressions: number;
  views: number;
  ctrPct: number;
  stage: 'healthy-funnel' | 'low-ctr-stall' | 'low-reach-pool';
  recommendation: string;
}

// 26. Double down on channel outliers (2x-10x average views)
export function detectChannelOutliers(
  videos: Array<{ id: string; title: string; views: number }>,
): ChannelOutlierFinding[] {
  if (!videos.length) return [];
  const sortedViews = [...videos.map((v) => Math.max(0, v.views))].sort((a, b) => a - b);
  const mid = Math.floor(sortedViews.length / 2);
  const baseline =
    sortedViews.length % 2 === 0
      ? (sortedViews[mid - 1] + sortedViews[mid]) / 2
      : sortedViews[mid];
  const safeBase = Math.max(1, baseline);

  return videos.map((v) => {
    const multiplier = Number((Math.max(0, v.views) / safeBase).toFixed(2));
    const tier: ChannelOutlierFinding['tier'] =
      multiplier >= 8 ? 'breakout-10x' : multiplier >= 2 ? 'outlier-2x' : 'baseline';
    return { videoId: v.id, title: v.title, views: v.views, multiplier, tier };
  });
}

// 27. Focus on "Who" before "What"
export function rankTopicsByWhoBeforeWhat(
  topics: Array<{ topic: string; viewerMatchPct: number; noveltyPct: number }>,
): RankedTopicCandidate[] {
  return topics
    .map((t) => {
      const whoFitScore = Math.min(100, Math.max(0, t.viewerMatchPct));
      const whatNoveltyScore = Math.min(100, Math.max(0, t.noveltyPct));
      const compositeScore = Number((whoFitScore * 0.7 + whatNoveltyScore * 0.3).toFixed(1));
      return { topic: t.topic, whoFitScore, whatNoveltyScore, compositeScore };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);
}

// 28. Study "Other channels your audience watches"
export function compareAdjacentChannelPackaging(
  draftTitle: string,
  competitorPatterns: string[],
): AdjacentChannelComparison {
  const lower = (draftTitle || '').toLowerCase();
  const cleanPatterns = Array.from(
    new Set((competitorPatterns || []).map((p) => p.trim().toLowerCase()).filter(Boolean)),
  );
  if (!cleanPatterns.length) {
    return { matchedPatterns: [], missingPatterns: [], alignmentScore: 100 };
  }
  const matchedPatterns = cleanPatterns.filter((p) => lower.includes(p));
  const missingPatterns = cleanPatterns.filter((p) => !lower.includes(p));
  const alignmentScore = Math.round((matchedPatterns.length / cleanPatterns.length) * 100);
  return { matchedPatterns, missingPatterns, alignmentScore };
}

// 29. Compare draft thumbnail side-by-side against top niche competitors
export function evaluateSideBySideThumbnailContrast(
  draft: { contrastRatio: number; focalClarityPct: number; wordCount: number },
  competitors: Array<{ contrastRatio: number; focalClarityPct: number; wordCount: number }>,
): SideBySideThumbBenchmark {
  const scoreThumb = (t: { contrastRatio: number; focalClarityPct: number; wordCount: number }) =>
    Math.min(100, Math.max(0, t.contrastRatio * 8 + t.focalClarityPct * 0.5 - Math.max(0, t.wordCount - 3) * 10));

  const draftScore = Number(scoreThumb(draft).toFixed(1));
  const competitorAvgScore = competitors.length
    ? Number((competitors.reduce((s, c) => s + scoreThumb(c), 0) / competitors.length).toFixed(1))
    : 50;
  const leadsCompetitors = draftScore >= competitorAvgScore;
  const diff = Number((draftScore - competitorAvgScore).toFixed(1));

  return {
    draftScore,
    competitorAvgScore,
    leadsCompetitors,
    gapSummary: leadsCompetitors
      ? `Draft leads competitors by +${diff} pts.`
      : `Draft trails competitors by ${diff} pts — boost contrast or cut text.`,
  };
}

// 30. Respect the impression-to-view funnel
export function diagnoseImpressionFunnel(
  impressions: number,
  views: number,
  highImpressionThreshold = 25_000,
): ImpressionFunnelDiagnostic {
  const safeImp = Math.max(0, impressions);
  const safeViews = Math.max(0, views);
  const ctrPct = safeImp > 0 ? Number(((safeViews / safeImp) * 100).toFixed(2)) : 0;

  if (safeImp >= highImpressionThreshold && ctrPct < 3.5) {
    return {
      impressions: safeImp,
      views: safeViews,
      ctrPct,
      stage: 'low-ctr-stall',
      recommendation: 'High impressions with low CTR are halting distribution — swap title/thumbnail now.',
    };
  }
  if (safeImp < 2_000) {
    return {
      impressions: safeImp,
      views: safeViews,
      ctrPct,
      stage: 'low-reach-pool',
      recommendation: 'Still in initial testing pool — evaluate after core viewers finish watching.',
    };
  }
  return {
    impressions: safeImp,
    views: safeViews,
    ctrPct,
    stage: 'healthy-funnel',
    recommendation: 'Impression-to-view funnel is healthy — protect retention next.',
  };
}
