export interface PlotLinkSceneInput {
  id: string;
  causedByPrevious: boolean;
  escalatesCentralConflict: boolean;
}

export type PlotStructureType = 'organic' | 'hybrid' | 'episodic';

export interface OrganicPlotReport {
  plotType: PlotStructureType;
  causalLinkPct: number;
  escalationPct: number;
  organicScore: number; // 0..100
  recommendation: string;
}

export interface HiddenOpponentRevealReport {
  positionPct: number;
  inWindow: boolean;
  valid: boolean;
  recommendation: string;
}

export interface PlanAdaptabilityReport {
  score: number; // 0..100
  adaptive: boolean;
  recommendation: string;
}

export interface SceneEntryInput {
  id: string;
  openingLine: string;
  startsMidAction: boolean;
}

export interface InMediaResReport {
  inMediaResIds: string[];
  sluggishIds: string[];
  entryRatePct: number;
  recommendation: string;
}

export interface SubtextExchangeInput {
  id: string;
  surfaceText: string;
  underlyingIntent: string;
}

export interface DialogueSubtextReport {
  subtextRichIds: string[];
  onTheNoseIds: string[];
  subtextPct: number;
  recommendation: string;
}

const SLUGGISH_ENTRY_RE =
  /^(?:before we begin|in this scene|first let'?s look at|it was a normal day|to start off|let'?s take a step back)\b/i;

// 31. Build an Organic Plot (cause-and-effect escalation) rather than an episodic list of events
export function classifyOrganicVsEpisodicPlot(
  scenes: PlotLinkSceneInput[],
): OrganicPlotReport {
  const list = scenes || [];
  if (list.length === 0) {
    return {
      plotType: 'episodic',
      causalLinkPct: 0,
      escalationPct: 0,
      organicScore: 0,
      recommendation: 'Add scenes to evaluate organic cause-and-effect plotting.',
    };
  }

  const subsequent = list.slice(1);
  const causalHits = subsequent.filter((s) => s.causedByPrevious).length;
  const causalLinkPct =
    subsequent.length === 0 ? 100 : Math.round((causalHits / subsequent.length) * 100);

  const escalationHits = list.filter((s) => s.escalatesCentralConflict).length;
  const escalationPct = Math.round((escalationHits / list.length) * 100);
  const organicScore = Math.round(causalLinkPct * 0.6 + escalationPct * 0.4);

  const plotType: PlotStructureType =
    organicScore >= 70 ? 'organic' : organicScore >= 40 ? 'hybrid' : 'episodic';

  return {
    plotType,
    causalLinkPct,
    escalationPct,
    organicScore,
    recommendation:
      plotType === 'organic'
        ? 'Tight organic plot — scenes grow directly out of prior consequences.'
        : 'Link loose scenes with explicit cause-and-effect consequences instead of standalone trivia.',
  };
}

// 32. Time the Hidden-Opponent reveal (45%–85%) with fair foreshadowing and retroactive reframe
export function auditHiddenOpponentRevealTiming(input: {
  revealSceneIndex: number;
  totalScenes: number;
  foreshadowedEarlier: boolean;
  reframesEarlierEvents: boolean;
}): HiddenOpponentRevealReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.revealSceneIndex) / total) * 100);
  const inWindow = positionPct >= 45 && positionPct <= 85;
  const valid = inWindow && input.foreshadowedEarlier && input.reframesEarlierEvents;

  return {
    positionPct,
    inWindow,
    valid,
    recommendation: valid
      ? `Hidden Opponent reveal hits cleanly at ${positionPct}% and reframes earlier clues.`
      : 'Foreshadow the hidden opposing force early and reveal it between 45%–85% to reframe the stakes.',
  };
}

// 33. Force Plan Modification — the first strategy should fail and push creative adaptation
export function scorePlanModificationAdaptability(input: {
  initialPlanFailed: boolean;
  heroAdaptsStrategy: boolean;
  adaptationCount: number;
}): PlanAdaptabilityReport {
  const adaptations = Math.max(0, input.adaptationCount);
  const score =
    (input.initialPlanFailed ? 35 : 0) +
    (input.heroAdaptsStrategy ? 40 : 0) +
    (adaptations >= 2 ? 25 : adaptations === 1 ? 15 : 0);
  const adaptive = input.initialPlanFailed && input.heroAdaptsStrategy && adaptations >= 1;

  return {
    score,
    adaptive,
    recommendation: adaptive
      ? 'Strong strategic adaptation — resistance forces the plan to evolve.'
      : 'Break the initial plan early so the subject must improvise under pressure.',
  };
}

// 34. Open scenes In Media Res — cut throat-clearing intros and drop straight into motion
export function validateSceneOpeningInMediaRes(scenes: SceneEntryInput[]): InMediaResReport {
  const list = scenes || [];
  const inMediaResIds: string[] = [];
  const sluggishIds: string[] = [];

  for (const sc of list) {
    const line = (sc.openingLine || '').trim();
    if (sc.startsMidAction && line.length >= 4 && !SLUGGISH_ENTRY_RE.test(line)) {
      inMediaResIds.push(sc.id);
    } else {
      sluggishIds.push(sc.id);
    }
  }

  const entryRatePct =
    list.length === 0 ? 100 : Math.round((inMediaResIds.length / list.length) * 100);

  return {
    inMediaResIds,
    sluggishIds,
    entryRatePct,
    recommendation:
      sluggishIds.length === 0
        ? 'Every scene opens cleanly in media res.'
        : `Trim slow setup openings on ${sluggishIds.length} scene(s) to enter mid-action.`,
  };
}

// 35. Layer Subtext into dialogue/quotes — avoid flat on-the-nose literalism
export function auditDialogueSubtextContrast(
  exchanges: SubtextExchangeInput[],
): DialogueSubtextReport {
  const list = exchanges || [];
  const subtextRichIds: string[] = [];
  const onTheNoseIds: string[] = [];

  const tokenize = (s: string) =>
    new Set(
      (s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    );

  for (const ex of list) {
    const surface = (ex.surfaceText || '').trim();
    const intent = (ex.underlyingIntent || '').trim();
    if (surface.length < 5 || intent.length < 5) {
      onTheNoseIds.push(ex.id);
      continue;
    }
    const a = tokenize(surface);
    const b = tokenize(intent);
    let shared = 0;
    for (const t of a) if (b.has(t)) shared++;
    const overlap = a.size === 0 || b.size === 0 ? 1 : shared / Math.max(1, Math.min(a.size, b.size));

    if (overlap < 0.7) subtextRichIds.push(ex.id);
    else onTheNoseIds.push(ex.id);
  }

  const subtextPct =
    list.length === 0 ? 100 : Math.round((subtextRichIds.length / list.length) * 100);

  return {
    subtextRichIds,
    onTheNoseIds,
    subtextPct,
    recommendation:
      onTheNoseIds.length === 0
        ? 'Quotes and dialogue carry strong subtext beneath the surface.'
        : `Sharpen ${onTheNoseIds.length} on-the-nose line(s) so public wording contrasts with hidden intent.`,
  };
}
