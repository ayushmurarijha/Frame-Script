export interface PaidTuitionReport {
  uploadNumber: number;
  inTuitionPhase: boolean;
  singleSkillFocus: string;
  message: string;
}

export interface GoldenHourCommentSla {
  elapsedHours: number;
  replyRatePct: number;
  withinSla: boolean;
  tier: 'fast-responder' | 'on-track' | 'missed-window';
}

export interface RevenueDiversificationAudit {
  pillarCount: number;
  adsenseSharePct: number;
  resilient: boolean;
  recommendation: string;
}

export interface PeerCollabScore {
  creatorName: string;
  fitScore: number; // 0..100
  tier: 'high-fit' | 'moderate-fit' | 'low-fit';
}

export interface SelfBenchmarkComparison {
  viewsDeltaPct: number;
  ctrDeltaPct: number;
  verdict: 'improving' | 'flat' | 'dipping';
}

// 11. Treat your first 100 videos as paid tuition, improving one skill per upload
export function evaluatePaidTuitionStage(
  uploadNumber: number,
  singleSkillFocus: string,
): PaidTuitionReport {
  const n = Math.max(1, Math.floor(uploadNumber));
  const skill = (singleSkillFocus || 'hook pacing').trim();
  const inTuitionPhase = n <= 100;
  return {
    uploadNumber: n,
    inTuitionPhase,
    singleSkillFocus: skill,
    message: inTuitionPhase
      ? `Upload #${n}/100 tuition — isolate "${skill}" as your single craft upgrade.`
      : `Upload #${n} — leverage proven tuition systems to scale repeatable formats.`,
  };
}

// 12. Reply to comments in the first few hours to build loyal community habits
export function evaluateGoldenHourCommentSla(
  elapsedHours: number,
  replyRatePct: number,
): GoldenHourCommentSla {
  const hrs = Math.max(0, elapsedHours);
  const rate = Math.min(100, Math.max(0, replyRatePct));
  const withinSla = hrs <= 6 && rate >= 50;
  const tier: GoldenHourCommentSla['tier'] =
    hrs <= 3 && rate >= 70 ? 'fast-responder' : withinSla ? 'on-track' : 'missed-window';
  return { elapsedHours: hrs, replyRatePct: rate, withinSla, tier };
}

// 13. Diversify income beyond AdSense
export function auditRevenueDiversification(input: {
  pillars: Array<'adsense' | 'affiliates' | 'sponsors' | 'digital-products' | 'services'>;
  adsenseSharePct: number;
}): RevenueDiversificationAudit {
  const uniquePillars = Array.from(new Set(input.pillars || []));
  const adsenseSharePct = Math.min(100, Math.max(0, input.adsenseSharePct));
  const resilient = uniquePillars.length >= 3 && adsenseSharePct <= 60;
  return {
    pillarCount: uniquePillars.length,
    adsenseSharePct,
    resilient,
    recommendation: resilient
      ? 'Balanced multi-pillar monetization — less vulnerable to RPM or policy swings.'
      : 'Add at least one non-AdSense pillar (templates, sponsorships, or consulting) to build resilience.',
  };
}

// 14. Collaborate with peers at your stage to cross-pollinate trust
export function scorePeerCollaborationFit(input: {
  creatorName: string;
  stageMatchPct: number;
  audienceOverlapPct: number;
  sharedValues: boolean;
}): PeerCollabScore {
  const stage = Math.min(100, Math.max(0, input.stageMatchPct));
  const overlap = Math.min(100, Math.max(0, input.audienceOverlapPct));
  const fitScore = Math.round(stage * 0.45 + overlap * 0.4 + (input.sharedValues ? 15 : 0));
  const tier: PeerCollabScore['tier'] = fitScore >= 75 ? 'high-fit' : fitScore >= 50 ? 'moderate-fit' : 'low-fit';
  return { creatorName: input.creatorName.trim(), fitScore, tier };
}

// 15. Avoid "comparisonitis" — measure against your last video, not 5-year veterans
export function compareAgainstOwnLastUpload(
  current: { views: number; ctrPct: number },
  previous: { views: number; ctrPct: number },
): SelfBenchmarkComparison {
  const prevViews = Math.max(1, previous.views);
  const viewsDeltaPct = Number((((current.views - prevViews) / prevViews) * 100).toFixed(1));
  const ctrDeltaPct = Number((current.ctrPct - previous.ctrPct).toFixed(2));
  const verdict: SelfBenchmarkComparison['verdict'] =
    viewsDeltaPct >= 10 || ctrDeltaPct >= 0.5
      ? 'improving'
      : viewsDeltaPct <= -15 && ctrDeltaPct <= -0.5
        ? 'dipping'
        : 'flat';
  return { viewsDeltaPct, ctrDeltaPct, verdict };
}
