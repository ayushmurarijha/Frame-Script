export interface LightingFramingAudit {
  ready: boolean;
  score: number; // 0..100
  adjustments: string[];
}

export interface BackgroundCueAudit {
  clean: boolean;
  hasNicheCue: boolean;
  warnings: string[];
}

export interface ShortsFunnelPlan {
  shortTitle: string;
  longFormTitle: string;
  hookSec: number;
  bridgeLine: string;
}

export interface LowViewResilienceReport {
  viewsLast30d: number;
  inSlowStretch: boolean;
  whyAnchor: string;
  nextAction: string;
}

export interface CommunityPollDraft {
  question: string;
  options: string[];
  valid: boolean;
}

// 31. Face a soft light source (like a window) for clean, flattering illumination
export function evaluateLightingAndFramingCues(input: {
  usesSoftFrontLight: boolean;
  harshBacklight: boolean;
  eyeLevelCamera: boolean;
}): LightingFramingAudit {
  const adjustments: string[] = [];
  if (!input.usesSoftFrontLight) adjustments.push('Face a soft window or diffused key light.');
  if (input.harshBacklight) adjustments.push('Reduce bright background/window glare behind you.');
  if (!input.eyeLevelCamera) adjustments.push('Raise camera to eye level for natural connection.');

  const score =
    (input.usesSoftFrontLight ? 45 : 0) +
    (!input.harshBacklight ? 25 : 0) +
    (input.eyeLevelCamera ? 30 : 0);

  return { ready: adjustments.length === 0, score, adjustments };
}

// 32. Clean up background and add subtle visual cues reinforcing your niche
export function auditNicheBackgroundCues(input: {
  clutterLevel: 'low' | 'medium' | 'high';
  nicheCues: string[];
}): BackgroundCueAudit {
  const cleanCues = Array.from(new Set((input.nicheCues || []).map((c) => c.trim()).filter(Boolean)));
  const warnings: string[] = [];
  if (input.clutterLevel === 'high') warnings.push('Background clutter is high — simplify behind the subject.');
  if (cleanCues.length === 0) warnings.push('Add at least one subtle niche cue (books, charts, hardware).');
  return { clean: input.clutterLevel !== 'high', hasNicheCue: cleanCues.length > 0, warnings };
}

// 33. Leverage YouTube Shorts as a discovery funnel to your long-form library
export function buildShortsToLongFormFunnel(input: {
  shortHook: string;
  longFormTitle: string;
  targetHookSec?: number;
}): ShortsFunnelPlan {
  const hookSec = Math.max(1, Math.min(5, Math.round(input.targetHookSec ?? 3)));
  const cleanLong = (input.longFormTitle || 'Full Breakdown').trim();
  return {
    shortTitle: `${(input.shortHook || 'Wait for this').trim()} #Shorts`,
    longFormTitle: cleanLong,
    hookSec,
    bridgeLine: `Full numbers & charts are in "${cleanLong}" — tap the related video link.`,
  };
}

// 34. Track your deeper "Why" to keep uploading during slow, low-view months
export function evaluateLowViewResilience(input: {
  viewsLast30d: number;
  baseline30dViews: number;
  channelWhy: string;
}): LowViewResilienceReport {
  const viewsLast30d = Math.max(0, input.viewsLast30d);
  const base = Math.max(1, input.baseline30dViews);
  const inSlowStretch = viewsLast30d < base * 0.7;
  const whyAnchor = (input.channelWhy || 'Teach compounding financial clarity in plain Hinglish').trim();
  return {
    viewsLast30d,
    inSlowStretch,
    whyAnchor,
    nextAction: inSlowStretch
      ? 'Stay anchored to your Why, audit packaging on the last 3 uploads, and ship on schedule.'
      : 'Momentum is steady — keep testing one packaging variable at a time.',
  };
}

// 35. Use Community polls and comments to validate future video ideas
export function buildCommunityValidationPoll(question: string, options: string[]): CommunityPollDraft {
  const q = (question || '').trim();
  const cleanOpts = Array.from(new Set((options || []).map((o) => o.trim()).filter(Boolean))).slice(0, 4);
  return {
    question: q,
    options: cleanOpts,
    valid: q.length >= 6 && cleanOpts.length >= 2,
  };
}
