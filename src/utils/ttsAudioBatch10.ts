export interface SidechainDuckingControls {
  duckingDb: number; // -22 to -12 dB
  recoveryMs: number; // 100 to 1200 ms
  attackMs: number; // 5 to 100 ms
}

export interface LoudnessReadoutResult {
  integratedLufs: number;
  truePeakDbtp: number;
  targetLufs: number;
  peakCeilingDbtp: number;
  status: 'broadcast-ready' | 'too-loud' | 'too-quiet' | 'peak-warning';
  gainCorrectionDb: number;
  badgeText: string;
}

export interface DeClickDeEsserConfig {
  enabled: boolean;
  deEsserStrength?: number; // 0 to 1
  edgeFadeMs?: number; // 5 to 50 ms
}

export interface JlCutOverlapResult {
  audioStartSec: number;
  audioEndSec: number;
  jCutLeadSec: number;
  lCutTrailSec: number;
  inDocumentaryRange: boolean;
}

export type LocalTtsEngine = 'kokoro' | 'piper' | 'macos-say';

export interface TtsFallbackResolution {
  activeProvider: 'cloud' | 'offline';
  engine: 'gemini-tts' | LocalTtsEngine;
  reason: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

// 46. Visual Sidechain Ducking Controls
export function normalizeSidechainDuckingControls(
  input?: Partial<SidechainDuckingControls>,
): SidechainDuckingControls {
  return {
    duckingDb: Math.round(clamp(input?.duckingDb ?? -16, -22, -12)),
    recoveryMs: Math.round(clamp(input?.recoveryMs ?? 350, 100, 1200)),
    attackMs: Math.round(clamp(input?.attackMs ?? 20, 5, 100)),
  };
}

export function buildSidechainFilterString(controls?: Partial<SidechainDuckingControls>): string {
  const c = normalizeSidechainDuckingControls(controls);
  const ratio = Number(clamp(Math.abs(c.duckingDb) / 3, 4, 8).toFixed(1));
  return `sidechaincompress=threshold=0.02:ratio=${ratio}:attack=${c.attackMs}:release=${c.recoveryMs}:makeup=1`;
}

// 47. Live -14 LUFS Loudness Meter
export function evaluateLoudnessReadout(
  integratedLufs: number,
  truePeakDbtp: number,
  targetLufs = -14,
  peakCeilingDbtp = -1.0,
): LoudnessReadoutResult {
  const gainCorrectionDb = Number((targetLufs - integratedLufs).toFixed(1));
  let status: LoudnessReadoutResult['status'] = 'broadcast-ready';
  if (truePeakDbtp > peakCeilingDbtp) {
    status = 'peak-warning';
  } else if (integratedLufs > targetLufs + 1.5) {
    status = 'too-loud';
  } else if (integratedLufs < targetLufs - 1.5) {
    status = 'too-quiet';
  }
  return {
    integratedLufs: Number(integratedLufs.toFixed(1)),
    truePeakDbtp: Number(truePeakDbtp.toFixed(1)),
    targetLufs,
    peakCeilingDbtp,
    status,
    gainCorrectionDb,
    badgeText: `${integratedLufs.toFixed(1)} LUFS · ${truePeakDbtp.toFixed(1)} dBTP`,
  };
}

// 48. Auto De-Click & Pop Cleaner
export function buildDeClickAndDeEsserChain(config: DeClickDeEsserConfig): {
  enabled: boolean;
  filterChain: string;
  edgeFadeMs: number;
} {
  const edgeFadeMs = Math.round(clamp(config.edgeFadeMs ?? 15, 5, 50));
  if (!config.enabled) {
    return { enabled: false, filterChain: '', edgeFadeMs };
  }
  const strength = Number(clamp(config.deEsserStrength ?? 0.5, 0.1, 1.0).toFixed(2));
  const fadeSec = (edgeFadeMs / 1000).toFixed(3);
  const filterChain = `adeclick,highpass=f=80,deesser=i=${strength}:m=0.5:f=0.5:s=o,afade=t=in:d=${fadeSec}`;
  return { enabled: true, filterChain, edgeFadeMs };
}

// 49. Visual J-Cut / L-Cut Handles on Timeline (0.3s-1.0s overlap)
export function computeJlCutOverlap(input: {
  clipStartSec: number;
  clipDurationSec: number;
  jCutLeadSec?: number;
  lCutTrailSec?: number;
}): JlCutOverlapResult {
  const start = Math.max(0, input.clipStartSec);
  const dur = Math.max(0.2, input.clipDurationSec);
  const jCutLeadSec = Number(clamp(input.jCutLeadSec ?? 0, 0, 1.0).toFixed(2));
  const lCutTrailSec = Number(clamp(input.lCutTrailSec ?? 0, 0, 1.0).toFixed(2));
  const audioStartSec = Number(Math.max(0, start - jCutLeadSec).toFixed(2));
  const audioEndSec = Number((start + dur + lCutTrailSec).toFixed(2));
  const inDocumentaryRange =
    (jCutLeadSec === 0 || (jCutLeadSec >= 0.3 && jCutLeadSec <= 1.0)) &&
    (lCutTrailSec === 0 || (lCutTrailSec >= 0.3 && lCutTrailSec <= 1.0));

  return { audioStartSec, audioEndSec, jCutLeadSec, lCutTrailSec, inDocumentaryRange };
}

// 50. Instant Offline TTS Fallback Toggle
export function resolveTtsProviderFallback(input: {
  cloudQuotaExhausted: boolean;
  offlineFallbackEnabled: boolean;
  preferredLocalEngine?: LocalTtsEngine;
}): TtsFallbackResolution {
  const localEngine: LocalTtsEngine = input.preferredLocalEngine || 'kokoro';
  if (input.offlineFallbackEnabled) {
    return {
      activeProvider: 'offline',
      engine: localEngine,
      reason: `Offline TTS toggle enabled — using local ${localEngine}.`,
    };
  }
  if (input.cloudQuotaExhausted) {
    return {
      activeProvider: 'offline',
      engine: localEngine,
      reason: `Cloud TTS quota exhausted — auto-switched to local ${localEngine}.`,
    };
  }
  return {
    activeProvider: 'cloud',
    engine: 'gemini-tts',
    reason: 'Cloud Gemini TTS active.',
  };
}
