export interface ActionRealityGapResult {
  hasGap: boolean;
  expectationSignals: string[];
  twistSignals: string[];
  score: number; // 0..100
}

export type ValueCharge = 'positive' | 'negative' | 'neutral';

export interface SceneValueTurnAudit {
  sceneIndex: number;
  charge: ValueCharge;
  turnedFromPrevious: boolean;
}

export interface ShowDontTellReport {
  dramatizedRatioPct: number;
  tellingCount: number;
  showingCount: number;
  recommendation: string;
}

export interface RepeatedBeatFatigueResult {
  repeatedBeatKeys: string[];
  hasFatigue: boolean;
}

export interface IncitingIncidentAudit {
  triggeredEarly: boolean;
  incidentAtSec: number | null;
  recommendation: string;
}

// 1. Story is born in the gap where action collides with unexpected reality
export function analyzeActionRealityGap(narration: string): ActionRealityGapResult {
  const text = (narration || '').trim();
  const expectationSignals = Array.from(
    new Set((text.match(/\b(expected|planned|assumed|promised|projected|normal)\b/gi) || []).map((s) => s.toLowerCase())),
  );
  const twistSignals = Array.from(
    new Set((text.match(/\b(but|however|yet|paradox|instead|actually|surprisingly|par|lekin)\b/gi) || []).map((s) => s.toLowerCase())),
  );
  const hasGap = expectationSignals.length > 0 && twistSignals.length > 0;
  const score = Math.min(100, (hasGap ? 60 : 20) + twistSignals.length * 15 + expectationSignals.length * 10);
  return { hasGap, expectationSignals, twistSignals, score };
}

// 2. Every scene must turn a value charge (positive to negative or vice versa)
export function auditSceneValueTurns(charges: ValueCharge[]): SceneValueTurnAudit[] {
  const list = charges || [];
  return list.map((charge, idx) => {
    const prev = idx > 0 ? list[idx - 1] : undefined;
    const turnedFromPrevious =
      prev !== undefined &&
      prev !== 'neutral' &&
      charge !== 'neutral' &&
      prev !== charge;
    return { sceneIndex: idx, charge, turnedFromPrevious };
  });
}

// 3. Show, don't tell — dramatize points through vivid actions and examples
export function auditShowDontTellRatio(scenes: string[]): ShowDontTellReport {
  const list = (scenes || []).map((s) => (s || '').trim()).filter(Boolean);
  if (list.length === 0) {
    return { dramatizedRatioPct: 0, tellingCount: 0, showingCount: 0, recommendation: 'Add scenes to audit.' };
  }
  let showingCount = 0;
  let tellingCount = 0;
  for (const s of list) {
    const hasConcreteCue = /[$₹€£]?\d|\b(signed|bought|sold|filed|dropped|roared|built|lost|won)\b/i.test(s);
    if (hasConcreteCue) showingCount++;
    else tellingCount++;
  }
  const dramatizedRatioPct = Math.round((showingCount / list.length) * 100);
  return {
    dramatizedRatioPct,
    tellingCount,
    showingCount,
    recommendation:
      dramatizedRatioPct >= 60
        ? 'Strong dramatization — scenes ground claims in actions and numbers.'
        : 'Replace abstract assertions with concrete actions, filings, or numbers.',
  };
}

// 4. Obey the Law of Diminishing Returns: repeating the same beat weakens impact
export function detectRepeatedBeatFatigue(beatKeys: string[], maxConsecutive = 2): RepeatedBeatFatigueResult {
  const keys = (beatKeys || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const repeatedBeatKeys: string[] = [];
  let run = 1;
  for (let i = 1; i < keys.length; i++) {
    if (keys[i] === keys[i - 1]) {
      run++;
      if (run > maxConsecutive && !repeatedBeatKeys.includes(keys[i])) {
        repeatedBeatKeys.push(keys[i]);
      }
    } else {
      run = 1;
    }
  }
  return { repeatedBeatKeys, hasFatigue: repeatedBeatKeys.length > 0 };
}

// 5. Trigger the Inciting Incident early to disrupt the status quo
export function evaluateIncitingIncidentTiming(
  scenes: Array<{ startSec: number; text: string }>,
  maxEarlySec = 35,
): IncitingIncidentAudit {
  const triggerRe = /\b(crisis|collapse|ban|lawsuit|shock|crash|defeat|lost|auction|paradox|record)\b/i;
  const hit = (scenes || []).find((s) => triggerRe.test(s.text || ''));
  if (!hit) {
    return {
      triggeredEarly: false,
      incidentAtSec: null,
      recommendation: 'No clear inciting incident detected — introduce an early disruption.',
    };
  }
  const triggeredEarly = hit.startSec <= maxEarlySec;
  return {
    triggeredEarly,
    incidentAtSec: hit.startSec,
    recommendation: triggeredEarly
      ? `Inciting incident lands early at ${hit.startSec}s.`
      : `Inciting incident delayed until ${hit.startSec}s — pull the disruption inside the first ${maxEarlySec}s.`,
  };
}
