export interface SessionTimeChainInput {
  avgViewDurationSec: number;
  endScreenClickRatePct: number;
  nextVideoAvgViewDurationSec: number;
}

export interface SessionTimeChainResult {
  expectedSessionSec: number;
  sessionLiftPct: number;
  tier: 'binge-engine' | 'moderate-session' | 'single-video-exit';
  recommendation: string;
}

export interface OutroStripResult {
  hadTraditionalOutro: boolean;
  matchedPhrases: string[];
  cleanedOutro: string;
}

export interface NextVideoBridgeResult {
  bridgeText: string;
  hasQuestionMark: boolean;
  wordCount: number;
  estimatedSpeakSec: number;
}

export type VideoCycleStage = 'ideation' | 'packaging' | 'production' | 'post-mortem';

export interface VideoCycleTracker {
  projectTitle: string;
  currentStage: VideoCycleStage;
  completedStages: VideoCycleStage[];
}

export interface MobileThumbnailNoiseAudit {
  mobileReadable: boolean;
  scaledFontPx: number;
  warnings: string[];
}

const STAGE_ORDER: VideoCycleStage[] = ['ideation', 'packaging', 'production', 'post-mortem'];

const TRADITIONAL_OUTRO_RE =
  /(?:[,!\s]*(?:thanks?\s+for\s+watching|thank\s+you\s+for\s+watching|like\s*,?\s*share\s*(?:and\s*)?subscribe|don'?t\s+forget\s+to\s+subscribe|see\s+you\s+in\s+the\s+next\s+video|bye\s+guys|milte\s+hain\s+agle\s+video\s+mein|video\s+pasand\s+aaya\s+toh\s+like\s+karein)[!.,\s]*)/gi;

// 6. Optimize for session time
export function evaluateSessionTimeChain(input: SessionTimeChainInput): SessionTimeChainResult {
  const avd = Math.max(1, input.avgViewDurationSec);
  const ctrFrac = Math.min(100, Math.max(0, input.endScreenClickRatePct)) / 100;
  const nextAvd = Math.max(0, input.nextVideoAvgViewDurationSec);
  const expectedSessionSec = Number((avd + ctrFrac * nextAvd).toFixed(1));
  const sessionLiftPct = Number((((expectedSessionSec - avd) / avd) * 100).toFixed(1));

  let tier: SessionTimeChainResult['tier'] = 'single-video-exit';
  let recommendation = 'Add a strong end-screen bridge to keep viewers on your channel.';
  if (sessionLiftPct >= 15) {
    tier = 'binge-engine';
    recommendation = 'Strong session-time lift — keep linking this next-video pair.';
  } else if (sessionLiftPct >= 5) {
    tier = 'moderate-session';
    recommendation = 'Moderate session lift — sharpen the verbal handoff in the final 10 seconds.';
  }

  return { expectedSessionSec, sessionLiftPct, tier, recommendation };
}

// 7. Eliminate traditional outros ("Thanks for watching")
export function stripTraditionalOutro(outroText: string): OutroStripResult {
  const raw = (outroText || '').trim();
  const matchedPhrases = (raw.match(TRADITIONAL_OUTRO_RE) || [])
    .map((m) => m.replace(/^[,!.\s]+|[,!.\s]+$/g, '').trim())
    .filter(Boolean);

  if (matchedPhrases.length === 0) {
    return { hadTraditionalOutro: false, matchedPhrases: [], cleanedOutro: raw };
  }

  const cleanedOutro = raw
    .replace(TRADITIONAL_OUTRO_RE, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    hadTraditionalOutro: true,
    matchedPhrases,
    cleanedOutro,
  };
}

// 8. Bridge directly to the next video by opening a new question
export function buildNextVideoQuestionBridge(input: {
  currentTopic: string;
  nextVideoTitle: string;
  nextVideoCoreQuestion: string;
}): NextVideoBridgeResult {
  const topic = (input.currentTopic || 'is case study').trim();
  const nextTitle = (input.nextVideoTitle || 'agli video').trim();
  let question = (input.nextVideoCoreQuestion || 'iska agla move kya hoga?').trim();
  if (!question.endsWith('?')) question += '?';

  const bridgeText = `${topic} toh sirf shuruat thi — par ${question} Iska poora breakdown humne "${nextTitle}" mein kiya hai, screen par click karke abhi dekhein.`;
  const wordCount = bridgeText.split(/\s+/).filter(Boolean).length;
  const estimatedSpeakSec = Number((wordCount / 2.6).toFixed(1));

  return {
    bridgeText,
    hasQuestionMark: bridgeText.includes('?'),
    wordCount,
    estimatedSpeakSec,
  };
}

// 9. Follow the 4-stage video cycle: Ideation, Packaging, Production, Post-Mortem
export function createVideoCycleTracker(projectTitle: string): VideoCycleTracker {
  return {
    projectTitle: (projectTitle || 'Untitled Video').trim(),
    currentStage: 'ideation',
    completedStages: [],
  };
}

export function advanceVideoCycleStage(
  tracker: VideoCycleTracker,
  currentStageReady: boolean,
): { tracker: VideoCycleTracker; advanced: boolean; message: string } {
  if (!currentStageReady) {
    return {
      tracker,
      advanced: false,
      message: `Complete ${tracker.currentStage} deliverables before moving to the next stage.`,
    };
  }
  const idx = STAGE_ORDER.indexOf(tracker.currentStage);
  const completedStages = Array.from(new Set([...tracker.completedStages, tracker.currentStage]));
  if (idx >= STAGE_ORDER.length - 1) {
    return {
      tracker: { ...tracker, completedStages },
      advanced: false,
      message: 'All 4 stages completed (Post-Mortem logged).',
    };
  }
  const nextStage = STAGE_ORDER[idx + 1];
  return {
    tracker: { ...tracker, currentStage: nextStage, completedStages },
    advanced: true,
    message: `Advanced to ${nextStage}.`,
  };
}

// 10. Design thumbnails for mobile screens first
export function auditMobileThumbnailNoise(input: {
  elementCount: number;
  minSourceFontPx: number;
  sourceCanvasWidthPx?: number;
  mobileDisplayWidthPx?: number;
  tinyDetailCount?: number;
}): MobileThumbnailNoiseAudit {
  const srcW = Math.max(320, input.sourceCanvasWidthPx ?? 1280);
  const mobW = Math.max(120, input.mobileDisplayWidthPx ?? 320);
  const scaledFontPx = Number(((input.minSourceFontPx * mobW) / srcW).toFixed(1));
  const warnings: string[] = [];

  if (scaledFontPx < 14) {
    warnings.push(`Text shrinks to ${scaledFontPx}px on mobile (< 14px readability floor).`);
  }
  if (input.elementCount > 4) {
    warnings.push(`${input.elementCount} visual elements detected — trim to <= 4 to prevent mobile clutter.`);
  }
  if ((input.tinyDetailCount ?? 0) > 2) {
    warnings.push(`${input.tinyDetailCount} tiny details will turn into unreadable noise on mobile feeds.`);
  }

  return {
    mobileReadable: warnings.length === 0,
    scaledFontPx,
    warnings,
  };
}
