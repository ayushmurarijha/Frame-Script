/**
 * Synthesized sound effects for '''triple-quoted''' cues.
 * Everything is generated with the Web Audio API (no sample files), so effects are simple
 * approximations: good for whooshes, hits, dings and clicks, not for realistic recordings.
 */

export type SfxKind =
  | 'whoosh'
  | 'impact'
  | 'thunder'
  | 'ding'
  | 'click'
  | 'knock'
  | 'applause'
  | 'camera'
  | 'typing'
  | 'cash'
  | 'wind'
  | 'heartbeat'
  | 'tick'
  | 'scratch'
  | 'buzzer'
  | 'drumroll'
  | 'footsteps'
  | 'siren'
  | 'hit';

const RULES: Array<[SfxKind, RegExp]> = [
  ['thunder', /thunder|rumble|storm/],
  ['impact', /boom|explo|blast|crash|slam|thud|bang|impact|smash|gunshot|shot\b|punch|hit\b/],
  ['whoosh', /whoosh|swoosh|swish|swipe|zoom|fly ?by|passes? by|transition/],
  ['ding', /\bding\b|\bbells?\b|chime|notification|\bpings?\b|\balerts?\b|success|level ?up/],
  ['cash', /cash|coin|money|register|kaching|ka-ching|purchase/],
  ['camera', /camera|shutter|flash|photo/],
  ['knock', /knock|door|tap on/],
  ['typing', /typing|keyboard|keys/],
  ['click', /click|button|switch|mouse|\btap\b/],
  ['applause', /applause|clap|cheer|crowd/],
  ['wind', /\bwind\b|breeze|\bair\b|howl/],
  ['heartbeat', /heart ?beat|pulse|heart/],
  ['tick', /tick|clock|timer|countdown|stopwatch/],
  ['scratch', /scratch|record stop|vinyl/],
  ['buzzer', /buzz|wrong|error|fail|incorrect|denied/],
  ['drumroll', /drum ?roll|drums?\b|suspense|build ?up/],
  ['footsteps', /footstep|steps|walking|walks|running|runs/],
  ['siren', /siren|alarm|police|ambulance/],
];

export function classifySfxCue(text: string): SfxKind {
  const t = text.toLowerCase();
  for (const [kind, re] of RULES) {
    if (re.test(t)) return kind;
  }
  return 'hit';
}

function noise(ctx: BaseAudioContext, seconds: number): AudioBufferSourceNode {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

function envelope(ctx: BaseAudioContext, dest: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(dest);
  return g;
}

function tone(ctx: BaseAudioContext, dest: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, peak: number, attack: number, decay: number) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  osc.connect(envelope(ctx, dest, t, peak, attack, decay));
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

function burst(ctx: BaseAudioContext, dest: AudioNode, t: number, filterType: BiquadFilterType, freq: number, peak: number, attack: number, decay: number, q = 0.8, freqEnd?: number) {
  const src = noise(ctx, attack + decay + 0.1);
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.Q.setValueAtTime(q, t);
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
  src.connect(f);
  f.connect(envelope(ctx, dest, t, peak, attack, decay));
  src.start(t);
  src.stop(t + attack + decay + 0.1);
}

/** Plays one effect starting at `time` (seconds on the context clock). */
export function scheduleCueSfx(ctx: BaseAudioContext, dest: AudioNode, time: number, cue: string, volume = 0.6) {
  const v = Math.max(0, Math.min(1, volume));
  if (v <= 0.005 || time < 0) return;
  const t = time;
  const kind = classifySfxCue(cue);

  switch (kind) {
    case 'whoosh':
      burst(ctx, dest, t, 'bandpass', 300, 0.45 * v, 0.25, 0.45, 1.6, 2600);
      break;
    case 'impact':
      tone(ctx, dest, t, 'sine', 140, 38, 0.95 * v, 0.004, 0.6);
      burst(ctx, dest, t, 'lowpass', 900, 0.5 * v, 0.003, 0.25, 0.7);
      break;
    case 'thunder':
      burst(ctx, dest, t, 'lowpass', 220, 0.9 * v, 0.35, 1.8, 0.7, 70);
      break;
    case 'ding':
      tone(ctx, dest, t, 'sine', 1318, 1318, 0.5 * v, 0.003, 1.3);
      tone(ctx, dest, t, 'sine', 2637, 2637, 0.2 * v, 0.003, 0.9);
      break;
    case 'click':
      burst(ctx, dest, t, 'highpass', 2200, 0.5 * v, 0.001, 0.025, 0.7);
      tone(ctx, dest, t, 'square', 1800, 900, 0.12 * v, 0.001, 0.03);
      break;
    case 'knock':
      for (let k = 0; k < 3; k++) {
        tone(ctx, dest, t + k * 0.2, 'sine', 190, 80, 0.85 * v, 0.002, 0.1);
        burst(ctx, dest, t + k * 0.2, 'lowpass', 500, 0.3 * v, 0.001, 0.06);
      }
      break;
    case 'applause':
      for (let k = 0; k < 60; k++) {
        burst(ctx, dest, t + k * 0.03 + Math.random() * 0.02, 'bandpass', 1200 + Math.random() * 2500, (0.05 + Math.random() * 0.1) * v * (1 - k / 90), 0.002, 0.05, 0.9);
      }
      break;
    case 'camera':
      burst(ctx, dest, t, 'highpass', 2500, 0.5 * v, 0.001, 0.03);
      burst(ctx, dest, t + 0.07, 'highpass', 1800, 0.4 * v, 0.001, 0.05);
      break;
    case 'typing':
      for (let k = 0; k < 10; k++) {
        burst(ctx, dest, t + k * 0.09 + Math.random() * 0.04, 'highpass', 1800 + Math.random() * 1500, 0.3 * v, 0.001, 0.025);
      }
      break;
    case 'cash':
      burst(ctx, dest, t, 'highpass', 2500, 0.35 * v, 0.001, 0.04);
      tone(ctx, dest, t + 0.06, 'sine', 2093, 2093, 0.4 * v, 0.002, 0.5);
      tone(ctx, dest, t + 0.16, 'sine', 3136, 3136, 0.35 * v, 0.002, 0.7);
      break;
    case 'wind':
      burst(ctx, dest, t, 'lowpass', 500, 0.35 * v, 0.8, 1.4, 0.9, 900);
      break;
    case 'heartbeat':
      for (const off of [0, 0.22, 0.9, 1.12]) {
        tone(ctx, dest, t + off, 'sine', 70, 45, (off % 0.9 === 0 ? 0.9 : 0.6) * v, 0.005, 0.16);
      }
      break;
    case 'tick':
      for (let k = 0; k < 4; k++) {
        burst(ctx, dest, t + k * 0.5, 'highpass', 3000, 0.4 * v, 0.001, 0.02);
        tone(ctx, dest, t + k * 0.5, 'sine', 900, 700, 0.12 * v, 0.001, 0.03);
      }
      break;
    case 'scratch':
      burst(ctx, dest, t, 'bandpass', 2400, 0.5 * v, 0.02, 0.3, 4, 400);
      tone(ctx, dest, t, 'sawtooth', 700, 120, 0.15 * v, 0.01, 0.3);
      break;
    case 'buzzer':
      tone(ctx, dest, t, 'square', 150, 140, 0.4 * v, 0.01, 0.5);
      tone(ctx, dest, t, 'sawtooth', 155, 145, 0.25 * v, 0.01, 0.5);
      break;
    case 'drumroll':
      for (let k = 0; k < 40; k++) {
        const at = t + k * 0.045;
        burst(ctx, dest, at, 'lowpass', 700, (0.15 + (k / 40) * 0.45) * v, 0.002, 0.05, 0.7);
      }
      break;
    case 'footsteps':
      for (let k = 0; k < 4; k++) {
        burst(ctx, dest, t + k * 0.42, 'lowpass', 380, 0.55 * v, 0.003, 0.11, 0.8);
      }
      break;
    case 'siren':
      for (let k = 0; k < 3; k++) {
        tone(ctx, dest, t + k * 0.5, 'sine', 620, 940, 0.35 * v, 0.05, 0.4);
      }
      break;
    default:
      tone(ctx, dest, t, 'sine', 220, 110, 0.6 * v, 0.004, 0.35);
      burst(ctx, dest, t, 'bandpass', 1200, 0.25 * v, 0.002, 0.15, 1);
  }
}

/** Plays all cues for one scene, slightly staggered so several effects stay distinguishable. */
export function scheduleSceneCueSfx(ctx: BaseAudioContext, dest: AudioNode, sceneStartTime: number, cues: string[] | undefined, volume = 0.6) {
  if (!cues || cues.length === 0) return;
  cues.forEach((cue, k) => scheduleCueSfx(ctx, dest, sceneStartTime + k * 0.45, cue, volume));
}
