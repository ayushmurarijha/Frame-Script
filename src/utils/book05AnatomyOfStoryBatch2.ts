export interface SevenKeyStepsInput {
  hasWeaknessAndNeed: boolean;
  hasDesire: boolean;
  hasOpponent: boolean;
  hasPlan: boolean;
  hasBattle: boolean;
  hasSelfRevelation: boolean;
  hasNewEquilibrium: boolean;
}

export interface SevenKeyStepsReport {
  completedCount: number;
  missingSteps: string[];
  score: number; // 0..100
  complete: boolean;
  recommendation: string;
}

export interface CharacterWebNode {
  name: string;
  role: 'hero' | 'opponent' | 'ally' | 'fake-ally-opponent' | 'subplot';
  coreValue: string;
}

export interface CharacterWebReport {
  distinctValueCount: number;
  duplicateValueNames: string[];
  contrastScore: number; // 0..100
  strongWeb: boolean;
  recommendation: string;
}

export interface GhostStoryWorldReport {
  linked: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface AllyTensionReport {
  addsFriction: boolean;
  hasHiddenAgendaOrChallenge: boolean;
  effective: boolean;
  recommendation: string;
}

export interface FourCornerNode {
  name: string;
  valueStance: string;
}

export interface FourCornerOppositionReport {
  cornerCount: number;
  distinctStanceCount: number;
  completeFourCorners: boolean;
  recommendation: string;
}

// 6. Lock in John Truby's 7 Key Steps of Story Structure
export function validateSevenKeyStepsSpine(input: SevenKeyStepsInput): SevenKeyStepsReport {
  const steps: Array<{ label: string; ok: boolean }> = [
    { label: 'Weakness & Need', ok: input.hasWeaknessAndNeed },
    { label: 'Desire', ok: input.hasDesire },
    { label: 'Opponent', ok: input.hasOpponent },
    { label: 'Plan', ok: input.hasPlan },
    { label: 'Battle', ok: input.hasBattle },
    { label: 'Self-Revelation', ok: input.hasSelfRevelation },
    { label: 'New Equilibrium', ok: input.hasNewEquilibrium },
  ];

  const missingSteps = steps.filter((s) => !s.ok).map((s) => s.label);
  const completedCount = steps.length - missingSteps.length;
  const score = Math.round((completedCount / steps.length) * 100);
  const complete = missingSteps.length === 0;

  return {
    completedCount,
    missingSteps,
    score,
    complete,
    recommendation: complete
      ? 'All 7 Truby structural steps are locked in place.'
      : `Add missing structural step(s): ${missingSteps.join(', ')}.`,
  };
}

// 7. Build a Character Web where every figure contrasts the others by role and value
export function auditCharacterWebContrast(nodes: CharacterWebNode[]): CharacterWebReport {
  const list = nodes || [];
  const seenValues = new Set<string>();
  const duplicateValueNames: string[] = [];

  for (const n of list) {
    const val = (n.coreValue || '').trim().toLowerCase();
    if (!val || seenValues.has(val)) {
      duplicateValueNames.push(n.name);
    } else {
      seenValues.add(val);
    }
  }

  const distinctValueCount = seenValues.size;
  const contrastScore =
    list.length === 0 ? 100 : Math.round((distinctValueCount / list.length) * 100);
  const strongWeb = list.length >= 2 && duplicateValueNames.length === 0;

  return {
    distinctValueCount,
    duplicateValueNames,
    contrastScore,
    strongWeb,
    recommendation: strongWeb
      ? 'Character web has crisp value contrast across every role.'
      : `Differentiate overlapping value stances for: ${duplicateValueNames.join(', ')}.`,
  };
}

// 8. Connect the protagonist's Ghost (past wound/history) to the opening Story World
export function auditGhostAndStoryWorldLink(input: {
  ghostEvent: string;
  openingWorldTrap: string;
  ghostCausesCurrentTrap: boolean;
}): GhostStoryWorldReport {
  const hasGhost = (input.ghostEvent || '').trim().length >= 6;
  const hasWorld = (input.openingWorldTrap || '').trim().length >= 6;
  const linked = hasGhost && hasWorld && input.ghostCausesCurrentTrap;
  const score = (hasGhost ? 35 : 0) + (hasWorld ? 35 : 0) + (input.ghostCausesCurrentTrap ? 30 : 0);

  return {
    linked,
    score,
    recommendation: linked
      ? 'Past Ghost directly explains the opening Story World trap.'
      : 'Tie the subject’s historical wound/precedent directly to why they are trapped at 0:00.',
  };
}

// 9. Give Allies and Fake-Ally Opponents real friction — never passive cheerleaders
export function auditAllyVsFakeAllyTension(input: {
  allyChallengesProtagonist: boolean;
  hasOwnIndependentGoal: boolean;
  isFakeAllyOpponent?: boolean;
}): AllyTensionReport {
  const addsFriction = input.allyChallengesProtagonist;
  const hasHiddenAgendaOrChallenge =
    input.hasOwnIndependentGoal || Boolean(input.isFakeAllyOpponent);
  const effective = addsFriction && hasHiddenAgendaOrChallenge;

  return {
    addsFriction,
    hasHiddenAgendaOrChallenge,
    effective,
    recommendation: effective
      ? 'Supporting ally/fake-ally adds genuine strategic tension.'
      : 'Give the ally their own independent agenda so they challenge the protagonist’s blind spots.',
  };
}

// 10. Map Four-Corner Opposition: 4 distinct players attacking the core value from different angles
export function auditFourCornerOpposition(
  corners: FourCornerNode[],
): FourCornerOppositionReport {
  const list = (corners || []).filter((c) => (c.name || '').trim().length > 0);
  const distinctStances = new Set(
    list.map((c) => (c.valueStance || '').trim().toLowerCase()).filter(Boolean),
  );
  const cornerCount = list.length;
  const distinctStanceCount = distinctStances.size;
  const completeFourCorners = cornerCount >= 4 && distinctStanceCount >= 4;

  return {
    cornerCount,
    distinctStanceCount,
    completeFourCorners,
    recommendation: completeFourCorners
      ? 'Full Four-Corner Opposition creates multi-dimensional conflict.'
      : `Expand to 4 distinct value corners (currently ${distinctStanceCount}/4 unique stances).`,
  };
}
