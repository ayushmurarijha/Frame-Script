import type { MusicMood } from '../types/video';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface MoodRecipe {
  bpm: number;
  chords: number[][]; // 4-bar chord progression in MIDI notes
  bassPattern: number[]; // step indices (16th notes per bar)
  arpPattern: number[]; // chord tone indices on 8th notes
  padWave: OscillatorType;
  keyWave: OscillatorType;
  drums: 'soft' | 'lofi' | 'upbeat' | 'tick' | 'pizzicato' | 'desi' | 'hype' | 'none';
  cutoffHz: number;
}

const MOOD_RECIPES: Record<Exclude<MusicMood, 'none'>, MoodRecipe> = {
  'desi-beat': {
    bpm: 122,
    // Raga Bhupali / pentatonic energetic intervals (D E F# A B)
    chords: [
      [50, 54, 57, 62], // D major
      [52, 57, 59, 64], // E/A lift
      [47, 50, 54, 59], // Bm
      [50, 57, 62, 66], // D bright
    ],
    bassPattern: [0, 3, 6, 8, 12, 14],
    arpPattern: [0, 2, 3, 2, 1, 3, 2, 0],
    padWave: 'triangle',
    keyWave: 'triangle',
    drums: 'desi',
    cutoffHz: 2600,
  },
  'viral-hype': {
    bpm: 128,
    chords: [
      [57, 60, 64, 69], // Am
      [53, 57, 60, 65], // F
      [55, 59, 62, 67], // G
      [52, 55, 59, 64], // Em
    ],
    bassPattern: [0, 3, 6, 8, 10, 14],
    arpPattern: [0, 2, 1, 3, 0, 3, 2, 1],
    padWave: 'sawtooth',
    keyWave: 'triangle',
    drums: 'hype',
    cutoffHz: 2500,
  },
  documentary: {
    bpm: 96,
    chords: [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [48, 52, 55, 60], // C
      [55, 59, 62, 67], // G
    ],
    bassPattern: [0, 8],
    arpPattern: [0, 2, 1, 3, 2, 1, 0, 2],
    padWave: 'triangle',
    keyWave: 'sine',
    drums: 'soft',
    cutoffHz: 1700,
  },
  cinematic: {
    bpm: 84,
    chords: [
      [50, 53, 57, 62], // Dm
      [46, 50, 53, 58], // Bb
      [48, 52, 55, 60], // C
      [50, 57, 60, 64], // Dm9
    ],
    bassPattern: [0, 12],
    arpPattern: [0, 1, 2, 3, 2, 1, 2, 3],
    padWave: 'sawtooth',
    keyWave: 'triangle',
    drums: 'soft',
    cutoffHz: 1400,
  },
  lofi: {
    bpm: 78,
    chords: [
      [53, 57, 60, 64, 67], // Fmaj9
      [52, 55, 59, 62, 67], // Em7
      [50, 53, 57, 60, 64], // Dm9
      [48, 52, 55, 59, 62], // Cmaj9
    ],
    bassPattern: [0, 6, 10],
    arpPattern: [0, 2, 3, 1, 4, 2, 1, 3],
    padWave: 'sine',
    keyWave: 'triangle',
    drums: 'lofi',
    cutoffHz: 1250,
  },
  upbeat: {
    bpm: 118,
    chords: [
      [60, 64, 67, 72], // C
      [55, 59, 62, 67], // G
      [57, 60, 64, 69], // Am
      [53, 57, 60, 65], // F
    ],
    bassPattern: [0, 4, 8, 12],
    arpPattern: [0, 1, 2, 3, 0, 2, 1, 3],
    padWave: 'triangle',
    keyWave: 'triangle',
    drums: 'upbeat',
    cutoffHz: 2400,
  },
  suspense: {
    bpm: 108,
    chords: [
      [45, 48, 52, 55], // Am
      [45, 48, 51, 57], // Adim color
      [41, 45, 48, 52], // Fmaj7
      [40, 44, 47, 52], // E
    ],
    bassPattern: [0, 3, 6, 8, 11, 14],
    arpPattern: [0, 1, 0, 2, 0, 1, 3, 2],
    padWave: 'sawtooth',
    keyWave: 'sine',
    drums: 'tick',
    cutoffHz: 1100,
  },
  comedy: {
    bpm: 122,
    chords: [
      [60, 64, 67], // C
      [62, 65, 69], // Dm
      [55, 59, 62], // G
      [60, 64, 67], // C
    ],
    bassPattern: [0, 4, 8, 12],
    arpPattern: [0, 2, 1, 2, 0, 1, 2, 1],
    padWave: 'sine',
    keyWave: 'triangle',
    drums: 'pizzicato',
    cutoffHz: 2600,
  },
  ambient: {
    bpm: 72,
    chords: [
      [55, 62, 64, 67], // G6
      [52, 59, 62, 67], // Em7
      [48, 55, 59, 64], // Cmaj7
      [50, 57, 62, 66], // D
    ],
    bassPattern: [0],
    arpPattern: [0, 3, 1, 2, 3, 1, 2, 0],
    padWave: 'sine',
    keyWave: 'sine',
    drums: 'none',
    cutoffHz: 1300,
  },
};

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 0.25): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function scheduleKick(ctx: OfflineAudioContext, dest: AudioNode, time: number, level: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(128, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);

  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.22);
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level: number,
  decay = 0.045,
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(6500, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.0008, time + decay);

  src.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + decay + 0.02);
}

function scheduleSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level: number,
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1600, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

  src.connect(bp);
  bp.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.16);
}

function scheduleTablaHit(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  freqStart: number,
  freqEnd: number,
  level: number,
  decay = 0.14,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freqStart, time);
  osc.frequency.exponentialRampToValueAtTime(freqEnd, time + decay * 0.75);

  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);
}

const musicLoopCache = new Map<Exclude<MusicMood, 'none'>, AudioBuffer>();

/**
 * Generates a rich, seamless 8-bar looping stereo studio background track AudioBuffer.
 * Because playback & export loop this exact bar-aligned buffer and apply dynamic fade-in/out,
 * it renders in <150ms, uses minimal RAM, and supports unlimited long videos (5–60+ minutes).
 */
export async function composeBackgroundMusic(
  mood: MusicMood,
  _durationSeconds?: number,
): Promise<AudioBuffer | null> {
  if (mood === 'none') return null;

  const cached = musicLoopCache.get(mood);
  if (cached) return cached;

  const recipe = MOOD_RECIPES[mood];
  const beatDur = 60 / recipe.bpm;
  const barDur = beatDur * 4;
  const step16 = beatDur / 4;
  const totalBars = 8; // Exact 2x 4-bar chord cycle for a seamless infinite loop
  const safeDuration = totalBars * barDur;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, Math.round(safeDuration * sampleRate), sampleRate);

  // Master warmth filter + steady level (fade-in/out applied dynamically at playback/export)
  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.setValueAtTime(recipe.cutoffHz, 0);
  masterFilter.Q.setValueAtTime(0.6, 0);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.75, 0);

  masterFilter.connect(masterGain);
  masterGain.connect(ctx.destination);

  const noiseBuf = createNoiseBuffer(ctx, 0.25);

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart >= safeDuration) break;

    const chord = recipe.chords[bar % recipe.chords.length];

    // 1. Warm sustained pad chord
    chord.forEach((midi, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      osc.type = recipe.padWave;
      osc.frequency.setValueAtTime(midiToFreq(midi), barStart);
      osc.detune.setValueAtTime((idx - 1.5) * 4.5, barStart);

      pan.pan.setValueAtTime((idx % 2 === 0 ? -1 : 1) * 0.24, barStart);

      const noteAmp = recipe.padWave === 'sawtooth' ? 0.055 : 0.095;
      gain.gain.setValueAtTime(0.0005, barStart);
      gain.gain.linearRampToValueAtTime(noteAmp, barStart + Math.min(0.45, barDur * 0.2));
      gain.gain.setValueAtTime(noteAmp * 0.85, barStart + barDur * 0.72);
      gain.gain.linearRampToValueAtTime(0.0005, barStart + barDur);

      osc.connect(gain);
      gain.connect(pan);
      pan.connect(masterFilter);
      osc.start(barStart);
      osc.stop(Math.min(safeDuration, barStart + barDur + 0.05));
    });

    // 2. Deep warm bassline
    const bassMidi = chord[0] - 12;
    recipe.bassPattern.forEach((step) => {
      const t = barStart + step * step16;
      if (t >= safeDuration) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = mood === 'suspense' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(midiToFreq(bassMidi), t);

      const noteLen = mood === 'comedy' ? step16 * 2.2 : step16 * 5;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + noteLen);

      osc.connect(gain);
      gain.connect(masterFilter);
      osc.start(t);
      osc.stop(Math.min(safeDuration, t + noteLen + 0.03));
    });

    // 3. Melodic felt-piano / pluck arpeggio
    recipe.arpPattern.forEach((toneIdx, i) => {
      const t = barStart + i * (beatDur / 2);
      if (t >= safeDuration) return;
      // Leave gentle breathing room on some beats for organic feel
      if (mood === 'ambient' && i % 2 === 1) return;

      const midi = chord[toneIdx % chord.length] + 12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      osc.type = recipe.keyWave;
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      pan.pan.setValueAtTime(((i % 4) - 1.5) * 0.2, t);

      const decay = mood === 'comedy' ? 0.16 : mood === 'upbeat' ? 0.28 : 0.48;
      const amp = mood === 'comedy' ? 0.14 : 0.095;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + decay);

      osc.connect(gain);
      gain.connect(pan);
      pan.connect(masterFilter);
      osc.start(t);
      osc.stop(Math.min(safeDuration, t + decay + 0.04));
    });

    // 4. Subtle percussion groove
    if (recipe.drums !== 'none') {
      for (let s = 0; s < 16; s++) {
        const t = barStart + s * step16;
        if (t >= safeDuration) break;

        if (recipe.drums === 'soft') {
          if (s === 0 || s === 10) scheduleKick(ctx, masterGain, t, 0.22);
          if (s % 4 === 2) scheduleHat(ctx, masterGain, noiseBuf, t, 0.035, 0.04);
        } else if (recipe.drums === 'lofi') {
          const swing = s % 2 === 1 ? step16 * 0.16 : 0;
          if (s === 0 || s === 10) scheduleKick(ctx, masterGain, t, 0.28);
          if (s === 4 || s === 12) scheduleSnare(ctx, masterGain, noiseBuf, t, 0.14);
          if (s % 2 === 0) scheduleHat(ctx, masterGain, noiseBuf, t + swing, 0.045, 0.04);
        } else if (recipe.drums === 'upbeat') {
          if (s === 0 || s === 8) scheduleKick(ctx, masterGain, t, 0.3);
          if (s === 4 || s === 12) scheduleSnare(ctx, masterGain, noiseBuf, t, 0.17);
          if (s % 2 === 0) scheduleHat(ctx, masterGain, noiseBuf, t, 0.05, 0.035);
        } else if (recipe.drums === 'tick') {
          if (s === 0 || s === 6) scheduleKick(ctx, masterGain, t, 0.22);
          if (s % 2 === 0) scheduleHat(ctx, masterGain, noiseBuf, t, s % 4 === 0 ? 0.07 : 0.03, 0.025);
        } else if (recipe.drums === 'pizzicato') {
          if (s === 0 || s === 8) scheduleKick(ctx, masterGain, t, 0.18);
          if (s === 4 || s === 12) scheduleHat(ctx, masterGain, noiseBuf, t, 0.06, 0.03);
        } else if (recipe.drums === 'desi') {
          // Energetic dholak / tabla bounce groove
          if (s === 0 || s === 6 || s === 10) scheduleKick(ctx, masterGain, t, 0.28);
          if (s === 2 || s === 8 || s === 14) scheduleTablaHit(ctx, masterGain, t, 294, 220, 0.16, 0.12);
          if (s === 4 || s === 12) {
            scheduleTablaHit(ctx, masterGain, t, 440, 392, 0.14, 0.09);
            scheduleSnare(ctx, masterGain, noiseBuf, t, 0.11);
          }
          if (s % 2 === 1) scheduleHat(ctx, masterGain, noiseBuf, t, 0.04, 0.03);
        } else if (recipe.drums === 'hype') {
          if (s === 0 || s === 6 || s === 8) scheduleKick(ctx, masterGain, t, 0.32);
          if (s === 4 || s === 12) scheduleSnare(ctx, masterGain, noiseBuf, t, 0.18);
          if (s % 2 === 0 || s === 15) scheduleHat(ctx, masterGain, noiseBuf, t, 0.055, 0.03);
        }
      }
    }
  }

  const rendered = await ctx.startRendering();
  musicLoopCache.set(mood, rendered);
  return rendered;
}

export async function decodeBase64Audio(
  audioCtx: BaseAudioContext,
  base64: string,
): Promise<AudioBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return audioCtx.decodeAudioData(bytes.buffer.slice(0));
}

function estimateSpokenWeight(text: string): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 4;
  let total = 0;
  for (const w of words) {
    const clean = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const vowels = clean.toLowerCase().match(/[aeiouy]{1,2}/g);
    const syl = /^\d{1,2}:\d{2}$/.test(clean)
      ? 3.8
      : /^\d{4}$/.test(clean)
        ? 4.2
        : /^[A-Z]{1,4}$/.test(clean)
          ? clean.length * 1.15
          : Math.max(1, vowels ? vowels.length : 1);
    let pause = 0;
    if (/[.!?]["'”’)]*$/.test(w)) pause = 2.0;
    else if (/[—–,;:]["'”’)]*$/.test(w)) pause = 0.8;
    total += syl + pause;
  }
  return Math.max(3, total);
}

/**
 * Splits a single continuous full-script TTS AudioBuffer into per-scene AudioBuffers
 * by locating the quietest natural pause valleys near each scene's proportional boundary.
 */
export function sliceAudioBufferIntoScenes(
  audioCtx: BaseAudioContext,
  fullBuffer: AudioBuffer,
  sceneTexts: string[],
): AudioBuffer[] {
  const count = sceneTexts.length;
  if (count === 0) return [];
  if (count === 1) return [fullBuffer];

  const sampleRate = fullBuffer.sampleRate;
  const totalSamples = fullBuffer.length;
  const numChannels = fullBuffer.numberOfChannels;
  const mono = fullBuffer.getChannelData(0);

  // Build 20ms RMS energy profile
  const frameSize = Math.max(1, Math.round(sampleRate * 0.02));
  const numFrames = Math.ceil(totalSamples / frameSize);
  const rms = new Float32Array(numFrames);
  let maxRms = 0.0001;

  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(totalSamples, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      sumSq += s * s;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[f] = val;
    if (val > maxRms) maxRms = val;
  }

  // Locate active speech start & end to make proportional estimates accurate
  const silenceThresh = maxRms * 0.045;
  let speechStartFrame = 0;
  while (speechStartFrame < numFrames - 1 && rms[speechStartFrame] < silenceThresh) {
    speechStartFrame++;
  }
  let speechEndFrame = numFrames - 1;
  while (speechEndFrame > speechStartFrame + 1 && rms[speechEndFrame] < silenceThresh) {
    speechEndFrame--;
  }

  const weights = sceneTexts.map(estimateSpokenWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const activeFrames = Math.max(count * 10, speechEndFrame - speechStartFrame);

  // Find optimal cut frames in silence valleys near proportional word-weighted boundaries
  const cutSamples: number[] = [0];
  let cumWeight = 0;
  let prevCutFrame = speechStartFrame;

  for (let i = 0; i < count - 1; i++) {
    cumWeight += weights[i];
    const remainingScenes = count - 1 - i;
    const targetFrame = Math.round(speechStartFrame + (cumWeight / totalWeight) * activeFrames);

    // Search ±26% of average scene frames around expected boundary
    const sceneFramesEst = Math.max(25, Math.round((weights[i] / totalWeight) * activeFrames));
    const searchRadius = Math.max(20, Math.round(sceneFramesEst * 0.35));
    const minFrame = Math.min(
      numFrames - remainingScenes * 12,
      Math.max(prevCutFrame + 15, targetFrame - searchRadius),
    );
    const maxFrame = Math.min(
      numFrames - remainingScenes * 12,
      Math.max(minFrame + 1, targetFrame + searchRadius),
    );

    let bestFrame = Math.max(minFrame, Math.min(maxFrame, targetFrame));
    let bestScore = Infinity;

    for (let f = minFrame; f <= maxFrame; f++) {
      // Average RMS over a 220ms window (11 frames) centered at f to lock onto paragraph pauses rather than tiny intra-word dips
      let localEnergy = 0;
      let localCount = 0;
      let quietFrames = 0;
      for (let k = -5; k <= 5; k++) {
        const idx = f + k;
        if (idx >= 0 && idx < numFrames) {
          localEnergy += rms[idx];
          if (rms[idx] < silenceThresh * 1.4) quietFrames++;
          localCount++;
        }
      }
      const normEnergy = localEnergy / Math.max(1, localCount) / maxRms;
      const pauseBonus = (quietFrames / Math.max(1, localCount)) * 0.45;
      const normDist = Math.abs(f - targetFrame) / Math.max(1, searchRadius);
      // Strongly prefer genuine paragraph pauses while staying close to the expected boundary
      const score = normEnergy * 3.5 - pauseBonus + normDist * 0.42;
      if (score < bestScore) {
        bestScore = score;
        bestFrame = f;
      }
    }

    prevCutFrame = bestFrame;
    cutSamples.push(Math.min(totalSamples, bestFrame * frameSize));
  }
  cutSamples.push(totalSamples);

  // Extract clean per-scene AudioBuffers with tiny 12ms anti-click fade at cut points
  const fadeSamples = Math.round(sampleRate * 0.012);
  const slices: AudioBuffer[] = [];

  for (let i = 0; i < count; i++) {
    const start = cutSamples[i];
    const end = Math.max(start + Math.round(sampleRate * 0.25), cutSamples[i + 1]);
    const safeEnd = Math.min(totalSamples, end);
    const len = Math.max(1, safeEnd - start);

    const sliceBuf = audioCtx.createBuffer(numChannels, len, sampleRate);
    for (let ch = 0; ch < numChannels; ch++) {
      const srcData = fullBuffer.getChannelData(ch);
      const dstData = sliceBuf.getChannelData(ch);
      for (let s = 0; s < len; s++) {
        let sample = srcData[start + s] ?? 0;
        if (i > 0 && s < fadeSamples) {
          sample *= s / fadeSamples;
        }
        if (i < count - 1 && s >= len - fadeSamples) {
          sample *= (len - 1 - s) / fadeSamples;
        }
        dstData[s] = sample;
      }
    }
    slices.push(sliceBuf);
  }

  return slices;
}

const sfxNoiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getOrMakeNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = sfxNoiseCache.get(ctx);
  if (existing) return existing;
  const buf = createNoiseBuffer(ctx, 0.45);
  sfxNoiseCache.set(ctx, buf);
  return buf;
}

/**
 * Schedules a subtle, crisp procedural transition sound effect (whoosh, film cut click, or warm swell)
 * on any AudioContext or OfflineAudioContext so live preview and MP4 export sound identical.
 */
export function scheduleTransitionSfx(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  transition: string = 'crossfade',
  volume = 0.45,
) {
  const safeVol = Math.max(0, Math.min(1, volume));
  if (safeVol <= 0.005 || time < 0) return;

  const noiseBuf = getOrMakeNoiseBuffer(ctx);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;

  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  if (transition === 'whip-pan' || transition === 'wipe-reveal') {
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, time);
    filter.frequency.setValueAtTime(320, time);
    filter.frequency.exponentialRampToValueAtTime(2200, time + 0.11);
    filter.frequency.exponentialRampToValueAtTime(420, time + 0.24);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.14 * safeVol, time + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.28);
  } else if (transition === 'zoom-cut') {
    // Punchy low sub-thump + crisp high air whoosh
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.3, time);
    filter.frequency.setValueAtTime(480, time);
    filter.frequency.exponentialRampToValueAtTime(1700, time + 0.14);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.12 * safeVol, time + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.24);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.16);
    oGain.gain.setValueAtTime(0.11 * safeVol, time);
    oGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.17);
    osc.connect(oGain);
    oGain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.19);
  } else {
    // Gentle optical air swell for crossfade / film-dissolve
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(0.9, time);
    filter.frequency.setValueAtTime(750, time);
    filter.frequency.exponentialRampToValueAtTime(1600, time + 0.16);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.065 * safeVol, time + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.3);
  }
}

/**
 * Encodes an AudioBuffer (stereo or mono) into canonical 16-bit PCM WAV bytes for FFmpeg muxing.
 */
export function encodeAudioBufferToWavBytes(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;
  let offset = 44;

  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i] || 0));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i] || 0));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return out;
}
