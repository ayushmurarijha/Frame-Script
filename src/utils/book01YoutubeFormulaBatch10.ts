export interface UploadResearchEntry {
  videoId: string;
  title: string;
  hypothesis: string;
  outcome: 'validated' | 'rejected' | 'inconclusive';
  takeaway: string;
}

export interface ConsistencySystemReport {
  score: number; // 0..100
  tier: 'systemized' | 'developing' | 'sporadic';
  recommendation: string;
}

export interface TrendingEvergreenBalance {
  trendingPct: number;
  evergreenPct: number;
  status: 'balanced' | 'trend-heavy' | 'evergreen-heavy';
  recommendation: string;
}

export interface TrafficSourceCtrComparison {
  source: 'browse' | 'suggested' | 'search';
  ctrPct: number;
  sourceBenchmarkPct: number;
  deltaPct: number;
  verdict: 'outperforming' | 'on-par' | 'underperforming';
}

export interface CompoundingMasteryReport {
  uploadsCompleted: number;
  postMortemsLogged: number;
  phase: 'foundation' | 'momentum' | 'compounding';
  nextMilestone: string;
}

// 46. Treat every upload as market research
export function logUploadResearchHypothesis(
  history: UploadResearchEntry[],
  entry: UploadResearchEntry,
): UploadResearchEntry[] {
  return [...history.filter((e) => e.videoId !== entry.videoId), entry];
}

// 47. Build systems for consistency; reliable workflows beat sporadic bursts
export function evaluateConsistencySystem(input: {
  uploadsInLast90Days: number;
  targetUploadsPer90Days?: number;
  usesBatchedWorkflow: boolean;
  hasPreExportQa: boolean;
}): ConsistencySystemReport {
  const target = Math.max(1, input.targetUploadsPer90Days ?? 12);
  const paceScore = Math.min(60, (Math.max(0, input.uploadsInLast90Days) / target) * 60);
  const workflowScore = input.usesBatchedWorkflow ? 25 : 0;
  const qaScore = input.hasPreExportQa ? 15 : 0;
  const score = Math.round(paceScore + workflowScore + qaScore);

  const tier: ConsistencySystemReport['tier'] =
    score >= 75 ? 'systemized' : score >= 45 ? 'developing' : 'sporadic';
  const recommendation =
    tier === 'systemized'
      ? 'Repeatable production system is active — keep iterating one lever at a time.'
      : 'Batch ideation, packaging, and QA checks to eliminate sporadic publishing gaps.';

  return { score, tier, recommendation };
}

// 48. Balance trending topics (discovery) with evergreen topics (steady baseline)
export function evaluateTrendingEvergreenBalance(
  trendingCount: number,
  evergreenCount: number,
): TrendingEvergreenBalance {
  const t = Math.max(0, trendingCount);
  const e = Math.max(0, evergreenCount);
  const total = Math.max(1, t + e);
  const trendingPct = Number(((t / total) * 100).toFixed(1));
  const evergreenPct = Number(((e / total) * 100).toFixed(1));

  let status: TrendingEvergreenBalance['status'] = 'balanced';
  let recommendation = 'Healthy mix of discovery spikes and evergreen baseline catalog.';
  if (trendingPct > 70) {
    status = 'trend-heavy';
    recommendation = 'Heavy on trends — add evergreen case studies to protect baseline views.';
  } else if (evergreenPct > 80) {
    status = 'evergreen-heavy';
    recommendation = 'Mostly evergreen — pair with timely news/cultural hooks for faster discovery.';
  }

  return { trendingPct, evergreenPct, status, recommendation };
}

// 49. Compare CTR within the same traffic source
export function compareTrafficSourceCtr(
  source: TrafficSourceCtrComparison['source'],
  ctrPct: number,
): TrafficSourceCtrComparison {
  const benchmarks: Record<TrafficSourceCtrComparison['source'], number> = {
    browse: 4.5,
    suggested: 3.5,
    search: 6.5,
  };
  const sourceBenchmarkPct = benchmarks[source];
  const deltaPct = Number((ctrPct - sourceBenchmarkPct).toFixed(2));
  const verdict: TrafficSourceCtrComparison['verdict'] =
    deltaPct >= 1.0 ? 'outperforming' : deltaPct >= -0.75 ? 'on-par' : 'underperforming';

  return { source, ctrPct, sourceBenchmarkPct, deltaPct, verdict };
}

// 50. Play the long compounding game — deep audience mastery takes dozens of uploads
export function evaluateCompoundingMastery(
  uploadsCompleted: number,
  postMortemsLogged: number,
): CompoundingMasteryReport {
  const uploads = Math.max(0, uploadsCompleted);
  const postMortems = Math.max(0, postMortemsLogged);

  if (uploads >= 50) {
    return {
      uploadsCompleted: uploads,
      postMortemsLogged: postMortems,
      phase: 'compounding',
      nextMilestone: 'Protect top outliers and scale repeatable formats across 100+ uploads.',
    };
  }
  if (uploads >= 15) {
    return {
      uploadsCompleted: uploads,
      postMortemsLogged: postMortems,
      phase: 'momentum',
      nextMilestone: `Log post-mortems on every upload toward 50 videos (${50 - uploads} remaining).`,
    };
  }
  return {
    uploadsCompleted: uploads,
    postMortemsLogged: postMortems,
    phase: 'foundation',
    nextMilestone: `Focus on packaging + 5s hook confirmation toward 15 videos (${15 - uploads} remaining).`,
  };
}
