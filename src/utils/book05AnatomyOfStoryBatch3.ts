export interface MoralArgumentReport {
  hasCompetingPositions: boolean;
  testedThroughAction: boolean;
  score: number; // 0..100
  strongArgument: boolean;
  recommendation: string;
}

export interface SymbolNode {
  symbol: string;
  tiesToTheme: boolean;
  evolvesAcrossArc: boolean;
}

export interface SymbolWebReport {
  resonantSymbols: string[];
  weakSymbols: string[];
  resonancePct: number;
  recommendation: string;
}

export interface ArenaBoundaryReport {
  bounded: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface DriveAttackExchange {
  moveBy: 'protagonist' | 'opponent';
  escalatesStakes: boolean;
}

export interface DriveAttackReport {
  exchangeCount: number;
  hasBackAndForth: boolean;
  escalationPct: number;
  contested: boolean;
  recommendation: string;
}

export interface ApparentDefeatReport {
  positionPct: number;
  inWindow: boolean;
  forcesPivot: boolean;
  valid: boolean;
  recommendation: string;
}

// 11. Build a Moral Argument through competing choices and consequences, not a one-sided lecture
export function auditMoralArgumentDebate(input: {
  protagonistMoralStance: string;
  opponentMoralStance: string;
  testedByRealChoice: boolean;
}): MoralArgumentReport {
  const pro = (input.protagonistMoralStance || '').trim();
  const opp = (input.opponentMoralStance || '').trim();
  const hasCompetingPositions = pro.length >= 5 && opp.length >= 5 && pro.toLowerCase() !== opp.toLowerCase();
  const testedThroughAction = Boolean(input.testedByRealChoice);
  const score = (hasCompetingPositions ? 55 : 0) + (testedThroughAction ? 45 : 0);
  const strongArgument = hasCompetingPositions && testedThroughAction;

  return {
    hasCompetingPositions,
    testedThroughAction,
    score,
    strongArgument,
    recommendation: strongArgument
      ? 'Moral argument plays out cleanly through competing worldviews and real choices.'
      : 'Contrast two credible moral stances and force a choice that tests them.',
  };
}

// 12. Weave a Symbol Web where recurring visuals/motifs tie to theme and evolve
export function auditSymbolWebResonance(symbols: SymbolNode[]): SymbolWebReport {
  const list = symbols || [];
  const resonantSymbols: string[] = [];
  const weakSymbols: string[] = [];

  for (const s of list) {
    if (s.tiesToTheme && s.evolvesAcrossArc) resonantSymbols.push(s.symbol);
    else weakSymbols.push(s.symbol);
  }

  const resonancePct = list.length === 0 ? 100 : Math.round((resonantSymbols.length / list.length) * 100);
  return {
    resonantSymbols,
    weakSymbols,
    resonancePct,
    recommendation:
      weakSymbols.length === 0
        ? 'Symbol web reinforces and evolves the core theme.'
        : `Connect or evolve ${weakSymbols.length} decorative symbol(s) so their meaning shifts by the ending.`,
  };
}

// 13. Define clear Arena Boundaries so conflict stays concentrated like a pressure cooker
export function auditArenaBoundaryClarity(input: {
  arenaName: string;
  hasClearTimeOrScopeLimit: boolean;
  preventsSprawl: boolean;
}): ArenaBoundaryReport {
  const hasArena = (input.arenaName || '').trim().length >= 4;
  const score =
    (hasArena ? 40 : 0) +
    (input.hasClearTimeOrScopeLimit ? 30 : 0) +
    (input.preventsSprawl ? 30 : 0);
  const bounded = score >= 70;

  return {
    bounded,
    score,
    recommendation: bounded
      ? 'Story arena is tightly bounded, concentrating dramatic pressure.'
      : 'Narrow the arena (specific market, cycle, or venue) so tension doesn’t leak.',
  };
}

// 14. Track Drive & Opponent Counter-Attack exchanges so Act 2 is genuinely contested
export function scoreDriveAndAttackEscalation(
  exchanges: DriveAttackExchange[],
): DriveAttackReport {
  const list = exchanges || [];
  const exchangeCount = list.length;
  const hasPro = list.some((e) => e.moveBy === 'protagonist');
  const hasOpp = list.some((e) => e.moveBy === 'opponent');
  const hasBackAndForth = hasPro && hasOpp && exchangeCount >= 3;
  const escalating = list.filter((e) => e.escalatesStakes).length;
  const escalationPct = exchangeCount === 0 ? 0 : Math.round((escalating / exchangeCount) * 100);
  const contested = hasBackAndForth && escalationPct >= 60;

  return {
    exchangeCount,
    hasBackAndForth,
    escalationPct,
    contested,
    recommendation: contested
      ? 'Strong back-and-forth Drive and Counter-Attack escalation.'
      : 'Add direct opponent counter-moves that force the protagonist to adapt.',
  };
}

// 15. Land an Apparent Defeat (60%–82%) that forces a decisive strategic pivot
export function validateApparentDefeatPivot(input: {
  defeatSceneIndex: number;
  totalScenes: number;
  forcesNewStrategy: boolean;
}): ApparentDefeatReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.defeatSceneIndex) / total) * 100);
  const inWindow = positionPct >= 60 && positionPct <= 82;
  const forcesPivot = Boolean(input.forcesNewStrategy);
  const valid = inWindow && forcesPivot;

  return {
    positionPct,
    inWindow,
    forcesPivot,
    valid,
    recommendation: valid
      ? `Apparent Defeat hits at ${positionPct}% and drives a crisp strategic pivot.`
      : 'Place a convincing low-point defeat between 60%–82% that forces a new approach.',
  };
}
