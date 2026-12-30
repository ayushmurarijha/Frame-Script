export interface TestingPoolReadiness {
  readyForVerdict: boolean;
  phase: 'core-testing-pool' | 'expanding-pool' | 'mature-sample';
  recommendation: string;
}

export interface ChannelFocusAudit {
  isTightlyFocused: boolean;
  dominantTopicSharePct: number;
  dominantTopic: string;
  recommendation: string;
}

export interface SecondaryLoopSpec {
  openAtSec: number;
  resolveAfterSec: number;
  loopQuestion: string;
  bridgeLine: string;
}

export interface PreambleStripResult {
  hadPreamble: boolean;
  removedPatterns: string[];
  cleanedOpening: string;
}

export interface PatternInterruptSlot {
  index: number;
  atSec: number;
  kind: 'zoom-pulse' | 'b-roll-cut' | 'stat-callout' | 'audio-sting';
}

const PREAMBLE_RE =
  /(?:^|\s)(?:hey\s+guys\s*,?\s*welcome\s+back(?:\s+to\s+(?:the\s+)?channel)?|welcome\s+back\s+to\s+my\s+channel|namaskar\s+dosto|aaj\s+ki\s+is\s+video\s+mein\s+hum\s+dekhenge)[!.,?\s]*/gi;

// 31. Understand the testing pool: YouTube tests uploads with core viewers before expanding
export function evaluateTestingPoolReadiness(input: {
  impressions: number;
  hoursSincePublish: number;
  minImpressions?: number;
  minHours?: number;
}): TestingPoolReadiness {
  const minImp = Math.max(100, input.minImpressions ?? 2500);
  const minHrs = Math.max(1, input.minHours ?? 12);
  const imp = Math.max(0, input.impressions);
  const hrs = Math.max(0, input.hoursSincePublish);

  if (imp < minImp || hrs < minHrs) {
    return {
      readyForVerdict: false,
      phase: 'core-testing-pool',
      recommendation: `Still inside core testing pool (${imp}/${minImp} impressions, ${hrs.toFixed(1)}h/${minHrs}h) — hold off on swapping.`,
    };
  }
  if (imp < minImp * 10) {
    return {
      readyForVerdict: true,
      phase: 'expanding-pool',
      recommendation: 'Expanding beyond core viewers — compare Browse CTR vs. returning-viewer CTR.',
    };
  }
  return {
    readyForVerdict: true,
    phase: 'mature-sample',
    recommendation: 'Mature distribution sample — use data-not-drama diagnostics for next packaging test.',
  };
}

// 32. Keep channel focus tight early so the recommendation engine knows who to serve
export function auditEarlyChannelFocus(
  recentTopics: string[],
  minDominantSharePct = 65,
): ChannelFocusAudit {
  const clean = (recentTopics || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (clean.length === 0) {
    return {
      isTightlyFocused: false,
      dominantTopicSharePct: 0,
      dominantTopic: 'none',
      recommendation: 'Tag recent uploads with a primary topic to track niche focus.',
    };
  }
  const counts = new Map<string, number>();
  for (const t of clean) counts.set(t, (counts.get(t) || 0) + 1);

  let dominantTopic = clean[0];
  let maxCount = 0;
  for (const [topic, count] of counts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      dominantTopic = topic;
    }
  }
  const dominantTopicSharePct = Math.round((maxCount / clean.length) * 100);
  const isTightlyFocused = dominantTopicSharePct >= minDominantSharePct;

  return {
    isTightlyFocused,
    dominantTopicSharePct,
    dominantTopic,
    recommendation: isTightlyFocused
      ? `Tight focus on "${dominantTopic}" (${dominantTopicSharePct}%) — recommendation engine has a clear signal.`
      : `Topic drift detected (${dominantTopicSharePct}% on "${dominantTopic}") — tighten recent uploads before branching out.`,
  };
}

// 33. Build anticipation mid-video by opening secondary loops before closing the first
export function buildSecondaryCuriosityLoop(input: {
  primaryLoopResolvedAtSec: number;
  secondaryQuestion: string;
  leadBeforeResolutionSec?: number;
}): SecondaryLoopSpec {
  const lead = Math.max(10, Math.min(90, input.leadBeforeResolutionSec ?? 30));
  const openAtSec = Math.max(15, Math.round(input.primaryLoopResolvedAtSec - lead));
  const resolveAfterSec = Math.max(openAtSec + 10, Math.round(input.primaryLoopResolvedAtSec + 20));
  let q = (input.secondaryQuestion || 'iska agla twist kya tha?').trim();
  if (!q.endsWith('?')) q += '?';

  return {
    openAtSec,
    resolveAfterSec,
    loopQuestion: q,
    bridgeLine: `Is jawab se pehle ek aur sawaal — ${q}`,
  };
}

// 34. Cut all preamble — skip channel trailers, long logos, and "Hey guys, welcome back."
export function stripVideoPreamble(openingText: string): PreambleStripResult {
  const raw = (openingText || '').trim();
  const removedPatterns = Array.from(
    new Set((raw.match(PREAMBLE_RE) || []).map((m) => m.trim()).filter(Boolean)),
  );
  if (removedPatterns.length === 0) {
    return { hadPreamble: false, removedPatterns: [], cleanedOpening: raw };
  }
  const cleanedOpening = raw.replace(PREAMBLE_RE, ' ').replace(/\s{2,}/g, ' ').trim();
  return { hadPreamble: true, removedPatterns, cleanedOpening };
}

// 35. Use pattern interrupts every few seconds to reset viewer focus
export function planPatternInterruptCadence(
  durationSec: number,
  intervalSec = 6,
): PatternInterruptSlot[] {
  const safeDur = Math.max(1, durationSec);
  const step = Math.max(2, Math.min(10, intervalSec));
  const kinds: PatternInterruptSlot['kind'][] = ['zoom-pulse', 'b-roll-cut', 'stat-callout', 'audio-sting'];
  const slots: PatternInterruptSlot[] = [];

  let t = step;
  let i = 0;
  while (t < safeDur) {
    slots.push({
      index: i + 1,
      atSec: Number(t.toFixed(1)),
      kind: kinds[i % kinds.length],
    });
    i++;
    t += step;
  }
  return slots;
}
