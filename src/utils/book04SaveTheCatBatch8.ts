export interface SmallTalkStripReport {
  cleanedLines: string[];
  strippedCount: number;
  isTight: boolean;
  recommendation: string;
}

export interface OneThingSceneInput {
  id: string;
  distinctIdeasCount: number;
}

export interface OneThingClarityReport {
  focusedIds: string[];
  overloadedIds: string[];
  focusPct: number;
  recommendation: string;
}

export interface WorldRulesSetupReport {
  score: number; // 0..100
  missingElements: string[];
  complete: boolean;
  recommendation: string;
}

export interface StasisDeathReport {
  urgent: boolean;
  tensionScore: number; // 0..100
  recommendation: string;
}

export interface TitleSellsMovieReport {
  wordCount: number;
  hasConcreteSubject: boolean;
  hasHookOrIrony: boolean;
  score: number; // 0..100
  recommendation: string;
}

const SMALL_TALK_RE =
  /^(?:hi|hello|hey|namaskar|welcome back|good morning|how are you|hope you(?:'re| are) doing well|thanks for tuning in|nice to see you)[\s,!.]*/i;

const TITLE_HOOK_RE =
  /\b(secret|paradox|crash|trap|truth|why|how|risk|mistake|hidden|billion|million|crore|collapse|end|war|bet|dark|real)\b|\?|\$|₹|%/i;

// 36. Cut "Hi, How Are You?" small talk — start every scene with active tension or info
export function stripHiHowAreYouDialogue(lines: string[]): SmallTalkStripReport {
  const cleanedLines: string[] = [];
  let strippedCount = 0;

  for (const raw of lines || []) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const cleaned = trimmed.replace(SMALL_TALK_RE, '').trim();
    if (cleaned !== trimmed) strippedCount++;
    if (cleaned.length > 0) cleanedLines.push(cleaned);
  }

  return {
    cleanedLines,
    strippedCount,
    isTight: strippedCount === 0,
    recommendation:
      strippedCount === 0
        ? 'Zero small-talk filler — lines open directly on substance.'
        : `Stripped ${strippedCount} greeting/small-talk opener(s) to sharpen entry pacing.`,
  };
}

// 37. "One Thing at a Time": keep each scene focused on 1 core idea so viewers never get lost
export function auditOneThingAtATime(
  scenes: OneThingSceneInput[],
  maxIdeasPerScene = 1,
): OneThingClarityReport {
  const list = scenes || [];
  const focusedIds: string[] = [];
  const overloadedIds: string[] = [];

  for (const sc of list) {
    if (Math.max(0, sc.distinctIdeasCount) <= maxIdeasPerScene) {
      focusedIds.push(sc.id);
    } else {
      overloadedIds.push(sc.id);
    }
  }

  const focusPct = list.length === 0 ? 100 : Math.round((focusedIds.length / list.length) * 100);
  return {
    focusedIds,
    overloadedIds,
    focusPct,
    recommendation:
      overloadedIds.length === 0
        ? 'Every scene lands one clean idea at a time.'
        : `Split ${overloadedIds.length} overloaded scene(s) so each beat carries a single clear point.`,
  };
}

// 38. Establish the Set-Up World Rules in Act 1 before launching into Act 2
export function auditSetUpWorldRules(input: {
  definesArena: boolean;
  definesCoreStakes: boolean;
  definesConstraintsOrRules: boolean;
  introducesKeyPlayers: boolean;
}): WorldRulesSetupReport {
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: 'Arena', ok: input.definesArena },
    { label: 'Core Stakes', ok: input.definesCoreStakes },
    { label: 'Constraints / Rules', ok: input.definesConstraintsOrRules },
    { label: 'Key Players', ok: input.introducesKeyPlayers },
  ];

  const missingElements = checks.filter((c) => !c.ok).map((c) => c.label);
  const score = Math.round(((checks.length - missingElements.length) / checks.length) * 100);
  const complete = missingElements.length === 0;

  return {
    score,
    missingElements,
    complete,
    recommendation: complete
      ? 'Act 1 cleanly establishes the world, players, rules, and stakes.'
      : `Clarify missing Act 1 setup element(s): ${missingElements.join(', ')}.`,
  };
}

// 39. "Stasis = Death": show why staying in the opening status quo is unsustainable
export function auditStasisEqualsDeath(input: {
  showsStatusQuoFlaw: boolean;
  hasCostOfInaction: boolean;
  triggersUrgencyToChange: boolean;
}): StasisDeathReport {
  const tensionScore =
    (input.showsStatusQuoFlaw ? 35 : 0) +
    (input.hasCostOfInaction ? 35 : 0) +
    (input.triggersUrgencyToChange ? 30 : 0);
  const urgent = tensionScore >= 70;

  return {
    urgent,
    tensionScore,
    recommendation: urgent
      ? 'Opening status quo feels unstable — viewers immediately feel why action is unavoidable.'
      : 'Show the cost of doing nothing so the opening doesn’t feel comfortable or static.',
  };
}

// 40. "The Title Sells the Movie": test whether the title clearly signals subject + hook
export function scoreTitleSellsTheMovie(title: string): TitleSellsMovieReport {
  const clean = (title || '').trim();
  const words = clean ? clean.split(/\s+/) : [];
  const wordCount = words.length;
  const hasConcreteSubject = words.some((w) => /^[A-Z0-9$₹]/.test(w) && w.length >= 2);
  const hasHookOrIrony = TITLE_HOOK_RE.test(clean);
  const punchyLength = wordCount >= 3 && wordCount <= 10;

  const score =
    (hasConcreteSubject ? 35 : 0) +
    (hasHookOrIrony ? 40 : 0) +
    (punchyLength ? 25 : wordCount > 0 ? 10 : 0);

  return {
    wordCount,
    hasConcreteSubject,
    hasHookOrIrony,
    score,
    recommendation:
      score >= 80
        ? 'Title immediately sells the premise with concrete subject and hook.'
        : 'Tighten to 3–10 words with a recognizable subject and an unmistakable hook/paradox.',
  };
}
