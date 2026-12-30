export interface FinalLineEchoReport {
  hasEcho: boolean;
  reframed: boolean;
  valid: boolean;
  recommendation: string;
}

export interface BRollCueInput {
  id: string;
  motivatedByBeat: boolean;
}

export interface BRollMotivationReport {
  motivatedIds: string[];
  decorativeIds: string[];
  motivationPct: number;
  recommendation: string;
}

export interface TensionReleasePacingReport {
  cycleCount: number;
  releaseRatioPct: number;
  balanced: boolean;
  recommendation: string;
}

export interface AudienceStandInReport {
  score: number; // 0..100
  clearToOutsiders: boolean;
  recommendation: string;
}

export interface ExportNarrativeLockReport {
  ready: boolean;
  blockers: string[];
  recommendation: string;
}

// 41. Audit final-line echo so the closing reframes an earlier motif
export function auditFinalLineEcho(input: {
  openingOrMidMotif: string;
  closingLine: string;
  reframesMeaning: boolean;
}): FinalLineEchoReport {
  const motif = (input.openingOrMidMotif || '').trim().toLowerCase();
  const closing = (input.closingLine || '').trim();
  const hasEcho = motif.length >= 3 && closing.toLowerCase().includes(motif);
  const reframed = Boolean(input.reframesMeaning);
  const valid = closing.length >= 6 && (hasEcho || reframed);

  return {
    hasEcho,
    reframed,
    valid,
    recommendation: valid
      ? 'Closing line lands with an earned echo or reframed payoff.'
      : 'Tie the final line back to an earlier motif and reframe what it now means.',
  };
}

// 42. Check that B-roll cues are motivated by narrative beats rather than filler
export function auditBRollMotivation(
  cues: BRollCueInput[],
): BRollMotivationReport {
  const list = cues || [];
  const motivatedIds: string[] = [];
  const decorativeIds: string[] = [];

  for (const cue of list) {
    if (cue.motivatedByBeat) motivatedIds.push(cue.id);
    else decorativeIds.push(cue.id);
  }

  const motivationPct =
    list.length === 0 ? 100 : Math.round((motivatedIds.length / list.length) * 100);

  return {
    motivatedIds,
    decorativeIds,
    motivationPct,
    recommendation:
      decorativeIds.length === 0
        ? 'Every B-roll cut serves an explicit story beat.'
        : `Replace or cut decorative B-roll cue(s): ${decorativeIds.join(', ')}.`,
  };
}

// 43. Gate tension-release pacing so pressure breathes before the finale
export function auditTensionReleasePacing(input: {
  tensionBeats: number;
  releaseBeats: number;
}): TensionReleasePacingReport {
  const tensionBeats = Math.max(0, input.tensionBeats);
  const releaseBeats = Math.max(0, input.releaseBeats);
  const cycleCount = tensionBeats + releaseBeats;
  const releaseRatioPct =
    cycleCount === 0 ? 0 : Math.round((releaseBeats / cycleCount) * 100);
  const balanced =
    tensionBeats >= 2 && releaseBeats >= 1 && releaseRatioPct >= 15 && releaseRatioPct <= 50;

  return {
    cycleCount,
    releaseRatioPct,
    balanced,
    recommendation: balanced
      ? `Tension/release pacing is balanced (${releaseRatioPct}% release).`
      : 'Interleave brief release beats between rising tension segments to prevent fatigue.',
  };
}

// 44. Score outsider clarity so unfamiliar viewers grasp stakes without jargon overload
export function scoreAudienceStandInClarity(input: {
  definesKeyTerms: boolean;
  statesGoalPlainly: boolean;
  lowJargonDensity: boolean;
}): AudienceStandInReport {
  const score =
    (input.definesKeyTerms ? 35 : 0) +
    (input.statesGoalPlainly ? 35 : 0) +
    (input.lowJargonDensity ? 30 : 0);
  const clearToOutsiders = score >= 75;

  return {
    score,
    clearToOutsiders,
    recommendation: clearToOutsiders
      ? 'Narrative stays legible to an audience stand-in.'
      : 'Plainly define core terms and trim insider jargon before rendering.',
  };
}

// 45. Final narrative lock gate before FFmpeg/export pipeline runs
export function validateExportNarrativeLock(input: {
  hookReady: boolean;
  stakesEstablished: boolean;
  twistFair: boolean;
  endingBufferValid: boolean;
}): ExportNarrativeLockReport {
  const blockers: string[] = [];
  if (!input.hookReady) blockers.push('hook_not_ready');
  if (!input.stakesEstablished) blockers.push('stakes_missing');
  if (!input.twistFair) blockers.push('twist_parity_failed');
  if (!input.endingBufferValid) blockers.push('ending_buffer_invalid');

  const ready = blockers.length === 0;
  return {
    ready,
    blockers,
    recommendation: ready
      ? 'Narrative lock passed—safe to proceed to export.'
      : `Resolve narrative blockers before export: ${blockers.join(', ')}.`,
  };
}
