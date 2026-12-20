import type { TranscriptChunk, WordTiming } from '../types/video';

const DIGIT_WORDS: Record<string, number> = {
  '0': 2, // zero / oh
  '1': 1,
  '2': 1,
  '3': 1,
  '4': 1,
  '5': 1,
  '6': 1,
  '7': 2,
  '8': 1,
  '9': 1,
};

/**
 * Normalizes a word token for cross-script matching (English, Hinglish, Hindi Devanagari).
 */
function normalizeToken(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u093C\u09BC\u0A3C]/g, '') // strip Indic nukta so ज़मीन === जमीन
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Produces a cross-script consonant phonetic skeleton supporting Latin (English/Hinglish),
 * Devanagari, Bengali, and Gurmukhi so ASR script switches remain tightly aligned.
 */
function indicAndLatinPhoneticSkeleton(raw: string): string {
  const norm = raw
    .normalize('NFKD')
    .replace(/[\u093C\u09BC\u0A3C\u09CD\u0A4D]/g, '')
    .toLowerCase();

  let out = '';
  for (let i = 0; i < norm.length; i++) {
    const cp = norm.codePointAt(i)!;
    if (cp > 0xffff) i++;

    if ((cp >= 0x30 && cp <= 0x39) || (cp >= 0x61 && cp <= 0x7a)) {
      out += String.fromCharCode(cp);
      continue;
    }

    let off = -1;
    if (cp >= 0x0900 && cp <= 0x097f) off = cp - 0x0900;
    else if (cp >= 0x0980 && cp <= 0x09ff) off = cp - 0x0980;
    else if (cp >= 0x0a00 && cp <= 0x0a7f) off = cp - 0x0a00;

    if (off >= 0) {
      if (off >= 0x66 && off <= 0x6f) out += String(off - 0x66);
      else if (off === 0x05 || off === 0x06) out += 'a';
      else if (off === 0x07 || off === 0x08 || off === 0x3f || off === 0x40) out += 'i';
      else if (off === 0x09 || off === 0x0a || off === 0x41 || off === 0x42) out += 'u';
      else if (off === 0x0f || off === 0x10 || off === 0x47 || off === 0x48) out += 'e';
      else if (off === 0x13 || off === 0x14 || off === 0x4b || off === 0x4c) out += 'o';
      else if (off === 0x15 || off === 0x16 || off === 0x58 || off === 0x59) out += 'k';
      else if (off === 0x17 || off === 0x18 || off === 0x5a) out += 'g';
      else if (off === 0x1a || off === 0x1b) out += 'c';
      else if (off === 0x1c || off === 0x1d || off === 0x5b) out += 'j';
      else if (off === 0x1f || off === 0x20 || off === 0x24 || off === 0x25) out += 't';
      else if (off === 0x21 || off === 0x22 || off === 0x26 || off === 0x27) out += 'd';
      else if (off === 0x19 || off === 0x1e || off === 0x23 || off === 0x28 || off === 0x02 || off === 0x70) out += 'n';
      else if (off === 0x2a || off === 0x2b || off === 0x5e) out += 'p';
      else if (off === 0x2c || off === 0x2d) out += 'b';
      else if (off === 0x2e) out += 'm';
      else if (off === 0x2f || off === 0x5f) out += 'y';
      else if (off === 0x30 || off === 0x5c || off === 0x5d) out += 'r';
      else if (off === 0x32 || off === 0x33) out += 'l';
      else if (off === 0x35) out += 'b';
      else if (off === 0x36 || off === 0x37 || off === 0x38) out += 's';
      else if (off === 0x39) out += 'h';
    }
  }

  return out
    .replace(/ph/g, 'p')
    .replace(/(sh|ch|kh|gh|jh|th|dh|bh)/g, (m) => m[0])
    .replace(/[wv]/g, 'b')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[aeiou]/g, '');
}

/**
 * Estimates spoken syllable duration weight for a word, including numbers, times (5:04),
 * initials (A. P. J.), acronyms (ISRO, AM), and English/Hinglish/Hindi vowel clusters.
 */
export function estimateWordSyllables(rawWord: string): number {
  const cleaned = rawWord.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!cleaned) return 1.0;

  // Time like 5:04 or 10:30
  if (/^\d{1,2}:\d{2}$/.test(cleaned)) {
    const [h, m] = cleaned.split(':');
    return Math.max(2.5, (Number(h) >= 10 ? 1.6 : 1.2) + (m.startsWith('0') ? 2.2 : 2.0));
  }

  // Year or multi-digit number like 1999, 2024, 100
  if (/^\d[\d,]*$/.test(cleaned)) {
    const digits = cleaned.replace(/,/g, '');
    if (digits.length === 4 && (digits.startsWith('19') || digits.startsWith('20'))) {
      return 4.2; // "nineteen ninety nine" / "twenty twenty four"
    }
    let sum = 0;
    for (const ch of digits) {
      sum += DIGIT_WORDS[ch] ?? 1.2;
    }
    return Math.max(1.2, Math.min(7, sum * 0.85));
  }

  // Short uppercase acronyms / initials like AM, PM, A., P., J., TV, AI, CEO
  if (/^[A-Z]{1,4}$/.test(cleaned)) {
    return Math.max(1.1, cleaned.length * 1.15);
  }

  // Devanagari / Hindi script syllable approximation
  if (/[\u0900-\u097F]/.test(cleaned)) {
    const matras = (cleaned.match(/[\u0905-\u0939\u093E-\u094C]/g) ?? []).length;
    return Math.max(1.2, matras * 0.65);
  }

  // English / Hinglish vowel-group syllable count
  const lower = cleaned.toLowerCase().replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  const vowelGroups = lower.match(/[aeiouy]{1,2}/g);
  const syllables = vowelGroups ? vowelGroups.length : 1;
  return Math.max(0.85, syllables * 0.85 + Math.min(cleaned.length, 14) * 0.08);
}

/**
 * Estimates punctuation pause weight trailing a word (supports English & Hindi danda ।).
 */
function getTrailingPauseStrength(rawWord: string): number {
  const trimmed = rawWord.trim();
  if (/[.!?।]["'”’)]*$/.test(trimmed)) return 3; // Major sentence break
  if (/[—–;:]["'”’)]*$/.test(trimmed)) return 2; // Clause / dash break
  if (/,["'”’)]*$/.test(trimmed)) return 1; // Comma break
  return 0;
}

interface SpeechPauseGap {
  centerSec: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  voicedBefore: number;
}

interface AnchorPoint {
  wordIdx: number;
  voicedPos: number;
  endSec: number;
  nextStartSec: number;
  fromTranscript?: boolean;
}

/**
 * Aligns spoken words from real-time model outputTranscription to target subtitle words
 * via monotonic Needleman-Wunsch DP so each ~1s transcript boundary maps to the exact subtitle word.
 */
function mapTranscriptBoundariesToTargetWords(
  targetWords: string[],
  chunks: TranscriptChunk[],
  lastVoicedSec: number,
): { boundaries: Array<{ wordIdx: number; startSec: number }>; matchedRatio: number; coverageRatio: number } {
  const cleanChunks: Array<{ startSec: number; words: string[] }> = [];
  for (const ch of chunks) {
    const cleanedText = (ch.text || '').replace(/<[^>]+>/g, ' ').trim();
    const words = cleanedText.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    // If a trailing chunk was flushed right at EOF (at or after lastVoicedSec), merge it into the previous chunk
    if (cleanChunks.length > 0 && ch.startSec >= lastVoicedSec - 0.12) {
      cleanChunks[cleanChunks.length - 1].words.push(...words);
    } else if (
      cleanChunks.length > 0 &&
      Math.abs(ch.startSec - cleanChunks[cleanChunks.length - 1].startSec) < 0.04
    ) {
      // Burst-flushed chunks sharing the same timestamp belong in one contiguous chunk
      cleanChunks[cleanChunks.length - 1].words.push(...words);
    } else {
      cleanChunks.push({
        startSec: Math.max(0, Math.min(lastVoicedSec, ch.startSec)),
        words,
      });
    }
  }

  if (cleanChunks.length < 2) return { boundaries: [], matchedRatio: 0, coverageRatio: 0 };

  const spokenWords: string[] = [];
  const chunkBoundaries: Array<{ spokenIdx: number; startSec: number }> = [];
  for (let c = 0; c < cleanChunks.length; c++) {
    if (c > 0 && spokenWords.length > 0) {
      chunkBoundaries.push({
        spokenIdx: spokenWords.length,
        startSec: cleanChunks[c].startSec,
      });
    }
    spokenWords.push(...cleanChunks[c].words);
  }

  if (spokenWords.length === 0 || targetWords.length === 0) {
    return { boundaries: [], matchedRatio: 0, coverageRatio: 0 };
  }

  const normTarget = targetWords.map(normalizeToken);
  const normSpoken = spokenWords.map(normalizeToken);
  const skelTarget = normTarget.map(indicAndLatinPhoneticSkeleton);
  const skelSpoken = normSpoken.map(indicAndLatinPhoneticSkeleton);
  const N = normTarget.length;
  const M = normSpoken.length;

  // Safety guard for very long scenes (keep DP compact)
  if (N * M > 40000) {
    return {
      boundaries: chunkBoundaries
        .map((b) => ({
          wordIdx: Math.round((b.spokenIdx / M) * N),
          startSec: b.startSec,
        }))
        .filter((a) => a.wordIdx > 0 && a.wordIdx < N),
      matchedRatio: Math.min(1, M / Math.max(1, N)),
      coverageRatio: Math.min(1, M / Math.max(1, N)),
    };
  }

  const scorePair = (ti: number, sj: number): number => {
    const a = normTarget[ti];
    const b = normSpoken[sj];
    if (!a || !b) return 0;
    if (a === b) return 4;
    const sa = skelTarget[ti];
    const sb = skelSpoken[sj];
    if (sa.length >= 2 && sa === sb) return 3;
    if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return 2;
    if (sa.length === 1 && sa === sb) return 1;
    return -1;
  };

  // DP table (N+1) x (M+1)
  const stride = M + 1;
  const dp = new Int32Array((N + 1) * stride);
  const dir = new Uint8Array((N + 1) * stride); // 1=diag, 2=up(skip target), 3=left(skip spoken)

  for (let i = 1; i <= N; i++) {
    dp[i * stride] = -i;
    dir[i * stride] = 2;
  }
  for (let j = 1; j <= M; j++) {
    dp[j] = -j;
    dir[j] = 3;
  }

  for (let i = 1; i <= N; i++) {
    const rowOff = i * stride;
    const prevOff = (i - 1) * stride;
    for (let j = 1; j <= M; j++) {
      const diag = dp[prevOff + (j - 1)] + scorePair(i - 1, j - 1);
      const up = dp[prevOff + j] - 1;
      const left = dp[rowOff + (j - 1)] - 1;
      if (diag >= up && diag >= left) {
        dp[rowOff + j] = diag;
        dir[rowOff + j] = 1;
      } else if (up >= left) {
        dp[rowOff + j] = up;
        dir[rowOff + j] = 2;
      } else {
        dp[rowOff + j] = left;
        dir[rowOff + j] = 3;
      }
    }
  }

  // Backtrack to map each spoken index j -> target word index i and track match fidelity
  const spokenToTarget = new Int32Array(M + 1).fill(-1);
  let i = N;
  let j = M;
  let matchedWordCount = 0;
  let maxMatchedTargetIdx = 0;
  spokenToTarget[M] = N;
  while (i > 0 || j > 0) {
    const move = dir[i * stride + j];
    if (move === 1 && i > 0 && j > 0) {
      if (scorePair(i - 1, j - 1) > 0) {
        matchedWordCount++;
        if (i > maxMatchedTargetIdx) maxMatchedTargetIdx = i;
      }
      spokenToTarget[j - 1] = i - 1;
      i--;
      j--;
    } else if (move === 2 && i > 0) {
      i--;
    } else if (j > 0) {
      spokenToTarget[j - 1] = i;
      j--;
    } else {
      break;
    }
  }
  spokenToTarget[0] = 0;

  // Fill any unmapped indices monotonically
  for (let k = 1; k <= M; k++) {
    if (spokenToTarget[k] === -1) {
      spokenToTarget[k] = spokenToTarget[k - 1];
    }
  }

  const mapped: Array<{ wordIdx: number; startSec: number }> = [];
  let lastWordIdx = 0;
  for (const b of chunkBoundaries) {
    const wIdx = Math.max(0, Math.min(N, spokenToTarget[b.spokenIdx]));
    if (wIdx > lastWordIdx && wIdx < N) {
      mapped.push({ wordIdx: wIdx, startSec: b.startSec });
      lastWordIdx = wIdx;
    }
  }

  return {
    boundaries: mapped,
    matchedRatio: matchedWordCount / Math.max(1, N),
    coverageRatio: maxMatchedTargetIdx / Math.max(1, N),
  };
}

/**
 * Analyzes an AudioBuffer's real 10ms RMS energy envelope AND (when available) Gemini Live's
 * real-time streamed outputTranscription timestamps to lock every spoken word to exact audio time.
 */
export function computeWordTimingsFromAudio(
  audioBuffer: AudioBuffer,
  text: string,
  transcriptChunks?: TranscriptChunk[],
): WordTiming[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const duration = Math.max(0.2, audioBuffer.duration);
  const sampleRate = audioBuffer.sampleRate;
  const mono = audioBuffer.getChannelData(0);
  const totalSamples = mono.length;

  // 10ms frame energy profile
  const frameSec = 0.01;
  const frameSize = Math.max(1, Math.round(sampleRate * frameSec));
  const numFrames = Math.max(1, Math.ceil(totalSamples / frameSize));
  const rms = new Float32Array(numFrames);

  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(totalSamples, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = mono[i];
      sumSq += v * v;
    }
    rms[f] = Math.sqrt(sumSq / Math.max(1, end - start));
  }

  // Compute robust noise floor (15th percentile) & speech peak (95th percentile)
  const sorted = Float32Array.from(rms).sort();
  const noiseFloor = sorted[Math.floor(numFrames * 0.15)] ?? 0;
  const speechPeak = sorted[Math.floor(numFrames * 0.95)] ?? 0.01;

  if (speechPeak < 0.0008) {
    return computeFallbackWordTimings(text, duration);
  }

  // Adaptive VAD threshold: softer edge threshold catches leading/trailing unvoiced consonants (s, f, h, th)
  // while activeThresh cleanly detects internal pause gaps between phrases.
  const edgeThresh = Math.max(noiseFloor * 1.85 + 0.001, speechPeak * 0.042);
  const activeThresh = Math.max(noiseFloor * 2.3 + 0.0018, speechPeak * 0.072);
  const rawVoiced = new Uint8Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    rawVoiced[f] = rms[f] >= activeThresh ? 1 : 0;
  }

  const voiced = Uint8Array.from(rawVoiced);
  let gapStart = -1;
  for (let f = 0; f < numFrames; f++) {
    if (rawVoiced[f] === 0) {
      if (gapStart === -1) gapStart = f;
    } else if (gapStart !== -1) {
      const gapLen = f - gapStart;
      if (gapStart > 0 && gapLen < 9) {
        for (let k = gapStart; k < f; k++) voiced[k] = 1;
      }
      gapStart = -1;
    }
  }

  // Locate actual active speech boundaries using edgeThresh so quiet opening consonants stay locked
  let firstVoiced = 0;
  while (firstVoiced < numFrames - 1 && rms[firstVoiced] < edgeThresh && voiced[firstVoiced] === 0) {
    firstVoiced++;
  }
  let lastVoiced = numFrames - 1;
  while (lastVoiced > firstVoiced && rms[lastVoiced] < edgeThresh && voiced[lastVoiced] === 0) {
    lastVoiced--;
  }
  for (let f = firstVoiced; f <= Math.min(numFrames - 1, firstVoiced + 3); f++) {
    if (rms[f] >= edgeThresh) voiced[f] = 1;
  }
  for (let f = Math.max(firstVoiced, lastVoiced - 3); f <= lastVoiced; f++) {
    if (rms[f] >= edgeThresh) voiced[f] = 1;
  }

  if (lastVoiced - firstVoiced < 8) {
    return computeFallbackWordTimings(text, duration);
  }

  const firstVoicedSec = firstVoiced * frameSec;
  const lastVoicedSec = Math.min(duration, (lastVoiced + 1) * frameSec);

  // Build cumulative voiced activity curve (advances during speech, stays flat during pauses)
  const cumVoiced = new Float64Array(numFrames + 1);
  for (let f = 0; f < numFrames; f++) {
    const energyWeight = voiced[f]
      ? 0.72 + 0.28 * Math.min(1.3, Math.sqrt(rms[f] / Math.max(0.001, speechPeak)))
      : 0;
    cumVoiced[f + 1] = cumVoiced[f] + energyWeight;
  }

  const totalVoiced = cumVoiced[numFrames];
  if (totalVoiced < 3) {
    return computeFallbackWordTimings(text, duration);
  }

  const secToVoiced = (sec: number): number => {
    const clampedSec = Math.max(firstVoicedSec, Math.min(lastVoicedSec, sec));
    const idx = Math.max(0, Math.min(numFrames, Math.round(clampedSec / frameSec)));
    return cumVoiced[idx];
  };

  const voicedToSec = (targetV: number): number => {
    const clamped = Math.max(0, Math.min(totalVoiced, targetV));
    let lo = firstVoiced;
    let hi = lastVoiced + 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumVoiced[mid] < clamped) lo = mid + 1;
      else hi = mid;
    }
    const frameIdx = Math.max(firstVoiced, Math.min(lastVoiced + 1, lo));
    if (frameIdx > 0 && cumVoiced[frameIdx] > cumVoiced[frameIdx - 1]) {
      const frac =
        (clamped - cumVoiced[frameIdx - 1]) / (cumVoiced[frameIdx] - cumVoiced[frameIdx - 1]);
      return Math.min(duration, (frameIdx - 1 + Math.max(0, Math.min(1, frac))) * frameSec);
    }
    return Math.min(duration, frameIdx * frameSec);
  };

  // Detect genuine internal silence gaps (>= 130ms) for punctuation clause anchoring
  const pauses: SpeechPauseGap[] = [];
  let pStart = -1;
  for (let f = firstVoiced; f <= lastVoiced; f++) {
    if (voiced[f] === 0) {
      if (pStart === -1) pStart = f;
    } else if (pStart !== -1) {
      const len = f - pStart;
      if (len >= 13) {
        pauses.push({
          startSec: pStart * frameSec,
          endSec: f * frameSec,
          centerSec: ((pStart + f) / 2) * frameSec,
          durationSec: len * frameSec,
          voicedBefore: cumVoiced[pStart],
        });
      }
      pStart = -1;
    }
  }

  const wordWeights = words.map(estimateWordSyllables);
  const cumWordWeight = new Float64Array(words.length + 1);
  for (let i = 0; i < words.length; i++) {
    cumWordWeight[i + 1] = cumWordWeight[i] + wordWeights[i];
  }
  const totalWordWeight = cumWordWeight[words.length] || 1;
  const usedPauseIndices = new Set<number>();

  // Base start & end anchors
  const baseAnchors: AnchorPoint[] = [
    {
      wordIdx: 0,
      voicedPos: 0,
      endSec: firstVoicedSec,
      nextStartSec: firstVoicedSec,
      fromTranscript: true,
    },
  ];

  // Stage 1: Real-time model outputTranscription macro anchors, adaptive-lag-corrected & sanity-bounded against
  // cumulative syllable expectation & real RMS pauses so buffered ASR lag or burst jitter never warps captions.
  if (transcriptChunks && transcriptChunks.length >= 2 && words.length >= 3) {
    const { boundaries: rawBoundaries, matchedRatio, coverageRatio } = mapTranscriptBoundariesToTargetWords(
      words,
      transcriptChunks,
      lastVoicedSec,
    );

    const lastChunkTime = transcriptChunks[transcriptChunks.length - 1]?.startSec ?? 0;
    const isTruncatedAsr =
      matchedRatio < 0.55 ||
      (coverageRatio < 0.72 && lastChunkTime < lastVoicedSec * 0.65);

    if (!isTruncatedAsr && rawBoundaries.length > 0) {
      // Self-calibrate any systematic ASR chunk arrival lag against expected voiced timing
      const lags = rawBoundaries
        .map((b) => {
          const expectedV = (cumWordWeight[b.wordIdx] / totalWordWeight) * totalVoiced;
          return b.startSec - voicedToSec(expectedV);
        })
        .sort((a, b) => a - b);
      const medianLag = lags[Math.floor(lags.length / 2)] ?? 0;
      const lagCorrectionSec = medianLag > 0.22 ? Math.min(0.48, medianLag - 0.08) : 0;

      let lastVoicedPos = 0;
      const maxTempoSlack = Math.max(10, totalVoiced * 0.08);
      const maxPauseSnapSlack = Math.max(22, totalVoiced * 0.24);

      for (const b of rawBoundaries) {
        const compensatedStartSec = Math.max(firstVoicedSec, b.startSec - lagCorrectionSec);
        const expectedV = (cumWordWeight[b.wordIdx] / totalWordWeight) * totalVoiced;
        const prevStrength = b.wordIdx > 0 ? getTrailingPauseStrength(words[b.wordIdx - 1]) : 0;

        let snappedGapIdx = -1;
        if (prevStrength > 0 && pauses.length > 0) {
          let bestScore = Infinity;
          for (let p = 0; p < pauses.length; p++) {
            if (usedPauseIndices.has(p)) continue;
            const gap = pauses[p];
            if (gap.voicedBefore <= lastVoicedPos + 1.5 || gap.voicedBefore >= totalVoiced - 1.5) {
              continue;
            }
            const voicedDist = Math.abs(gap.voicedBefore - expectedV);
            if (voicedDist > maxPauseSnapSlack) continue;
            // Combine proximity to expected syllable position & compensated ASR chunk onset
            const deltaSec = Math.abs(gap.startSec - compensatedStartSec);
            const score = voicedDist / Math.max(1, maxPauseSnapSlack) + Math.min(0.4, deltaSec * 0.25);
            if (score < bestScore) {
              bestScore = score;
              snappedGapIdx = p;
            }
          }
        }

        if (snappedGapIdx !== -1) {
          const gap = pauses[snappedGapIdx];
          usedPauseIndices.add(snappedGapIdx);
          baseAnchors.push({
            wordIdx: b.wordIdx,
            voicedPos: gap.voicedBefore,
            endSec: gap.startSec,
            nextStartSec: gap.endSec,
            fromTranscript: true,
          });
          lastVoicedPos = gap.voicedBefore;
        } else if (rawBoundaries.length >= 2) {
          // Do not insert an unpaused ASR anchor right next to a punctuation break that Stage 2 should snap cleanly
          const nearPunctuationBreak =
            (b.wordIdx > 1 && getTrailingPauseStrength(words[b.wordIdx - 2]) > 0) ||
            (b.wordIdx < words.length && getTrailingPauseStrength(words[b.wordIdx]) > 0);
          const rawV = secToVoiced(compensatedStartSec);
          if (
            !nearPunctuationBreak &&
            Math.abs(rawV - expectedV) <= maxTempoSlack &&
            rawV > lastVoicedPos + 1.5 &&
            rawV < totalVoiced - 1.5
          ) {
            const exactSec = voicedToSec(rawV);
            baseAnchors.push({
              wordIdx: b.wordIdx,
              voicedPos: rawV,
              endSec: exactSec,
              nextStartSec: exactSec,
              fromTranscript: true,
            });
            lastVoicedPos = rawV;
          }
        }
      }
    }
  }

  baseAnchors.push({
    wordIdx: words.length,
    voicedPos: totalVoiced,
    endSec: lastVoicedSec,
    nextStartSec: lastVoicedSec,
    fromTranscript: true,
  });

  // Stage 2: Refine punctuation breaks inside each anchor span against remaining acoustic pauses
  const anchors: AnchorPoint[] = [];
  for (let seg = 0; seg < baseAnchors.length - 1; seg++) {
    const left = baseAnchors[seg];
    const right = baseAnchors[seg + 1];
    anchors.push(left);

    const spanWords = right.wordIdx - left.wordIdx;
    const spanVoiced = right.voicedPos - left.voicedPos;
    if (spanWords < 2 || spanVoiced < 4 || pauses.length === 0) continue;

    let spanWeightSum = 0;
    for (let i = left.wordIdx; i < right.wordIdx; i++) spanWeightSum += wordWeights[i];
    spanWeightSum = spanWeightSum || 1;

    let cumW = 0;
    const candidateBreaks: Array<{ wordIdx: number; strength: number; expectedVoiced: number }> = [];
    for (let i = left.wordIdx; i < right.wordIdx - 1; i++) {
      cumW += wordWeights[i];
      const strength = getTrailingPauseStrength(words[i]);
      if (strength > 0) {
        candidateBreaks.push({
          wordIdx: i + 1,
          strength,
          expectedVoiced: left.voicedPos + (cumW / spanWeightSum) * spanVoiced,
        });
      }
    }

    if (candidateBreaks.length === 0) continue;

    const matchedLocal: AnchorPoint[] = [];
    const sortedBreaks = [...candidateBreaks].sort((a, b) => b.strength - a.strength);

    for (const brk of sortedBreaks) {
      let bestPauseIdx = -1;
      let bestScore = Infinity;
      const maxWindow = Math.max(
        18, // at least 180ms voiced tolerance
        spanVoiced * (brk.strength >= 3 ? 0.32 : brk.strength === 2 ? 0.25 : 0.18),
      );

      for (let p = 0; p < pauses.length; p++) {
        if (usedPauseIndices.has(p)) continue;
        const gap = pauses[p];
        if (gap.voicedBefore <= left.voicedPos + 1 || gap.voicedBefore >= right.voicedPos - 1) {
          continue;
        }
        const dist = Math.abs(gap.voicedBefore - brk.expectedVoiced);
        if (dist > maxWindow) continue;
        const score = dist / Math.max(1, maxWindow) - Math.min(0.4, gap.durationSec * 0.5);
        if (score < bestScore) {
          bestScore = score;
          bestPauseIdx = p;
        }
      }

      if (bestPauseIdx !== -1) {
        const gap = pauses[bestPauseIdx];
        usedPauseIndices.add(bestPauseIdx);
        matchedLocal.push({
          wordIdx: brk.wordIdx,
          voicedPos: gap.voicedBefore,
          endSec: gap.startSec,
          nextStartSec: gap.endSec,
        });
      }
    }

    matchedLocal.sort((a, b) => a.wordIdx - b.wordIdx);
    let lastV = left.voicedPos;
    for (const anc of matchedLocal) {
      if (anc.voicedPos > lastV + 0.8 && anc.voicedPos < right.voicedPos - 0.8) {
        anchors.push(anc);
        lastV = anc.voicedPos;
      }
    }
  }
  anchors.push(baseAnchors[baseAnchors.length - 1]);

  // Stage 3: Interpolate every word inside each anchor segment using cumulative voiced activity
  const timings: WordTiming[] = [];
  for (let seg = 0; seg < anchors.length - 1; seg++) {
    const left = anchors[seg];
    const right = anchors[seg + 1];
    const segStartWord = left.wordIdx;
    const segEndWord = right.wordIdx;
    if (segEndWord <= segStartWord) continue;

    let segWeightSum = 0;
    for (let i = segStartWord; i < segEndWord; i++) {
      segWeightSum += wordWeights[i];
    }
    segWeightSum = segWeightSum || 1;

    const segVoicedSpan = Math.max(0.01, right.voicedPos - left.voicedPos);
    let wCursor = 0;

    for (let i = segStartWord; i < segEndWord; i++) {
      const startV = left.voicedPos + (wCursor / segWeightSum) * segVoicedSpan;
      wCursor += wordWeights[i];
      const endV = left.voicedPos + (wCursor / segWeightSum) * segVoicedSpan;

      const startSec = i === segStartWord ? left.nextStartSec : voicedToSec(startV);
      const endSec = i === segEndWord - 1 ? right.endSec : voicedToSec(endV);

      timings.push({
        word: words[i],
        startSec: Number(Math.max(0, startSec).toFixed(3)),
        endSec: Number(Math.max(startSec + 0.04, endSec).toFixed(3)),
      });
    }
  }

  return timings;
}

/**
 * Fallback syllable-weighted word timings when no AudioBuffer is available yet.
 */
export function computeFallbackWordTimings(text: string, durationSec: number): WordTiming[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const safeDur = Math.max(0.5, durationSec);
  const weights = words.map((w) => {
    const base = estimateWordSyllables(w);
    const pause = getTrailingPauseStrength(w);
    return base + (pause >= 3 ? 1.4 : pause === 2 ? 0.9 : pause === 1 ? 0.5 : 0);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const lead = Math.min(0.08, safeDur * 0.03);
  const tail = Math.min(0.12, safeDur * 0.04);
  const activeSpan = Math.max(0.2, safeDur - lead - tail);

  let cursor = 0;
  return words.map((word, i) => {
    const startSec = lead + (cursor / totalWeight) * activeSpan;
    cursor += weights[i];
    const endSec = lead + (cursor / totalWeight) * activeSpan;
    return {
      word,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(Math.max(startSec + 0.04, endSec).toFixed(3)),
    };
  });
}

/**
 * Trims excessive dead silence at the beginning and end of an AudioBuffer
 * while preserving natural lead-in and tail padding (used for custom uploads & fallback slices).
 */
export function trimAudioBufferSilence(
  audioCtx: BaseAudioContext,
  buffer: AudioBuffer,
  leadPadSec = 0.045,
  tailPadSec = 0.12,
): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  if (totalSamples < sampleRate * 0.25) return buffer;

  const mono = buffer.getChannelData(0);
  const frameSize = Math.max(1, Math.round(sampleRate * 0.01));
  const numFrames = Math.ceil(totalSamples / frameSize);
  const rms = new Float32Array(numFrames);
  let maxRms = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(totalSamples, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = mono[i];
      sumSq += v * v;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[f] = val;
    if (val > maxRms) maxRms = val;
  }

  if (maxRms < 0.001) return buffer;
  const thresh = maxRms * 0.045;

  let startFrame = 0;
  while (startFrame < numFrames - 1 && rms[startFrame] < thresh) startFrame++;
  let endFrame = numFrames - 1;
  while (endFrame > startFrame + 1 && rms[endFrame] < thresh) endFrame--;

  const startSample = Math.max(0, startFrame * frameSize - Math.round(leadPadSec * sampleRate));
  const endSample = Math.min(
    totalSamples,
    (endFrame + 1) * frameSize + Math.round(tailPadSec * sampleRate),
  );

  if (startSample < sampleRate * 0.04 && totalSamples - endSample < sampleRate * 0.06) {
    return buffer;
  }

  const newLen = Math.max(Math.round(sampleRate * 0.2), endSample - startSample);
  const trimmed = audioCtx.createBuffer(buffer.numberOfChannels, newLen, sampleRate);
  const fadeSamples = Math.min(Math.round(sampleRate * 0.008), Math.floor(newLen / 4));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    for (let i = 0; i < newLen; i++) {
      let s = src[startSample + i] ?? 0;
      if (i < fadeSamples) s *= i / fadeSamples;
      if (i >= newLen - fadeSamples) s *= (newLen - 1 - i) / fadeSamples;
      dst[i] = s;
    }
  }
  return trimmed;
}
