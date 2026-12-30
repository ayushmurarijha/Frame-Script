export interface HubHeroMixReport {
  hubSharePct: number;
  heroSharePct: number;
  balanced: boolean;
  recommendation: string;
}

export interface RuntimePromiseAudit {
  plannedSec: number;
  coreAnswerSec: number;
  paddingRatio: number;
  respectsTime: boolean;
  recommendation: string;
}

export interface MilestoneEntry {
  id: string;
  label: string;
  lesson: string;
  recordedAtIso: string;
}

export interface FlatlinePatienceReport {
  inFlatlinePhase: boolean;
  daysSinceLastSpike: number;
  guidance: string;
}

export interface EvergreenAssetValuation {
  estimated12mViews: number;
  estimated12mWatchHours: number;
  tier: 'compounding-asset' | 'steady-asset' | 'needs-refresh';
}

// 46. Create both "hub" (searchable tutorials) and "hero" (shareable stories) content
export function evaluateHubAndHeroMix(hubCount: number, heroCount: number): HubHeroMixReport {
  const hub = Math.max(0, hubCount);
  const hero = Math.max(0, heroCount);
  const total = Math.max(1, hub + hero);
  const hubSharePct = Number(((hub / total) * 100).toFixed(1));
  const heroSharePct = Number(((hero / total) * 100).toFixed(1));
  const balanced = hubSharePct >= 25 && heroSharePct >= 25;
  return {
    hubSharePct,
    heroSharePct,
    balanced,
    recommendation: balanced
      ? 'Healthy Hub + Hero balance — search captures intent while stories drive shares.'
      : 'Pair searchable hub breakdowns with shareable hero case studies for compounding reach.',
  };
}

// 47. Respect the viewer's time — deliver the promised answer without padding runtime
export function auditRuntimeVsPromise(plannedDurationSec: number, coreAnswerDurationSec: number): RuntimePromiseAudit {
  const plannedSec = Math.max(1, plannedDurationSec);
  const coreAnswerSec = Math.max(1, coreAnswerDurationSec);
  const paddingRatio = Number((plannedSec / coreAnswerSec).toFixed(2));
  const respectsTime = paddingRatio <= 1.45;
  return {
    plannedSec,
    coreAnswerSec,
    paddingRatio,
    respectsTime,
    recommendation: respectsTime
      ? 'Runtime stays faithful to the promised payoff.'
      : 'Trim filler/tangents — runtime pads well past the core answer.',
  };
}

// 48. Document milestones and lessons to humanize your channel
export function recordMilestoneLog(
  existing: MilestoneEntry[],
  entry: Omit<MilestoneEntry, 'recordedAtIso'>,
): MilestoneEntry[] {
  return [
    ...existing.filter((m) => m.id !== entry.id),
    { ...entry, recordedAtIso: new Date().toISOString() },
  ];
}

// 49. Stay patient through the "flatline" phase right before compounding kicks in
export function evaluateFlatlinePhasePatience(
  daysSinceLastSpike: number,
  recentCtrPct: number,
  recentRetentionPct: number,
): FlatlinePatienceReport {
  const days = Math.max(0, daysSinceLastSpike);
  const fundamentalsOk = recentCtrPct >= 4.0 && recentRetentionPct >= 38;
  const inFlatlinePhase = days >= 14 && fundamentalsOk;
  return {
    inFlatlinePhase,
    daysSinceLastSpike: days,
    guidance: inFlatlinePhase
      ? 'Fundamentals hold up — stay consistent through the flatline before compounding returns.'
      : 'Use this stretch to tighten packaging CTR or early retention on the next upload.',
  };
}

// 50. Treat every evergreen video as a digital asset working 24/7
export function estimateEvergreenAssetValue(
  monthlyViews: number,
  avgViewDurationSec: number,
): EvergreenAssetValuation {
  const mViews = Math.max(0, monthlyViews);
  const avd = Math.max(0, avgViewDurationSec);
  const estimated12mViews = Math.round(mViews * 12);
  const estimated12mWatchHours = Number(((estimated12mViews * avd) / 3600).toFixed(1));
  const tier: EvergreenAssetValuation['tier'] =
    estimated12mViews >= 100_000 ? 'compounding-asset' : estimated12mViews >= 15_000 ? 'steady-asset' : 'needs-refresh';
  return { estimated12mViews, estimated12mWatchHours, tier };
}
