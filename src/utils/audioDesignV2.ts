import type { SceneItem } from '../types/video';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 21. Per-Scene Volume & Fade Trim
 */
export function dbToLinearGain(db: number): number {
  const clamped = clamp(db, -12, 6);
  return Number(Math.pow(10, clamped / 20).toFixed(4));
}

export function normalizeSceneFadeTrim(
  durationSec: number,
  fadeInSec = 0,
  fadeOutSec = 0,
): { fadeInSec: number; fadeOutSec: number } {
  const maxEach = Math.max(0, Math.min(1.5, durationSec * 0.35));
  return {
    fadeInSec: Number(clamp(fadeInSec, 0, maxEach).toFixed(2)),
    fadeOutSec: Number(clamp(fadeOutSec, 0, maxEach).toFixed(2)),
  };
}

/**
 * 22. Voice Clone / Reference Pitch-Shift Guard
 * Clamps subtle pitch/tempo drift when stitching multiple TTS chunks.
 */
export function clampPitchTempoDrift(
  rate: number,
  semitoneShift = 0,
): { safeRate: number; safeSemitones: number; clamped: boolean } {
  const safeRate = Number(clamp(rate, 0.92, 1.12).toFixed(3));
  const safeSemitones = Number(clamp(semitoneShift, -1.5, 1.5).toFixed(2));
  return {
    safeRate,
    safeSemitones,
    clamped: safeRate !== rate || safeSemitones !== semitoneShift,
  };
}

/**
 * 23. Automatic Breath & Pop De-Clicker (FFmpeg filter chain builder)
 */
export function buildDeclickDeesserFilter(enabled: boolean): string {
  if (!enabled) return '';
  return 'adeclick=w=55:o=75,highpass=f=75,equalizer=f=6800:t=q:w=2.0:g=-3.5';
}

/**
 * 24. Custom SFX Drop Folder Tag Parser ([sfx:camera], [sfx:riser])
 */
export interface CustomSfxTag {
  raw: string;
  name: string;
  assetUrl: string;
}

export function parseCustomSfxTags(narration: string): CustomSfxTag[] {
  const matches = Array.from((narration || '').matchAll(/\[sfx:([a-zA-Z0-9_-]+)\]/gi));
  return matches.map((m) => {
    const name = m[1].toLowerCase();
    return {
      raw: m[0],
      name,
      assetUrl: `/assets/sfx/${name}.mp3`,
    };
  });
}

/**
 * 25. Music Loop Beat-Grid Visualizer
 */
export function computeBeatGridTicks(totalDurationSec: number, bpm = 110): number[] {
  const safeBpm = clamp(bpm || 110, 60, 180);
  const interval = 60 / safeBpm;
  const ticks: number[] = [];
  const cap = Math.min(Math.max(1, totalDurationSec), 3600);
  for (let t = 0; t <= cap; t += interval) {
    ticks.push(Number(t.toFixed(3)));
  }
  return ticks;
}

/**
 * 26. Stereo Panning for Dual-Character Stickman
 */
export function computeStickmanStereoPan(
  scene: Pick<SceneItem, 'stickman' | 'stereoPan'>,
  speakerSlot: 'A' | 'B' = 'A',
): number {
  if (typeof scene.stereoPan === 'number' && Number.isFinite(scene.stereoPan)) {
    return clamp(scene.stereoPan, -1, 1);
  }
  if (scene.stickman?.secondCharacter) {
    return speakerSlot === 'B' ? 0.25 : -0.25;
  }
  return 0;
}

/**
 * 27. One-Click Voice Speed Match
 */
export function computeVoiceSpeedMatch(
  scenes: Array<Pick<SceneItem, 'id' | 'narration' | 'duration' | 'speechRate'>>,
  targetWpm = 148,
): Array<{ id: string; currentWpm: number; recommendedRate: number }> {
  const safeTarget = clamp(targetWpm, 110, 190);
  return scenes.map((s) => {
    const words = (s.narration || '').trim().split(/\s+/).filter(Boolean).length;
    const durMin = Math.max(0.05, (s.duration || 4) / 60);
    const currentWpm = Math.round(words / durMin);
    const ratio = currentWpm > 0 ? safeTarget / currentWpm : 1;
    const recommendedRate = Number(clamp(ratio, 0.88, 1.18).toFixed(2));
    return { id: s.id, currentWpm, recommendedRate };
  });
}

/**
 * 28. Silence-Trim Threshold Slider
 */
export function silenceDbToAmplitude(thresholdDb = -38): number {
  const clamped = clamp(thresholdDb, -55, -20);
  return Number(Math.pow(10, clamped / 20).toFixed(5));
}

/**
 * 29. Audio Stems Export Helper
 */
export interface AudioStemsManifest {
  projectTitle: string;
  exportedAt: string;
  stems: Array<{ filename: string; role: 'narration' | 'music' | 'sfx_ambience'; sceneCount: number }>;
}

export function buildAudioStemsManifest(projectTitle: string, scenes: SceneItem[]): AudioStemsManifest {
  const voicedCount = scenes.filter((s) => Boolean(s.audioBase64)).length;
  const sfxCount = scenes.reduce((acc, s) => acc + parseCustomSfxTags(s.narration || '').length, 0);
  return {
    projectTitle: projectTitle || 'FrameScript Project',
    exportedAt: new Date().toISOString(),
    stems: [
      { filename: 'narration.wav', role: 'narration', sceneCount: voicedCount },
      { filename: 'music.wav', role: 'music', sceneCount: scenes.length },
      { filename: 'sfx_ambience.wav', role: 'sfx_ambience', sceneCount: sfxCount },
    ],
  };
}

/**
 * 30. Headphone / Mobile-Speaker Preview EQ
 */
export function applyMobileSpeakerEq(
  ctx: AudioContext,
  source: AudioNode,
  destination: AudioNode,
  enabled: boolean,
): AudioNode {
  if (!enabled) {
    source.connect(destination);
    return destination;
  }
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 320;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2600;
  presence.Q.value = 1.2;
  presence.gain.value = 3.5;

  source.connect(highpass);
  highpass.connect(presence);
  presence.connect(destination);
  return presence;
}
