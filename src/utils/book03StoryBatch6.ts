export interface SubplotItem {
  id: string;
  label: string;
  intersectsMainPlot: boolean;
  contrastsControllingIdea: boolean;
}

export interface SubplotIntegrationReport {
  integratedIds: string[];
  disconnectedIds: string[];
  integrationPct: number;
  recommendation: string;
}

export interface MidpointShiftAudit {
  inMidpointWindow: boolean;
  shiftsStrategy: boolean;
  valid: boolean;
  recommendation: string;
}

export interface ActClimaxIrreversibilityAudit {
  irreversible: boolean;
  impactScore: number; // 0..100
  recommendation: string;
}

export type SuspenseMode = 'mystery' | 'suspense' | 'dramatic-irony';

export interface SuspenseClassification {
  mode: SuspenseMode;
  guidance: string;
}

export interface ResolutionClosureReport {
  closurePct: number;
  bloatedOutro: boolean;
  cleanEnding: boolean;
  recommendation: string;
}

// 26. Use subplots to contradict or complicate the central plot — never as disconnected filler
export function auditSubplotIntegration(subplots: SubplotItem[]): SubplotIntegrationReport {
  const list = subplots || [];
  const integratedIds: string[] = [];
  const disconnectedIds: string[] = [];

  for (const sp of list) {
    if (sp.intersectsMainPlot || sp.contrastsControllingIdea) {
      integratedIds.push(sp.id);
    } else {
      disconnectedIds.push(sp.id);
    }
  }

  const integrationPct = list.length === 0 ? 100 : Math.round((integratedIds.length / list.length) * 100);
  return {
    integratedIds,
    disconnectedIds,
    integrationPct,
    recommendation:
      disconnectedIds.length === 0
        ? 'All subplots reinforce or complicate the main arc.'
        : `Cut or weave ${disconnectedIds.length} disconnected subplot(s) into the main conflict.`,
  };
}

// 27. Anchor the middle with a Midpoint Shift that alters the protagonist's strategy
export function validateMidpointShift(input: {
  midpointSceneIndex: number;
  totalScenes: number;
  triggersStrategyChange: boolean;
}): MidpointShiftAudit {
  const total = Math.max(1, input.totalScenes);
  const ratio = input.midpointSceneIndex / total;
  const inMidpointWindow = ratio >= 0.4 && ratio <= 0.65;
  const shiftsStrategy = Boolean(input.triggersStrategyChange);
  const valid = inMidpointWindow && shiftsStrategy;

  return {
    inMidpointWindow,
    shiftsStrategy,
    valid,
    recommendation: valid
      ? 'Midpoint lands cleanly and redirects the second half.'
      : 'Place a major revelation between 40%–65% runtime that forces a new strategy.',
  };
}

// 28. Make every act climax an irreversible point-of-no-return
export function checkActClimaxIrreversibility(input: {
  canResetToStatusQuo: boolean;
  costPaid: boolean;
  raisesNextActStakes: boolean;
}): ActClimaxIrreversibilityAudit {
  const irreversible = !input.canResetToStatusQuo && input.costPaid;
  const impactScore =
    (!input.canResetToStatusQuo ? 45 : 0) +
    (input.costPaid ? 35 : 0) +
    (input.raisesNextActStakes ? 20 : 0);

  return {
    irreversible,
    impactScore,
    recommendation: irreversible
      ? 'Act climax burns the boats — the story cannot revert to its old baseline.'
      : 'Attach an irreversible cost so the act break genuinely locks in higher stakes.',
  };
}

// 29. Choose intentionally between Mystery, Suspense, and Dramatic Irony
export function classifySuspenseMode(input: {
  audienceKnowsSecret: boolean;
  protagonistKnowsSecret: boolean;
}): SuspenseClassification {
  if (input.audienceKnowsSecret && !input.protagonistKnowsSecret) {
    return {
      mode: 'dramatic-irony',
      guidance: 'Audience knows the danger ahead — lean into dread and anticipation.',
    };
  }
  if (!input.audienceKnowsSecret && input.protagonistKnowsSecret) {
    return {
      mode: 'mystery',
      guidance: 'Audience knows less — drip clues steadily without withholding unfairly.',
    };
  }
  return {
    mode: 'suspense',
    guidance: 'Audience and subject discover outcomes together — maximize real-time stakes.',
  };
}

// 30. Keep the Resolution brief — close major loops and land on a crisp new equilibrium
export function measureResolutionClosure(input: {
  openLoopsTotal: number;
  openLoopsClosed: number;
  resolutionSharePct: number; // % of total runtime after climax
}): ResolutionClosureReport {
  const total = Math.max(0, input.openLoopsTotal);
  const closed = Math.max(0, Math.min(total, input.openLoopsClosed));
  const closurePct = total === 0 ? 100 : Math.round((closed / total) * 100);
  const bloatedOutro = input.resolutionSharePct > 15;
  const cleanEnding = closurePct >= 80 && !bloatedOutro;

  return {
    closurePct,
    bloatedOutro,
    cleanEnding,
    recommendation: cleanEnding
      ? 'Resolution is tight and satisfies the core open loops.'
      : bloatedOutro
        ? 'Outro lingers past 15% of runtime — trim post-climax summary.'
        : 'Close remaining open loops before the final sign-off.',
  };
}
