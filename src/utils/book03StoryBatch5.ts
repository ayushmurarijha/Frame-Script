export interface WorldConsistencyReport {
  consistent: boolean;
  violationCount: number;
  score: number; // 0..100
  recommendation: string;
}

export interface CoincidenceBeat {
  sceneIndex: number;
  role: 'creates-problem' | 'solves-problem';
}

export interface CoincidenceAudit {
  hasDeusExMachina: boolean;
  flaggedIndices: number[];
  recommendation: string;
}

export interface SceneEntryExitInput {
  id: string;
  setupWords: number;
  coreWords: number;
  outroWords: number;
}

export interface SceneEntryExitReport {
  tightIds: string[];
  trimIds: string[];
  tightRatioPct: number;
}

export interface ProtagonistAgencyReport {
  activeSharePct: number;
  isActiveProtagonist: boolean;
  recommendation: string;
}

export interface ObligatoryScenesReport {
  fulfilled: string[];
  missing: string[];
  completionPct: number;
  ready: boolean;
}

// 21. Obey the internal rules of your story world; never break established logic
export function auditStoryWorldConsistency(input: {
  establishedRules: string[];
  ruleViolations: Array<{ rule: string; sceneIndex: number }>;
}): WorldConsistencyReport {
  const rulesCount = Math.max(1, (input.establishedRules || []).length);
  const violations = input.ruleViolations || [];
  const violationCount = violations.length;
  const score = Math.max(0, Math.round(100 - (violationCount / rulesCount) * 50));
  const consistent = violationCount === 0;
  return {
    consistent,
    violationCount,
    score,
    recommendation: consistent
      ? 'Internal logic holds across all established domain rules.'
      : `Resolve ${violationCount} rule violation(s) so credibility stays intact.`,
  };
}

// 22. Bring coincidence in early to trigger problems, never late to solve them
export function auditCoincidencePlacement(
  coincidences: CoincidenceBeat[],
  totalScenes: number,
): CoincidenceAudit {
  const total = Math.max(1, totalScenes);
  const flaggedIndices: number[] = [];

  for (const c of coincidences || []) {
    const positionRatio = c.sceneIndex / total;
    if (c.role === 'solves-problem' || positionRatio >= 0.5) {
      flaggedIndices.push(c.sceneIndex);
    }
  }

  const hasDeusExMachina = flaggedIndices.length > 0;
  return {
    hasDeusExMachina,
    flaggedIndices,
    recommendation: hasDeusExMachina
      ? 'Late or problem-solving coincidence detected — earn the resolution through prior setup.'
      : 'Coincidence placement is clean (early catalyst only).',
  };
}

// 23. Enter scenes late and leave early — trim setup and lingering exits
export function auditSceneEntryExit(scenes: SceneEntryExitInput[]): SceneEntryExitReport {
  const list = scenes || [];
  const tightIds: string[] = [];
  const trimIds: string[] = [];

  for (const sc of list) {
    const core = Math.max(1, sc.coreWords);
    const overhead = Math.max(0, sc.setupWords) + Math.max(0, sc.outroWords);
    if (overhead <= core * 0.4) {
      tightIds.push(sc.id);
    } else {
      trimIds.push(sc.id);
    }
  }

  const tightRatioPct = list.length === 0 ? 100 : Math.round((tightIds.length / list.length) * 100);
  return { tightIds, trimIds, tightRatioPct };
}

// 24. Keep the protagonist active — pursuing a goal rather than passively reacting
export function scoreProtagonistAgency(
  beats: Array<{ actorAction: 'active-pursuit' | 'passive-reaction' }>,
): ProtagonistAgencyReport {
  const list = beats || [];
  if (list.length === 0) {
    return { activeSharePct: 0, isActiveProtagonist: false, recommendation: 'Add beats to measure agency.' };
  }
  const activeCount = list.filter((b) => b.actorAction === 'active-pursuit').length;
  const activeSharePct = Math.round((activeCount / list.length) * 100);
  const isActiveProtagonist = activeSharePct >= 60;
  return {
    activeSharePct,
    isActiveProtagonist,
    recommendation: isActiveProtagonist
      ? 'Protagonist drives the narrative forward with clear agency.'
      : 'Convert passive reaction beats into deliberate strategic moves.',
  };
}

// 25. Fulfill genre expectations by delivering the obligatory payoff scenes
export function auditObligatoryScenes(
  expectedPayoffs: string[],
  deliveredPayoffs: string[],
): ObligatoryScenesReport {
  const expected = (expectedPayoffs || []).map((p) => p.trim()).filter(Boolean);
  const deliveredSet = new Set((deliveredPayoffs || []).map((p) => p.trim().toLowerCase()).filter(Boolean));

  const fulfilled: string[] = [];
  const missing: string[] = [];

  for (const item of expected) {
    if (deliveredSet.has(item.toLowerCase())) fulfilled.push(item);
    else missing.push(item);
  }

  const completionPct = expected.length === 0 ? 100 : Math.round((fulfilled.length / expected.length) * 100);
  return {
    fulfilled,
    missing,
    completionPct,
    ready: missing.length === 0,
  };
}
