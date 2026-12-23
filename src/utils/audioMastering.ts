import type { AmbiencePreset, MusicMood, SceneItem, VoiceEqPreset } from '../types/video';

export interface LoudnessMetrics {
  peakDbfs: number;
  estimatedLufs: number;
  isClipping: boolean;
  status: 'Optimal' | 'Quiet' | 'Hot / Clipping';
}

export const VOICE_EQ_PRESETS: Array<{
  id: VoiceEqPreset;
  name: string;
  description: string;
  ffmpegFilter: string;
}> = [
  {
    id: 'none',
    name: 'Natural (Flat)',
    description: 'Clean high-pass + gentle compression only',
    ffmpegFilter: '',
  },
  {
    id: 'podcast-warmth',
    name: 'Podcast Warmth',
    description: 'Rich low-mid body (+2.5dB @ 180Hz) with smooth highs',
    ffmpegFilter: 'equalizer=f=180:t=q:w=1.2:g=2.5,equalizer=f=3200:t=q:w=1.5:g=-1.2',
  },
  {
    id: 'crisp-documentary',
    name: 'Crisp Documentary',
    description: 'Clear vocal presence (+3dB @ 3.5kHz) and airy clarity',
    ffmpegFilter: 'equalizer=f=240:t=q:w=1.4:g=-1.5,equalizer=f=3500:t=q:w=1.3:g=3.0,treble=g=1.5:f=9000',
  },
  {
    id: 'broadcast-punch',
    name: 'Broadcast Punch',
    description: 'Radio-ready chest warmth + bright intelligibility',
    ffmpegFilter: 'equalizer=f=140:t=q:w=1.1:g=2.0,equalizer=f=2800:t=q:w=1.2:g=2.8,equalizer=f=7500:t=q:w=1.5:g=1.8',
  },
];

export const AMBIENCE_PRESETS: Array<{
  id: AmbiencePreset;
  name: string;
  description: string;
}> = [
  { id: 'none', name: 'None', description: 'Clean silence' },
  { id: 'stadium', name: 'Stadium Murmur', description: 'Warm distant crowd bed (-28 dB)' },
  { id: 'office', name: 'Office / Studio Hum', description: 'Subtle room tone (-28 dB)' },
  { id: 'rain', name: 'Soft Rain', description: 'Gentle documentary rain texture (-28 dB)' },
];

export const MOOD_BPM_MAP: Record<MusicMood, number> = {
  'desi-beat': 122,
  'viral-hype': 128,
  documentary: 96,
  cinematic: 84,
  lofi: 78,
  upbeat: 118,
  suspense: 108,
  comedy: 122,
  ambient: 72,
  none: 0,
};

export function getVoiceEqFilter(preset?: VoiceEqPreset): string {
  return VOICE_EQ_PRESETS.find((p) => p.id === preset)?.ffmpegFilter || '';
}

/**
 * Beat-Synced Scene Cuts:
 * Nudges scene transitions by up to +/- maxNudgeSec (default 0.15s) to land on the nearest
 * music beat grid for the active BPM.
 */
export function applyBeatSyncedCuts(
  scenes: SceneItem[],
  bpm: number,
  maxNudgeSec = 0.15,
): SceneItem[] {
  if (!Number.isFinite(bpm) || bpm <= 0 || scenes.length < 2) return scenes;
  const beatSec = 60 / bpm;
  let cursor = 0;

  return scenes.map((scene, idx) => {
    const dur = Math.max(0.5, scene.duration);
    if (idx === scenes.length - 1) {
      cursor += dur;
      return scene;
    }
    const rawEnd = cursor + dur;
    const nearestBeat = Math.round(rawEnd / beatSec) * beatSec;
    const delta = nearestBeat - rawEnd;
    if (Math.abs(delta) <= maxNudgeSec && dur + delta >= 0.6) {
      const nextDur = Number((dur + delta).toFixed(3));
      cursor += nextDur;
      return { ...scene, duration: nextDur };
    }
    cursor += dur;
    return scene;
  });
}

/**
 * Computes True-Peak dBFS and an estimated integrated LUFS readout from PCM samples
 * so creators can verify their mix won't clip on mobile speakers.
 */
export function analyzeBufferLoudness(samples: Float32Array): LoudnessMetrics {
  if (!samples || samples.length === 0) {
    return { peakDbfs: -60, estimatedLufs: -60, isClipping: false, status: 'Quiet' };
  }
  let maxAbs = 0;
  let sumSq = 0;
  const step = Math.max(1, Math.floor(samples.length / 48000));
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    const v = Math.abs(samples[i]);
    if (v > maxAbs) maxAbs = v;
    sumSq += v * v;
    count++;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, count));
  const peakDbfs = maxAbs > 1e-6 ? Number((20 * Math.log10(maxAbs)).toFixed(1)) : -60;
  // Approximate integrated LUFS from RMS (-0.691 K-weighting offset)
  const estimatedLufs = rms > 1e-6 ? Number((20 * Math.log10(rms) - 0.7).toFixed(1)) : -60;
  const isClipping = peakDbfs >= -0.5;
  const status: LoudnessMetrics['status'] = isClipping
    ? 'Hot / Clipping'
    : estimatedLufs < -24
      ? 'Quiet'
      : 'Optimal';

  return { peakDbfs, estimatedLufs, isClipping, status };
}

/**
 * Resolves the active music mood for a given scene index when Per-Chapter Mood Switching is enabled.
 */
export function resolveChapterMusicMood(
  sceneIndex: number,
  totalScenes: number,
  defaultMood: MusicMood,
  chapterMoods?: MusicMood[],
): MusicMood {
  if (!chapterMoods || chapterMoods.length === 0 || totalScenes <= 0) return defaultMood;
  const ratio = sceneIndex / Math.max(1, totalScenes);
  const bucket = Math.min(chapterMoods.length - 1, Math.floor(ratio * chapterMoods.length));
  return chapterMoods[bucket] || defaultMood;
}

/**
 * Synthesizes a subtle procedural room-tone / ambience buffer at -28 dB (gain ~0.04)
 * for documentary depth (stadium murmur, office hum, soft rain).
 */
export function createAmbienceBuffer(
  ctx: BaseAudioContext,
  preset: AmbiencePreset,
  durationSec = 8,
): AudioBuffer | null {
  if (preset === 'none') return null;
  const sr = ctx.sampleRate;
  const len = Math.max(sr, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(2, len, sr);
  const targetGain = 0.04; // ~ -28 dB

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let last = 0;
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (preset === 'office') {
        // Low-frequency brownian room hum
        last = (last + 0.02 * white) / 1.02;
        const hum = Math.sin((2 * Math.PI * 60 * i) / sr) * 0.08;
        data[i] = (last * 1.8 + hum) * targetGain;
      } else if (preset === 'stadium') {
        // Band-limited distant crowd murmur
        b0 = 0.96 * b0 + 0.04 * white;
        b1 = 0.85 * b1 + 0.15 * (white - b0);
        const swell = 0.8 + 0.2 * Math.sin((2 * Math.PI * 0.25 * i) / sr + ch);
        data[i] = b1 * 2.2 * swell * targetGain;
      } else {
        // Soft rain pink-ish texture
        b0 = 0.92 * b0 + 0.08 * white;
        data[i] = (b0 * 1.4 + white * 0.18) * targetGain;
      }
    }
  }
  return buf;
}
