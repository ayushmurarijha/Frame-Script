export interface ReturningViewerResult {
  returningPct: number;
  tier: 'strong-affinity' | 'growing-affinity' | 'low-affinity';
  recommendation: string;
}

export interface DataNotDramaResult {
  diagnosticSummary: string;
  removedDramaTerms: string[];
  primaryHypothesis: 'packaging' | 'hook-intro' | 'pacing-stakes' | 'healthy';
}

export interface RetentionPoint {
  sec: number;
  retentionPct: number;
}

export interface RetentionCliffResult {
  hasCliff: boolean;
  dropPct: number;
  diagnosis: string;
}

export interface RetentionSlopeResult {
  hasGradualSlide: boolean;
  slopePctPerMin: number;
  diagnosis: string;
}

export interface RetentionSpikePlaybook {
  spikes: Array<{ sec: number; retentionPct: number; liftAboveBaselinePct: number }>;
  reusableTemplate: string;
}

const DRAMA_RE = /\b(dead\s+channel|algorithm\s+hates\s+me|shadowbanned|ruined|flop|failure|pathetic|giving\s+up)\b/gi;

// 16. Track returning viewers closely as the truest signal of channel affinity
export function evaluateReturningViewerAffinity(returningPct: number): ReturningViewerResult {
  const safe = Math.min(100, Math.max(0, returningPct));
  if (safe >= 35) {
    return {
      returningPct: safe,
      tier: 'strong-affinity',
      recommendation: 'Strong returning-viewer affinity — core audience is actively pulling new uploads.',
    };
  }
  if (safe >= 18) {
    return {
      returningPct: safe,
      tier: 'growing-affinity',
      recommendation: 'Healthy growth mix — reinforce series callbacks and pinned debates to lift repeat viewers.',
    };
  }
  return {
    returningPct: safe,
    tier: 'low-affinity',
    recommendation: 'Low returning share — tighten viewer avatar alignment and end-screen binge chains.',
  };
}

// 17. Use "Data, not Drama"
export function reframePostMortemDataNotDrama(input: {
  notes: string;
  ctrPct: number;
  retention30sPct: number;
}): DataNotDramaResult {
  const raw = (input.notes || '').trim();
  const removedDramaTerms = Array.from(new Set((raw.match(DRAMA_RE) || []).map((m) => m.trim())));
  const cleaned = raw.replace(DRAMA_RE, 'diagnostic signal').replace(/\s{2,}/g, ' ').trim();

  let primaryHypothesis: DataNotDramaResult['primaryHypothesis'] = 'healthy';
  if (input.ctrPct < 3.5) primaryHypothesis = 'packaging';
  else if (input.retention30sPct < 55) primaryHypothesis = 'hook-intro';
  else if (input.retention30sPct < 70) primaryHypothesis = 'pacing-stakes';

  return {
    diagnosticSummary: `CTR ${input.ctrPct.toFixed(1)}%, 30s hold ${input.retention30sPct.toFixed(0)}% → ${primaryHypothesis}. ${cleaned}`.trim(),
    removedDramaTerms,
    primaryHypothesis,
  };
}

// 18. Diagnose early retention drops (steep 30-second cliff)
export function detect30sRetentionCliff(
  retentionAt0sPct: number,
  retentionAt30sPct: number,
  cliffThresholdPct = 35,
): RetentionCliffResult {
  const dropPct = Number(Math.max(0, retentionAt0sPct - retentionAt30sPct).toFixed(1));
  const hasCliff = dropPct >= cliffThresholdPct;
  return {
    hasCliff,
    dropPct,
    diagnosis: hasCliff
      ? `Steep 30s cliff (-${dropPct}%) — signals title/thumbnail vs. opening hook mismatch.`
      : `Early hold acceptable (-${dropPct}% by 0:30).`,
  };
}

// 19. Diagnose gradual retention slopes
export function detectGradualRetentionSlope(points: RetentionPoint[]): RetentionSlopeResult {
  const bodyPoints = points.filter((p) => p.sec >= 30);
  if (bodyPoints.length < 2) {
    return { hasGradualSlide: false, slopePctPerMin: 0, diagnosis: 'Not enough body retention points.' };
  }
  const first = bodyPoints[0];
  const last = bodyPoints[bodyPoints.length - 1];
  const elapsedMin = Math.max(0.25, (last.sec - first.sec) / 60);
  const slopePctPerMin = Number(((last.retentionPct - first.retentionPct) / elapsedMin).toFixed(1));
  const hasGradualSlide = slopePctPerMin <= -8;

  return {
    hasGradualSlide,
    slopePctPerMin,
    diagnosis: hasGradualSlide
      ? `Gradual slope (${slopePctPerMin}%/min) — tighten pacing, trim exposition, and escalate stakes.`
      : `Body retention relatively steady (${slopePctPerMin}%/min).`,
  };
}

// 20. Study retention spikes and replicate them in future hooks
export function extractRetentionSpikePlaybook(
  points: RetentionPoint[],
  baselinePct: number,
  minLiftPct = 6,
): RetentionSpikePlaybook {
  const spikes = points
    .filter((p) => p.sec > 15 && p.retentionPct - baselinePct >= minLiftPct)
    .map((p) => ({
      sec: p.sec,
      retentionPct: p.retentionPct,
      liftAboveBaselinePct: Number((p.retentionPct - baselinePct).toFixed(1)),
    }));

  const reusableTemplate =
    spikes.length > 0
      ? `Replicate spike at ${spikes[0].sec}s (+${spikes[0].liftAboveBaselinePct}% lift): pair a concrete number/chart reveal with a 0.5s pause.`
      : 'No strong retention spike detected yet — test a mid-video paradox reveal or stat card.';

  return { spikes, reusableTemplate };
}
