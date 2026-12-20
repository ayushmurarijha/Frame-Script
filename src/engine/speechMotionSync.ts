import type { SceneItem } from '../types/video';

export interface BeatTimeWindow {
  index: number;
  startSec: number;
  endSec: number;
}

export interface SpeechMotionState {
  firstVoicedSec: number;
  lastVoicedSec: number;
  /** Progress 0..1 locked to active speech [firstVoicedSec .. lastVoicedSec] and holding cleanly during pauses. */
  speechProgress: number;
  /** Individual [startSec, endSec] windows mapped for each story beat. */
  beatWindows: BeatTimeWindow[];
  activeBeatIdx: number;
  /** 0..1 progress inside the currently active beat. */
  beatLocalProgress: number;
  /** Continuous 0..(beats.length-1) cursor locked to beat timings for smooth timeline/filmstrip gliding. */
  activeBeatFloat: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeWord(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u093C\u09BC\u0A3C]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Computes when voice truly begins and ends inside a scene.
 */
export function computeSpeechWindowBounds(
  scene: SceneItem,
  durationSec: number,
): { firstVoicedSec: number; lastVoicedSec: number } {
  const safeDur = Math.max(0.5, durationSec);
  const timings = scene.wordTimings;
  if (timings && timings.length > 0) {
    const first = clamp(timings[0].startSec, 0, Math.max(0, safeDur - 0.25));
    const last = clamp(
      timings[timings.length - 1].endSec,
      first + 0.25,
      safeDur,
    );
    return { firstVoicedSec: first, lastVoicedSec: last };
  }
  const first = Math.min(0.06, safeDur * 0.03);
  const last = Math.max(first + 0.25, safeDur - Math.min(0.12, safeDur * 0.04));
  return { firstVoicedSec: first, lastVoicedSec: last };
}

/**
 * Computes speech-driven progress 0..1:
 * holds at 0 before the first spoken word, advances along spoken word timings,
 * holds gently across internal silence gaps, and settles cleanly at 1 on final word end.
 */
export function computeSpeechSyncedProgress(
  scene: SceneItem,
  localTime: number,
  durationSec: number,
): number {
  const { firstVoicedSec, lastVoicedSec } = computeSpeechWindowBounds(scene, durationSec);
  if (localTime <= firstVoicedSec) return 0;
  if (localTime >= lastVoicedSec) return 1;

  const timings = scene.wordTimings;
  if (!timings || timings.length < 2) {
    return clamp(
      (localTime - firstVoicedSec) / Math.max(0.15, lastVoicedSec - firstVoicedSec),
      0,
      1,
    );
  }

  const N = timings.length;
  for (let i = 0; i < N; i++) {
    const w = timings[i];
    const next = timings[i + 1];
    if (localTime <= w.endSec) {
      const span = Math.max(0.03, w.endSec - w.startSec);
      const frac = clamp((localTime - w.startSec) / span, 0, 1);
      return clamp((i + frac * 0.94) / N, 0, 1);
    }
    if (next && localTime < next.startSec) {
      // Gentle micro-creep during pause gap so animation never stalls stiffly yet doesn't overtake next word
      const gap = Math.max(0.02, next.startSec - w.endSec);
      const gapFrac = clamp((localTime - w.endSec) / gap, 0, 1);
      return clamp((i + 0.94 + gapFrac * 0.06) / N, 0, 1);
    }
  }
  return 1;
}

/**
 * Computes unified speech-locked beat windows + active beat cursor for all motion templates.
 */
export function computeSpeechMotionState(
  scene: SceneItem,
  localTime: number,
  durationSec: number,
  beats: string[],
): SpeechMotionState {
  const { firstVoicedSec, lastVoicedSec } = computeSpeechWindowBounds(scene, durationSec);
  const speechProgress = computeSpeechSyncedProgress(scene, localTime, durationSec);
  const count = Math.max(1, beats.length);
  const timings = scene.wordTimings;
  const activeSpan = Math.max(0.25, lastVoicedSec - firstVoicedSec);

  const beatStartWordIdx: number[] = new Array(count).fill(0);
  const beatStartSec: number[] = new Array(count).fill(firstVoicedSec);

  if (timings && timings.length >= count && count > 1) {
    const normTimings = timings.map((t) => normalizeWord(t.word));
    let searchFrom = 0;

    for (let b = 1; b < count; b++) {
      const expectedIdx = Math.round((b / count) * timings.length);
      const beatTokens = beats[b]
        .split(/\s+/)
        .map(normalizeWord)
        .filter((tok) => tok.length >= 3 || /^\d+$/.test(tok));

      let matchedIdx = -1;
      const winMin = Math.max(searchFrom + 1, expectedIdx - Math.max(2, Math.floor(timings.length * 0.25)));
      const winMax = Math.min(timings.length - (count - b), expectedIdx + Math.max(2, Math.floor(timings.length * 0.25)));

      if (beatTokens.length > 0) {
        const tokenSet = new Set(beatTokens);
        for (let wi = winMin; wi <= winMax; wi++) {
          const wt = normTimings[wi];
          if (!wt) continue;
          if (
            tokenSet.has(wt) ||
            beatTokens.some(
              (bt) => bt.length >= 4 && wt.length >= 4 && (wt.startsWith(bt) || bt.startsWith(wt)),
            )
          ) {
            matchedIdx = wi;
            break;
          }
        }
      }

      const chosenIdx =
        matchedIdx !== -1
          ? matchedIdx
          : Math.max(searchFrom + 1, Math.min(timings.length - (count - b), expectedIdx));

      beatStartWordIdx[b] = chosenIdx;
      beatStartSec[b] = clamp(timings[chosenIdx].startSec - 0.04, firstVoicedSec, lastVoicedSec - 0.05);
      searchFrom = chosenIdx;
    }
  } else {
    for (let b = 1; b < count; b++) {
      beatStartSec[b] = firstVoicedSec + (b / count) * activeSpan;
    }
  }

  // Enforce strictly non-decreasing beat start times with minimum readability gap
  beatStartSec[0] = firstVoicedSec;
  for (let b = 1; b < count; b++) {
    const minStart = beatStartSec[b - 1] + 0.14;
    const maxStart = lastVoicedSec - (count - b) * 0.14;
    beatStartSec[b] = clamp(beatStartSec[b], minStart, Math.max(minStart, maxStart));
  }

  const beatWindows: BeatTimeWindow[] = [];
  for (let b = 0; b < count; b++) {
    const startSec = beatStartSec[b];
    const endSec =
      b < count - 1
        ? Math.max(startSec + 0.12, beatStartSec[b + 1])
        : Math.max(startSec + 0.15, lastVoicedSec);
    beatWindows.push({ index: b, startSec, endSec });
  }

  let activeBeatIdx = 0;
  for (let b = 0; b < count; b++) {
    if (localTime >= beatWindows[b].startSec - 0.03) {
      activeBeatIdx = b;
    }
  }

  const curWin = beatWindows[activeBeatIdx];
  const beatSpan = Math.max(0.12, curWin.endSec - curWin.startSec);
  const beatLocalProgress = clamp((localTime - curWin.startSec) / beatSpan, 0, 1);

  // Smooth continuous float cursor centered around transitions between beat windows
  let activeBeatFloat = activeBeatIdx + beatLocalProgress;
  if (count === 1) {
    activeBeatFloat = 0;
  } else if (activeBeatIdx === count - 1) {
    activeBeatFloat = count - 1;
  } else {
    // Dwell firmly on the current beat during its first 72%, then glide briskly across final 28% into next beat
    const glide = clamp((beatLocalProgress - 0.72) / 0.28, 0, 1);
    const smoothGlide = glide < 0.5 ? 4 * glide * glide * glide : 1 - Math.pow(-2 * glide + 2, 3) / 2;
    activeBeatFloat = clamp(activeBeatIdx + smoothGlide, 0, count - 1);
  }

  return {
    firstVoicedSec,
    lastVoicedSec,
    speechProgress,
    beatWindows,
    activeBeatIdx,
    beatLocalProgress,
    activeBeatFloat,
  };
}

/**
 * Finds the exact spoken onset time for a callout stat / milestone badge (e.g. "1996", "$400M", "ISRO"),
 * falling back to the start of the first spoken word.
 */
export function computeCalloutTriggerTime(
  calloutStat: string | undefined,
  scene: SceneItem,
): number {
  const { firstVoicedSec } = computeSpeechWindowBounds(scene, Math.max(0.5, scene.duration));
  const clean = (calloutStat || '').trim();
  const timings = scene.wordTimings;
  if (!clean || !timings || timings.length === 0) {
    return Math.max(0, firstVoicedSec - 0.04);
  }

  const tokens = clean
    .split(/[\s·|—\-/,]+/)
    .map(normalizeWord)
    .filter((t) => /^\d+$/.test(t) || t.length >= 3);

  const numberTokens = tokens.filter((t) => /\d/.test(t));
  const searchOrder = [...numberTokens, ...tokens.filter((t) => !/\d/.test(t))];

  for (const target of searchOrder) {
    for (let i = 0; i < timings.length; i++) {
      const wt = normalizeWord(timings[i].word);
      if (!wt) continue;
      if (
        wt === target ||
        (target.length >= 3 && (wt.includes(target) || target.includes(wt)))
      ) {
        return Math.max(0, timings[i].startSec - 0.05);
      }
    }
  }

  return Math.max(0, firstVoicedSec - 0.04);
}
