export interface PersonalStakesBridgeReport {
  hasMacroTopic: boolean;
  hasHumanBridge: boolean;
  score: number; // 0..100
  bridged: boolean;
  recommendation: string;
}

export interface DetailSceneInput {
  id: string;
  concreteDetail: string;
  isSummaryOnly?: boolean;
}

export interface SpecificDetailReport {
  concreteIds: string[];
  summaryIds: string[];
  detailPct: number;
  recommendation: string;
}

export interface EndingCallbackReport {
  hasPlantedDetail: boolean;
  hasClosingEcho: boolean;
  reframesMeaning: boolean;
  valid: boolean;
  recommendation: string;
}

export interface TangentSceneInput {
  id: string;
  advancesFiveSecondMoment: boolean;
}

export interface TangentPruneReport {
  keptIds: string[];
  tangentIds: string[];
  focusPct: number;
  recommendation: string;
}

export interface AudienceEmpathyReport {
  score: number; // 0..100
  strongEntry: boolean;
  recommendation: string;
}

// 11. Bridge macro topics to personal/viewer stakes so the story feels close to home
export function auditPersonalStakesBridge(input: {
  macroTopic: string;
  viewerRelatableStake: string;
  connectsInFirstHalf: boolean;
}): PersonalStakesBridgeReport {
  const hasMacroTopic = (input.macroTopic || '').trim().length >= 4;
  const hasHumanBridge = (input.viewerRelatableStake || '').trim().length >= 6;
  const score =
    (hasMacroTopic ? 30 : 0) +
    (hasHumanBridge ? 40 : 0) +
    (input.connectsInFirstHalf ? 30 : 0);
  const bridged = hasMacroTopic && hasHumanBridge && input.connectsInFirstHalf;

  return {
    hasMacroTopic,
    hasHumanBridge,
    score,
    bridged,
    recommendation: bridged
      ? 'Macro story bridges cleanly into relatable human stakes.'
      : 'Connect the numbers early to a concrete viewer stake (savings, trust, pricing, or career risk).',
  };
}

// 12. Favor specific details over vague summaries across scenes
export function auditSpecificDetailOverSummary(
  scenes: DetailSceneInput[],
): SpecificDetailReport {
  const list = scenes || [];
  const concreteIds: string[] = [];
  const summaryIds: string[] = [];

  for (const sc of list) {
    const detail = (sc.concreteDetail || '').trim();
    if (!sc.isSummaryOnly && detail.length >= 6) {
      concreteIds.push(sc.id);
    } else {
      summaryIds.push(sc.id);
    }
  }

  const detailPct =
    list.length === 0 ? 100 : Math.round((concreteIds.length / list.length) * 100);

  return {
    concreteIds,
    summaryIds,
    detailPct,
    recommendation:
      summaryIds.length === 0
        ? 'Scenes ground the viewer in crisp, specific details.'
        : `Swap ${summaryIds.length} summary-heavy scene(s) for concrete numbers, names, or physical sights.`,
  };
}

// 13. Pay off an early planted detail in the ending with transformed meaning
export function validateEndingCallbackPayoff(input: {
  plantedDetail: string;
  closingEcho: string;
  reframesMeaning: boolean;
}): EndingCallbackReport {
  const hasPlantedDetail = (input.plantedDetail || '').trim().length >= 4;
  const hasClosingEcho = (input.closingEcho || '').trim().length >= 4;
  const reframesMeaning = Boolean(input.reframesMeaning);
  const valid = hasPlantedDetail && hasClosingEcho && reframesMeaning;

  return {
    hasPlantedDetail,
    hasClosingEcho,
    reframesMeaning,
    valid,
    recommendation: valid
      ? 'Ending callback lands with fresh, earned meaning.'
      : 'Plant a specific detail early and echo it at the close with a changed significance.',
  };
}

// 14. Prune tangents that do not push toward the Five-Second Moment
export function pruneTangentCutouts(scenes: TangentSceneInput[]): TangentPruneReport {
  const list = scenes || [];
  const keptIds: string[] = [];
  const tangentIds: string[] = [];

  for (const sc of list) {
    if (sc.advancesFiveSecondMoment) keptIds.push(sc.id);
    else tangentIds.push(sc.id);
  }

  const focusPct = list.length === 0 ? 100 : Math.round((keptIds.length / list.length) * 100);
  return {
    keptIds,
    tangentIds,
    focusPct,
    recommendation:
      tangentIds.length === 0
        ? 'Zero tangent bloat — every scene pulls toward the core moment.'
        : `Cut or compress ${tangentIds.length} tangent scene(s) that don’t serve the 5-second moment.`,
  };
}

// 15. Score opening empathy — establish shared curiosity or tension immediately
export function scoreAudienceEmpathyEntry(input: {
  namesSharedTension: boolean;
  avoidsCondescension: boolean;
  invitesViewerCuriosity: boolean;
}): AudienceEmpathyReport {
  const score =
    (input.namesSharedTension ? 40 : 0) +
    (input.avoidsCondescension ? 30 : 0) +
    (input.invitesViewerCuriosity ? 30 : 0);
  const strongEntry = score >= 75;

  return {
    score,
    strongEntry,
    recommendation: strongEntry
      ? 'Opening builds immediate viewer empathy and curiosity.'
      : 'Lead with a shared tension or honest question instead of talking down to the viewer.',
  };
}
