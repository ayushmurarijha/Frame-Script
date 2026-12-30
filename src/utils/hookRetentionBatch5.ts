export interface HookSceneLike {
  id: string;
  narration?: string;
  visualType?: string;
  selectedPhotoUrl?: string;
  duration?: number;
}

export interface Scene1PhotoLockResult {
  passed: boolean;
  severity: 'ok' | 'warning';
  message: string;
}

export interface GreetingStripResult {
  foundGreetings: string[];
  cleanedText: string;
  hadGreeting: boolean;
}

export interface HookZone15sResult {
  hookSceneIds: string[];
  coveredSec: number;
  hasBigNumber: boolean;
  hasStakesCue: boolean;
  status: 'strong' | 'needs-number' | 'needs-stakes' | 'weak';
  message: string;
}

export interface ParadoxScoreResult {
  score: number;
  matchedCues: string[];
  passed: boolean;
}

export interface VisualChangeFrequencyResult {
  avgSceneDurationSec: number;
  inTargetBand: boolean;
  staticWarnings: Array<{ sceneIndex: number; sceneId: string; durationSec: number; message: string }>;
}

const GREETING_RE =
  /^(?:\s*(?:namaskar\s+dosto(?:n)?|hello\s+(?:guys|friends|dosto(?:n)?|everyone)|hey\s+(?:guys|everyone|friends)|welcome\s+back(?:\s+to\s+(?:the|our|my)\s+channel)?|aaj\s+ke\s+is\s+video\s+mein\s+swagat\s+hai)[!.,:\-\s]*)+/i;

const BIG_NUMBER_RE = /(?:[$₹€£]\s*\d[\d,.]*|\b\d[\d,.]*\s*(?:%|percent|crore|lakh|billion|million|trillion|cr|b|m)\b)/i;
const STAKES_CUE_RE = /\b(loss|crash|bankrupt|risk|debt|billion|crore|trap|mistake|danger|barbaad|nuksaan|khatra|record|shock)\b/i;
const PARADOX_RE =
  /\b(lekin|magar|phir\s+bhi|ke\s+baad\s+bhi|baad\s+bhi|par\s+phir|despite|however|yet|even\s+though|still|instead|par\b)/gi;

// 21. Scene 1 Real-Photo Lock
export function checkScene1RealPhotoLock(scene1?: HookSceneLike): Scene1PhotoLockResult {
  if (!scene1) {
    return { passed: false, severity: 'warning', message: 'Scene 1 is missing.' };
  }
  if (scene1.visualType === 'stickman') {
    return {
      passed: false,
      severity: 'warning',
      message: 'Scene 1 (00:00) uses stickman. Switch to a real documentary photo (cinematic) to protect early retention.',
    };
  }
  const hasPhoto = Boolean((scene1.selectedPhotoUrl || '').trim());
  if (!hasPhoto) {
    return {
      passed: false,
      severity: 'warning',
      message: 'Scene 1 (00:00) has no documentary photo attached yet.',
    };
  }
  return { passed: true, severity: 'ok', message: 'Scene 1 locked to real documentary photo.' };
}

// 22. Zero-Greeting Auto-Stripper
export function detectAndStripOpeningGreetings(openingText: string): GreetingStripResult {
  const raw = (openingText || '').trim();
  const match = GREETING_RE.exec(raw);
  if (!match) {
    return { foundGreetings: [], cleanedText: raw, hadGreeting: false };
  }
  const cleanedText = raw.slice(match[0].length).trim();
  return {
    foundGreetings: [match[0].trim()],
    cleanedText,
    hadGreeting: true,
  };
}

// 23. 15-Second Hook Pacing Bar
export function evaluate15SecondHookZone(scenes: HookSceneLike[], windowSec = 15): HookZone15sResult {
  let elapsed = 0;
  const hookScenes: HookSceneLike[] = [];
  for (const sc of scenes) {
    if (elapsed >= windowSec) break;
    hookScenes.push(sc);
    elapsed += Math.max(0.5, Number(sc.duration || 4));
  }
  const combinedText = hookScenes.map((s) => s.narration || '').join(' ');
  const hasBigNumber = BIG_NUMBER_RE.test(combinedText);
  const hasStakesCue = STAKES_CUE_RE.test(combinedText);

  let status: HookZone15sResult['status'] = 'strong';
  let message = 'Strong 0:00-0:15 hook: big number and stakes land inside 15 seconds.';
  if (!hasBigNumber && !hasStakesCue) {
    status = 'weak';
    message = 'First 15s lacks both a concrete big number and clear stakes.';
  } else if (!hasBigNumber) {
    status = 'needs-number';
    message = 'First 15s has stakes, but add a concrete big number ($/₹/%) to anchor curiosity.';
  } else if (!hasStakesCue) {
    status = 'needs-stakes';
    message = 'First 15s has a number, but add a clear stakes/tension cue.';
  }

  return {
    hookSceneIds: hookScenes.map((s) => s.id),
    coveredSec: Number(Math.min(windowSec, elapsed).toFixed(1)),
    hasBigNumber,
    hasStakesCue,
    status,
    message,
  };
}

// 24. Paradox & Stakes Highlighter
export function scoreParadoxAndStakes(openingScript: string): ParadoxScoreResult {
  const text = (openingScript || '').trim();
  const matchedCues = Array.from(new Set((text.match(PARADOX_RE) || []).map((m) => m.toLowerCase().trim())));
  const hasStakes = STAKES_CUE_RE.test(text);
  const score = Math.min(100, matchedCues.length * 35 + (hasStakes ? 30 : 0));
  return { score, matchedCues, passed: score >= 60 };
}

// 25. Visual Change Frequency Meter
export function measureVisualChangeFrequency(
  scenes: HookSceneLike[],
  staticWarningSec = 10,
): VisualChangeFrequencyResult {
  if (scenes.length === 0) {
    return { avgSceneDurationSec: 0, inTargetBand: false, staticWarnings: [] };
  }
  const durs = scenes.map((s) => Math.max(0.5, Number(s.duration || 4)));
  const avgSceneDurationSec = Number((durs.reduce((a, b) => a + b, 0) / durs.length).toFixed(2));
  const staticWarnings: VisualChangeFrequencyResult['staticWarnings'] = [];
  scenes.forEach((s, idx) => {
    const d = durs[idx];
    if (d >= staticWarningSec) {
      staticWarnings.push({
        sceneIndex: idx,
        sceneId: s.id,
        durationSec: d,
        message: `Scene ${idx + 1} stays static for ${d}s (>= ${staticWarningSec}s retention warning).`,
      });
    }
  });
  return {
    avgSceneDurationSec,
    inTargetBand: avgSceneDurationSec >= 4 && avgSceneDurationSec <= 6,
    staticWarnings,
  };
}
