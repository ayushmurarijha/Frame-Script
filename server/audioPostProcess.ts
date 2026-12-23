const PCM_SAMPLE_RATE = 24000;
const PCM_BYTES_PER_SAMPLE = 2; // 16-bit LE mono
const PCM_BYTE_RATE = PCM_SAMPLE_RATE * PCM_BYTES_PER_SAMPLE; // 48,000 bytes/sec

export interface TranscriptChunkTiming {
  startSec: number;
  text: string;
}

export interface PauseTrimResult {
  pcm: Buffer;
  transcriptChunks: TranscriptChunkTiming[];
  trimmedPauseCount: number;
  savedMs: number;
}

/**
 * Tightens awkward dead-air pauses (> maxGapMs, default 380ms) inside active speech
 * down to a brisk natural cadence (~keepGapMs, default 150ms) while shifting any
 * transcript chunk timestamps accurately so subtitles stay 100% speech-locked.
 */
export function tightenInternalPcmGaps(
  pcm: Buffer,
  transcriptChunks: TranscriptChunkTiming[],
  maxGapMs = 300,
  keepGapMs = 120,
): PauseTrimResult {
  const safePcm = pcm.length % 2 === 1 ? pcm.subarray(0, pcm.length - 1) : pcm;
  const frameMs = 10;
  const frameBytes = Math.round((PCM_BYTE_RATE * frameMs) / 1000); // 480 bytes
  const numFrames = Math.floor(safePcm.length / frameBytes);

  if (numFrames < 60) {
    return { pcm: safePcm, transcriptChunks, trimmedPauseCount: 0, savedMs: 0 };
  }

  const rms = new Float32Array(numFrames);
  let maxRms = 0;
  const samplesPerFrame = frameBytes / 2;

  for (let f = 0; f < numFrames; f++) {
    const base = f * frameBytes;
    let sumSq = 0;
    for (let s = 0; s < samplesPerFrame; s++) {
      const val = safePcm.readInt16LE(base + s * 2) / 32768;
      sumSq += val * val;
    }
    const val = Math.sqrt(sumSq / samplesPerFrame);
    rms[f] = val;
    if (val > maxRms) maxRms = val;
  }

  if (maxRms < 0.002) {
    return { pcm: safePcm, transcriptChunks, trimmedPauseCount: 0, savedMs: 0 };
  }

  const silenceThresh = maxRms * 0.042;
  let firstVoiced = 0;
  while (firstVoiced < numFrames - 1 && rms[firstVoiced] < silenceThresh) firstVoiced++;
  let lastVoiced = numFrames - 1;
  while (lastVoiced > firstVoiced && rms[lastVoiced] < silenceThresh) lastVoiced--;

  const maxGapFrames = Math.max(20, Math.round(maxGapMs / frameMs));
  const keepFrames = Math.max(8, Math.round(keepGapMs / frameMs));
  const keepHeadFrames = Math.floor(keepFrames / 2);
  const keepTailFrames = keepFrames - keepHeadFrames;

  // Identify oversized internal silent intervals strictly between voiced phrases
  const removals: Array<{ startFrame: number; endFrame: number; removedSec: number }> = [];
  let gapStart = -1;
  for (let f = firstVoiced; f <= lastVoiced; f++) {
    if (rms[f] < silenceThresh) {
      if (gapStart === -1) gapStart = f;
    } else if (gapStart !== -1) {
      const gapLen = f - gapStart;
      if (gapLen > maxGapFrames) {
        const cutStart = gapStart + keepHeadFrames;
        const cutEnd = f - keepTailFrames;
        if (cutEnd > cutStart + 4) {
          removals.push({
            startFrame: cutStart,
            endFrame: cutEnd,
            removedSec: ((cutEnd - cutStart) * frameMs) / 1000,
          });
        }
      }
      gapStart = -1;
    }
  }

  if (removals.length === 0) {
    return { pcm: safePcm, transcriptChunks, trimmedPauseCount: 0, savedMs: 0 };
  }

  // Reassemble kept PCM slices with tiny 6ms anti-click blend across splices
  const keptSlices: Buffer[] = [];
  let cursorByte = 0;
  let totalRemovedMs = 0;
  const blendSamples = Math.round(PCM_SAMPLE_RATE * 0.006); // 6ms = 144 samples

  for (const rem of removals) {
    const remStartByte = rem.startFrame * frameBytes;
    const remEndByte = rem.endFrame * frameBytes;
    if (remStartByte > cursorByte) {
      const slice = Buffer.from(safePcm.subarray(cursorByte, remStartByte));
      // Gentle tail taper at cut edge
      const totalSliceSamples = slice.length / 2;
      const tailFade = Math.min(blendSamples, Math.floor(totalSliceSamples / 2));
      for (let i = 0; i < tailFade; i++) {
        const gain = i / Math.max(1, tailFade);
        const idx = (totalSliceSamples - 1 - i) * 2;
        const v = Math.round(slice.readInt16LE(idx) * gain);
        slice.writeInt16LE(Math.max(-32768, Math.min(32767, v)), idx);
      }
      keptSlices.push(slice);
    }
    totalRemovedMs += (rem.endFrame - rem.startFrame) * frameMs;
    cursorByte = remEndByte;
  }

  if (cursorByte < safePcm.length) {
    const tailSlice = Buffer.from(safePcm.subarray(cursorByte));
    const totalSliceSamples = tailSlice.length / 2;
    const headFade = Math.min(blendSamples, Math.floor(totalSliceSamples / 2));
    for (let i = 0; i < headFade; i++) {
      const gain = i / Math.max(1, headFade);
      const v = Math.round(tailSlice.readInt16LE(i * 2) * gain);
      tailSlice.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2);
    }
    keptSlices.push(tailSlice);
  }

  const compactedPcm = Buffer.concat(keptSlices);
  const newDurationSec = compactedPcm.length / PCM_BYTE_RATE;

  // Remap transcriptChunk startSec timestamps by subtracting earlier removed gaps
  const shiftedChunks = transcriptChunks.map((ch) => {
    let shift = 0;
    for (const rem of removals) {
      const remStartSec = (rem.startFrame * frameMs) / 1000;
      const remEndSec = (rem.endFrame * frameMs) / 1000;
      if (ch.startSec >= remEndSec) {
        shift += rem.removedSec;
      } else if (ch.startSec > remStartSec) {
        shift += ch.startSec - remStartSec;
      }
    }
    return {
      startSec: Number(Math.max(0, Math.min(newDurationSec, ch.startSec - shift)).toFixed(3)),
      text: ch.text,
    };
  });

  return {
    pcm: compactedPcm,
    transcriptChunks: shiftedChunks,
    trimmedPauseCount: removals.length,
    savedMs: Math.round(totalRemovedMs),
  };
}
