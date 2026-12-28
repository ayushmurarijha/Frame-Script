/**
 * Upgrade #5 (v36): Auto-Sidechain Music Ducking & -14 LUFS Loudness Normalization
 * Builds production-grade FFmpeg `filter_complex` graphs that dynamically duck
 * background music (`sidechaincompress`) under spoken narration, optionally mix
 * an SFX bed, and master the final stereo output to YouTube's `-14 LUFS` / `-1.0 dBTP`
 * loudness standard (`loudnorm`).
 */

export interface SidechainDuckingOptions {
  voiceInputIndex?: number; // default 0
  musicInputIndex?: number; // default 1
  sfxInputIndex?: number | null; // optional 2
  musicBaseGainDb?: number; // default -12 dB
  duckThreshold?: number; // 0.005..0.25 (default 0.03)
  duckRatio?: number; // 2..16 (default 6)
  attackMs?: number; // 5..200 ms (default 25)
  releaseMs?: number; // 100..1500 ms (default 350)
  targetLufs?: number; // -23..-9 LUFS (default -14)
  truePeakDb?: number; // -3..-0.1 dBTP (default -1.0)
  loudnessRange?: number; // 3..18 LU (default 11)
  enableDeclick?: boolean;
}

export interface LoudnormMeasuredStats {
  inputI: number;
  inputTp: number;
  inputLra: number;
  inputThresh: number;
  targetOffset: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Builds the `loudnorm` filter string. With measured stats from a first pass it runs in linear
 * mode, which hits the target loudness accurately without the pumping of single-pass loudnorm.
 */
export function buildLoudnormFilter(
  options: { targetLufs?: number; truePeakDb?: number; loudnessRange?: number; printJson?: boolean } = {},
  twoPassStats?: LoudnormMeasuredStats,
): string {
  const targetLufs = Number(clamp(options.targetLufs ?? -14, -23, -9).toFixed(1));
  const truePeak = Number(clamp(options.truePeakDb ?? -1.0, -3.0, -0.1).toFixed(1));
  const lra = Number(clamp(options.loudnessRange ?? 11, 3, 18).toFixed(1));
  let filter = `loudnorm=I=${targetLufs}:TP=${truePeak}:LRA=${lra}`;
  if (twoPassStats) {
    filter += `:measured_I=${twoPassStats.inputI}:measured_TP=${twoPassStats.inputTp}:measured_LRA=${twoPassStats.inputLra}:measured_thresh=${twoPassStats.inputThresh}:offset=${twoPassStats.targetOffset}:linear=true`;
  } else if (options.printJson) {
    filter += ':print_format=json';
  }
  return filter;
}

export function buildSidechainDuckingFilterGraph(
  options: SidechainDuckingOptions = {},
  twoPassStats?: LoudnormMeasuredStats,
): { filterComplex: string; outputLabel: string } {
  const vIdx = options.voiceInputIndex ?? 0;
  const mIdx = options.musicInputIndex ?? 1;
  const sfxIdx = options.sfxInputIndex ?? null;

  const musicGainDb = clamp(options.musicBaseGainDb ?? -12, -30, 0);
  const threshold = Number(clamp(options.duckThreshold ?? 0.03, 0.005, 0.25).toFixed(4));
  const ratio = Number(clamp(options.duckRatio ?? 6, 2, 16).toFixed(1));
  const attack = Math.round(clamp(options.attackMs ?? 25, 5, 200));
  const release = Math.round(clamp(options.releaseMs ?? 350, 100, 1500));
  const targetLufs = Number(clamp(options.targetLufs ?? -14, -23, -9).toFixed(1));
  const truePeak = Number(clamp(options.truePeakDb ?? -1.0, -3.0, -0.1).toFixed(1));
  const lra = Number(clamp(options.loudnessRange ?? 11, 3, 18).toFixed(1));

  const voicePrep = options.enableDeclick
    ? `[${vIdx}:a]adeclick=w=55:o=75,highpass=f=75,asplit=2[vo_mix][vo_sc]`
    : `[${vIdx}:a]highpass=f=75,asplit=2[vo_mix][vo_sc]`;

  const musicDuck = `[${mIdx}:a]volume=${musicGainDb}dB[bgm_lvl];[bgm_lvl][vo_sc]sidechaincompress=threshold=${threshold}:ratio=${ratio}:attack=${attack}:release=${release}:makeup=1[bgm_ducked]`;

  const mixInputs = sfxIdx !== null ? `[vo_mix][bgm_ducked][${sfxIdx}:a]` : `[vo_mix][bgm_ducked]`;
  const mixCount = sfxIdx !== null ? 3 : 2;
  const mixStage = `${mixInputs}amix=inputs=${mixCount}:duration=longest:dropout_transition=2:normalize=0[pre_master]`;

  let loudnormFilter = `loudnorm=I=${targetLufs}:TP=${truePeak}:LRA=${lra}`;
  if (twoPassStats) {
    loudnormFilter += `:measured_I=${twoPassStats.inputI}:measured_TP=${twoPassStats.inputTp}:measured_LRA=${twoPassStats.inputLra}:measured_thresh=${twoPassStats.inputThresh}:offset=${twoPassStats.targetOffset}:linear=true`;
  }
  const masterStage = `[pre_master]${loudnormFilter}[master_out]`;

  return {
    filterComplex: [voicePrep, musicDuck, mixStage, masterStage].join(';'),
    outputLabel: '[master_out]',
  };
}

export function buildSidechainMasterFfmpegArgs(params: {
  voicePath: string;
  musicPath: string;
  sfxPath?: string;
  outputPath: string;
  options?: SidechainDuckingOptions;
  twoPassStats?: LoudnormMeasuredStats;
}): string[] {
  const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-i', params.voicePath, '-i', params.musicPath];
  const hasSfx = Boolean(params.sfxPath);
  if (params.sfxPath) {
    args.push('-i', params.sfxPath);
  }
  const { filterComplex, outputLabel } = buildSidechainDuckingFilterGraph(
    { ...(params.options || {}), sfxInputIndex: hasSfx ? 2 : null },
    params.twoPassStats,
  );
  args.push('-filter_complex', filterComplex, '-map', outputLabel, '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', params.outputPath);
  return args;
}

/**
 * Parses FFmpeg's `loudnorm=print_format=json` stderr output into structured 2-pass stats.
 */
export function parseLoudnormJsonOutput(stderrText: string): LoudnormMeasuredStats | null {
  const match = (stderrText || '').match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Record<string, string>;
    const inputI = Number(parsed.input_i);
    const inputTp = Number(parsed.input_tp);
    const inputLra = Number(parsed.input_lra);
    const inputThresh = Number(parsed.input_thresh);
    const targetOffset = Number(parsed.target_offset);
    if ([inputI, inputTp, inputLra, inputThresh, targetOffset].some((n) => !Number.isFinite(n))) {
      return null;
    }
    return { inputI, inputTp, inputLra, inputThresh, targetOffset };
  } catch {
    return null;
  }
}
