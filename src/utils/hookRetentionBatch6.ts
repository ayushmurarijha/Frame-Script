export interface RetentionSceneLike {
  id: string;
  narration?: string;
  visualType?: string;
  duration?: number;
  silentGapsSec?: number[];
}

export interface PatternInterruptSuggestion {
  sceneIndex: number;
  sceneId: string;
  timestampSec: number;
  suggestedCue: 'chart' | 'quote-card' | 'camera-zoom-in';
  reason: string;
}

export interface CuriosityLoopLink {
  questionSceneId: string;
  questionText: string;
  payoffSceneId: string | null;
  payoffSceneIndex: number | null;
  status: 'paid-off' | 'open-loop';
}

export interface DeadAirTrimPlan {
  sceneId: string;
  trimmedGapCount: number;
  timeSavedSec: number;
  tightenedGapsSec: number[];
}

export interface RewindSpikeSuggestion {
  sceneIndex: number;
  sceneId: string;
  figureCount: number;
  recommendedPauseSec: number;
  suggestStatCard: boolean;
}

export interface OutroBridgeResult {
  hasWeakOutro: boolean;
  suggestedBridge: string;
  endScreenSafeZone: { xPct: number; yPct: number; wPct: number; hPct: number };
}

const DATA_FIGURE_RE = /(?:[$₹€£]\s*\d[\d,.]*|\b\d[\d,.]*\s*%|\b\d[\d,.]*\s*(?:percent|crore|lakh|billion|million|cr|b|m)\b)/gi;
const WEAK_OUTRO_RE = /\b(thanks?\s+for\s+watching|like\s*,?\s*share\s*(?:and\s*)?subscribe|see\s+you\s+in\s+the\s+next\s+video|milte\s+hain\s+agle\s+video\s+mein)\b/i;

// 26. Pattern-Interrupt Cue Suggester (every 60-90s)
export function suggestPatternInterrupts(
  scenes: RetentionSceneLike[],
  intervalSec = 75,
): PatternInterruptSuggestion[] {
  const cues: Array<'chart' | 'quote-card' | 'camera-zoom-in'> = ['chart', 'quote-card', 'camera-zoom-in'];
  const results: PatternInterruptSuggestion[] = [];
  let elapsed = 0;
  let sinceLast = 0;
  let cueIdx = 0;

  scenes.forEach((sc, idx) => {
    const dur = Math.max(0.5, Number(sc.duration || 4));
    const isInterrupt = sc.visualType === 'stat-card' || sc.visualType === 'motion-story';
    if (isInterrupt) {
      sinceLast = 0;
    } else if (sinceLast >= intervalSec) {
      const suggestedCue = cues[cueIdx % cues.length];
      cueIdx++;
      results.push({
        sceneIndex: idx,
        sceneId: sc.id,
        timestampSec: Math.round(elapsed),
        suggestedCue,
        reason: `${Math.round(sinceLast)}s since last visual reset — insert a ${suggestedCue}.`,
      });
      sinceLast = 0;
    }
    elapsed += dur;
    sinceLast += dur;
  });

  return results;
}

// 27. Curiosity-Loop Tracker
export function trackCuriosityLoops(scenes: RetentionSceneLike[], introSceneLimit = 3): CuriosityLoopLink[] {
  const intro = scenes.slice(0, introSceneLimit);
  const body = scenes.slice(introSceneLimit);
  const links: CuriosityLoopLink[] = [];

  for (const sc of intro) {
    const text = (sc.narration || '').trim();
    if (!text.includes('?')) continue;
    const keywords = (text.toLowerCase().match(/[a-z]{4,}/g) || []).filter(
      (w) => !['kaise', 'kyun', 'what', 'when', 'where', 'which', 'about', 'their', 'there'].includes(w),
    );
    let payoffIdx = -1;
    for (let i = 0; i < body.length; i++) {
      const bodyText = (body[i].narration || '').toLowerCase();
      if (keywords.some((kw) => bodyText.includes(kw))) {
        payoffIdx = i + introSceneLimit;
      }
    }
    links.push({
      questionSceneId: sc.id,
      questionText: text.slice(0, 90),
      payoffSceneId: payoffIdx >= 0 ? scenes[payoffIdx].id : null,
      payoffSceneIndex: payoffIdx >= 0 ? payoffIdx : null,
      status: payoffIdx >= 0 ? 'paid-off' : 'open-loop',
    });
  }
  return links;
}

// 28. Smart Dead-Air & Pause Trimmer (> 0.35s)
export function computeDeadAirTrimPlan(
  scenes: RetentionSceneLike[],
  thresholdSec = 0.35,
  targetPauseSec = 0.22,
): DeadAirTrimPlan[] {
  return scenes.map((sc) => {
    const gaps = sc.silentGapsSec || [];
    let trimmedGapCount = 0;
    let timeSavedSec = 0;
    const tightenedGapsSec = gaps.map((g) => {
      if (g > thresholdSec) {
        trimmedGapCount++;
        timeSavedSec += g - targetPauseSec;
        return targetPauseSec;
      }
      return g;
    });
    return {
      sceneId: sc.id,
      trimmedGapCount,
      timeSavedSec: Number(timeSavedSec.toFixed(2)),
      tightenedGapsSec,
    };
  });
}

// 29. Mid-Video Rewind-Spike Prep
export function detectRewindSpikeCandidates(scenes: RetentionSceneLike[]): RewindSpikeSuggestion[] {
  const results: RewindSpikeSuggestion[] = [];
  scenes.forEach((sc, idx) => {
    const matches = (sc.narration || '').match(DATA_FIGURE_RE) || [];
    if (matches.length >= 2) {
      results.push({
        sceneIndex: idx,
        sceneId: sc.id,
        figureCount: matches.length,
        recommendedPauseSec: 0.5,
        suggestStatCard: sc.visualType !== 'stat-card',
      });
    }
  });
  return results;
}

// 30. Seamless Outro-to-Next-Video Bridge
export function buildOutroBridgeAndSafeZone(
  outroNarration: string,
  nextTopicTitle = 'hamari agli case study',
): OutroBridgeResult {
  const hasWeakOutro = WEAK_OUTRO_RE.test(outroNarration || '');
  const suggestedBridge = `Isi strategy ka asli test tab hua jab market crash aaya — ${nextTopicTitle} mein humne wahi breakdown kiya hai, screen par click karke abhi dekhein.`;
  return {
    hasWeakOutro,
    suggestedBridge,
    endScreenSafeZone: { xPct: 58, yPct: 18, wPct: 38, hPct: 58 },
  };
}
