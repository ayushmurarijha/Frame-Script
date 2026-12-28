import { DEFAULT_EXPORT_QUALITY, EXPORT_QUALITY_PROFILES, getFrameJpegQuality, isExportQuality, normalizeExportFps } from '../utils/exportQuality';
import type {
  AspectRatio,
  AudioSettings,
  ExportFps,
  ExportQuality,
  ExportResolution,
  NarratorAvatarSettings,
  SceneItem,
  SubtitleSettings,
} from '../types/video';
import { parseJsonResponse } from '../utils/apiClient';
import {
  clearResumeRecord,
  computeSceneHashes,
  fingerprintGlobals,
  fnv1a,
  loadResumeRecord,
  saveResumeRecord,
} from '../utils/renderResume';
import { composeBackgroundMusic, encodeAudioBufferToWavBytes, scheduleTransitionSfx } from './musicComposer';
import {
  analyzeBufferLoudness,
  createAmbienceBuffer,
  resolveChapterMusicMood,
  type LoudnessMetrics,
} from '../utils/audioMastering';
import { scheduleSceneCueSfx } from './cueSfx';
import { getCanvasDimensions, renderTimelineFrame } from './videoCanvasRenderer';
import type { ExportResult } from './videoExporter';

export interface FfmpegExportResult extends ExportResult {
  jobId: string;
}

const RENDER_FPS = 24;
const FRAME_BATCH_SIZE = 16;

export function quantizeScenesForFps(scenes: SceneItem[], fps = RENDER_FPS): SceneItem[] {
  return scenes.map((s) => {
    const safeDur = Math.max(0.5, s.duration);
    const frameCount = Math.max(12, Math.ceil(safeDur * fps - 1e-6));
    return {
      ...s,
      duration: frameCount / fps,
    };
  });
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (init.signal?.aborted) {
      throw new Error('Export cancelled.');
    }
    try {
      const resp = await fetch(url, init);
      const isRetryableStatus =
        resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504;
      if (!isRetryableStatus || attempt + 1 >= maxAttempts) {
        return resp;
      }
      lastErr = new Error(`HTTP ${resp.status}`);
    } catch (err) {
      if (init.signal?.aborted || (err instanceof Error && err.message === 'Export cancelled.')) {
        throw new Error('Export cancelled.');
      }
      lastErr = err;
      if (attempt + 1 >= maxAttempts) {
        throw err;
      }
    }
    await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
  }
  throw lastErr instanceof Error ? lastErr : new Error('Render upload failed.');
}

export async function renderMasterMixWithMetrics(params: {
  scenes: SceneItem[];
  audioSettings: AudioSettings;
  voiceBuffers: Map<string, AudioBuffer>;
  musicBuffer: AudioBuffer | null;
}): Promise<{ wavBytes: Uint8Array; loudness: LoudnessMetrics }> {
  const { scenes, audioSettings, voiceBuffers, musicBuffer } = params;
  const gapSec = Math.max(0, Math.min(0.4, (audioSettings.silenceBetweenScenesMs ?? 0) / 1000));
  const totalDuration = Math.max(
    1,
    scenes.reduce((sum, s, i) => sum + Math.max(0.5, s.duration) + (i < scenes.length - 1 ? gapSec : 0), 0),
  );
  const sampleRate = totalDuration > 600 ? 24000 : 44100;
  const totalSamples = Math.max(sampleRate, Math.ceil((totalDuration + 0.15) * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
  const fadeOutStart = Math.max(0.2, totalDuration - 1.6);

  // Optional Room-Tone / Ambience Layer (-28 dB)
  if (audioSettings.ambiencePreset && audioSettings.ambiencePreset !== 'none') {
    const ambBuf = createAmbienceBuffer(offline, audioSettings.ambiencePreset, 8);
    if (ambBuf) {
      const ambSrc = offline.createBufferSource();
      ambSrc.buffer = ambBuf;
      ambSrc.loop = true;
      ambSrc.connect(offline.destination);
      ambSrc.start(0, 0, totalDuration + 0.1);
    }
  }

  // Background music (supports Per-Chapter Mood Switching with 1.5s Smooth Crossfades)
  let musicGain: GainNode | null = null;
  if (
    audioSettings.chapterMoodsEnabled &&
    audioSettings.chapterMoods &&
    audioSettings.chapterMoods.length >= 2 &&
    audioSettings.musicVolume > 0.001
  ) {
    const acts = audioSettings.chapterMoods;
    const actDur = totalDuration / acts.length;
    const crossfade = Math.min(1.5, actDur * 0.25);
    musicGain = offline.createGain();
    musicGain.gain.setValueAtTime(audioSettings.musicVolume, 0);
    musicGain.connect(offline.destination);

    for (let a = 0; a < acts.length; a++) {
      const mood = resolveChapterMusicMood(a, acts.length, audioSettings.musicMood, acts);
      const actBuf = mood === audioSettings.musicMood && musicBuffer ? musicBuffer : await composeBackgroundMusic(mood);
      if (!actBuf) continue;
      const src = offline.createBufferSource();
      src.buffer = actBuf;
      src.loop = true;
      const g = offline.createGain();
      const tStart = Math.max(0, a * actDur - (a > 0 ? crossfade * 0.5 : 0));
      const tEnd = Math.min(totalDuration + 0.1, (a + 1) * actDur + (a < acts.length - 1 ? crossfade * 0.5 : 0));
      g.gain.setValueAtTime(0.001, tStart);
      g.gain.linearRampToValueAtTime(1.0, Math.min(tEnd, tStart + crossfade));
      if (tEnd > tStart + crossfade * 2) {
        g.gain.setValueAtTime(1.0, Math.max(tStart + crossfade, tEnd - crossfade));
        g.gain.linearRampToValueAtTime(0.001, tEnd);
      }
      src.connect(g);
      g.connect(musicGain);
      src.start(tStart, 0, Math.max(0.2, tEnd - tStart));
    }
  } else if (musicBuffer && audioSettings.musicVolume > 0.001) {
    const musicSource = offline.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;

    musicGain = offline.createGain();
    musicGain.gain.setValueAtTime(0.001, 0);
    musicGain.gain.linearRampToValueAtTime(
      audioSettings.musicVolume,
      Math.min(0.8, totalDuration * 0.15),
    );
    if (totalDuration > 2.0) {
      musicGain.gain.setValueAtTime(audioSettings.musicVolume, fadeOutStart);
      musicGain.gain.linearRampToValueAtTime(0.0008, totalDuration + 0.05);
    }

    musicSource.connect(musicGain);
    musicGain.connect(offline.destination);
    musicSource.start(0, 0, totalDuration + 0.1);
  }

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const dur = Math.max(0.5, scene.duration);

    if (i > 0 && audioSettings.sfxEnabled !== false) {
      scheduleTransitionSfx(
        offline,
        offline.destination,
        cursor,
        scene.transition || 'crossfade',
        audioSettings.sfxVolume ?? 0.45,
      );
    }
    if (scene.sfxCues?.length && audioSettings.sfxEnabled !== false) {
      scheduleSceneCueSfx(offline, offline.destination, cursor, scene.sfxCues, audioSettings.sfxVolume ?? 0.45);
    }

    const buf = voiceBuffers.get(scene.id);
    if (buf) {
      const vSrc = offline.createBufferSource();
      vSrc.buffer = buf;
      if (scene.speechRate && Math.abs(scene.speechRate - 1) > 0.005) {
        vSrc.playbackRate.value = Math.max(0.75, Math.min(1.35, scene.speechRate));
      }
      const vGain = offline.createGain();
      vGain.gain.setValueAtTime(audioSettings.voiceVolume, cursor);
      vSrc.connect(vGain);
      vGain.connect(offline.destination);
      vSrc.start(cursor, 0, Math.min(buf.duration, dur));

      if (musicGain && audioSettings.autoDucking && cursor < fadeOutStart) {
        const duckVol = audioSettings.musicVolume * 0.30;
        musicGain.gain.setTargetAtTime(duckVol, cursor, 0.06);
        const recoverAt = Math.min(
          fadeOutStart - 0.05,
          cursor + Math.min(buf.duration, dur) - 0.08,
        );
        if (recoverAt > cursor + 0.05) {
          musicGain.gain.setTargetAtTime(audioSettings.musicVolume, recoverAt, 0.15);
        }
      }
    }

    cursor += dur + (i < scenes.length - 1 ? gapSec : 0);
  }

  const renderedBuffer = await offline.startRendering();
  const loudness = analyzeBufferLoudness(renderedBuffer.getChannelData(0));
  return {
    wavBytes: encodeAudioBufferToWavBytes(renderedBuffer),
    loudness,
  };
}

async function renderMasterMixWavBytes(params: {
  scenes: SceneItem[];
  audioSettings: AudioSettings;
  voiceBuffers: Map<string, AudioBuffer>;
  musicBuffer: AudioBuffer | null;
}): Promise<Uint8Array> {
  const res = await renderMasterMixWithMetrics(params);
  return res.wavBytes;
}

async function _unusedOldRenderMasterMix(params: {
  scenes: SceneItem[];
  audioSettings: AudioSettings;
  voiceBuffers: Map<string, AudioBuffer>;
  musicBuffer: AudioBuffer | null;
}): Promise<Uint8Array> {
  const { scenes, audioSettings, voiceBuffers, musicBuffer } = params;
  const totalDuration = Math.max(
    1,
    scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0),
  );
  // Use 24kHz stereo for 10–30+ min timelines (matches Gemini TTS native rate while halving WAV size & RAM)
  const sampleRate = totalDuration > 600 ? 24000 : 44100;
  const totalSamples = Math.max(sampleRate, Math.ceil((totalDuration + 0.15) * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const fadeOutStart = Math.max(0.2, totalDuration - 1.6);

  // Background music loop with auto-ducking & end fade-out
  let musicGain: GainNode | null = null;
  if (musicBuffer && audioSettings.musicVolume > 0.001) {
    const musicSource = offline.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;

    musicGain = offline.createGain();
    musicGain.gain.setValueAtTime(0.001, 0);
    musicGain.gain.linearRampToValueAtTime(
      audioSettings.musicVolume,
      Math.min(0.8, totalDuration * 0.15),
    );
    if (totalDuration > 2.0) {
      musicGain.gain.setValueAtTime(audioSettings.musicVolume, fadeOutStart);
      musicGain.gain.linearRampToValueAtTime(0.0008, totalDuration + 0.05);
    }

    musicSource.connect(musicGain);
    musicGain.connect(offline.destination);
    musicSource.start(0, 0, totalDuration + 0.1);
  }

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const dur = Math.max(0.5, scene.duration);

    // Subtle procedural transition SFX between scenes
    if (i > 0 && audioSettings.sfxEnabled !== false) {
      scheduleTransitionSfx(
        offline,
        offline.destination,
        cursor,
        scene.transition || 'crossfade',
        audioSettings.sfxVolume ?? 0.45,
      );
    }

    if (scene.sfxCues?.length && audioSettings.sfxEnabled !== false) {
      scheduleSceneCueSfx(offline, offline.destination, cursor, scene.sfxCues, audioSettings.sfxVolume ?? 0.45);
    }

    const buf = voiceBuffers.get(scene.id);
    if (buf) {
      const vSrc = offline.createBufferSource();
      vSrc.buffer = buf;
      if (scene.speechRate && Math.abs(scene.speechRate - 1) > 0.005) vSrc.playbackRate.value = Math.max(0.75, Math.min(1.35, scene.speechRate));
      const vGain = offline.createGain();
      vGain.gain.setValueAtTime(audioSettings.voiceVolume, cursor);
      vSrc.connect(vGain);
      vGain.connect(offline.destination);
      vSrc.start(cursor, 0, Math.min(buf.duration, dur));

      if (musicGain && audioSettings.autoDucking && cursor < fadeOutStart) {
        const duckVol = audioSettings.musicVolume * 0.30;
        musicGain.gain.setTargetAtTime(duckVol, cursor, 0.06);
        const recoverAt = Math.min(
          fadeOutStart - 0.05,
          cursor + Math.min(buf.duration, dur) - 0.08,
        );
        if (recoverAt > cursor + 0.05) {
          musicGain.gain.setTargetAtTime(audioSettings.musicVolume, recoverAt, 0.15);
        }
      }
    }

    cursor += dur;
  }

  const renderedBuffer = await offline.startRendering();
  return encodeAudioBufferToWavBytes(renderedBuffer);
}

/**
 * Memory-Safe FFmpeg Export Pipeline:
 * Renders each scene frame-by-frame to disk chunks, encodes per-scene H.264 clips
 * (purging raw JPEG frames after every scene), mixes voice + auto-ducked music + transition SFX,
 * and stitches a clean +faststart MP4 without blowing browser RAM on 40+ scene timelines.
 */

/**
 * 8. Smart Image Pre-Scaling Cache:
 * Resizes large 4000px+ stock photos down to the target export dimensions once,
 * cutting RAM usage and per-frame canvas draw time.
 */
function buildPrescaledImageCache(
  imageCache: Map<string, HTMLImageElement>,
  targetW: number,
  targetH: number,
): Map<string, HTMLImageElement> {
  if (typeof document === 'undefined') return imageCache;
  const maxDim = Math.max(targetW, targetH) * 1.15;
  const out = new Map<string, HTMLImageElement>();

  for (const [key, img] of imageCache.entries()) {
    if (!img || !img.complete || img.naturalWidth <= maxDim && img.naturalHeight <= maxDim) {
      out.set(key, img);
      continue;
    }
    try {
      const scale = maxDim / Math.max(img.naturalWidth, img.naturalHeight);
      const sw = Math.max(64, Math.round(img.naturalWidth * scale));
      const sh = Math.max(64, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const cctx = c.getContext('2d');
      if (cctx) {
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = 'high';
        cctx.drawImage(img, 0, 0, sw, sh);
        const scaledImg = new Image();
        scaledImg.src = c.toDataURL('image/jpeg', 0.92);
        out.set(key, scaledImg.complete && scaledImg.naturalWidth > 0 ? scaledImg : img);
      } else {
        out.set(key, img);
      }
    } catch {
      out.set(key, img);
    }
  }
  return out;
}

/**
 * 10. Desktop Notification + subtle chime on Export Complete.
 */
function notifyExportComplete(resolution: string, sizeMb: string) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setTimeout(() => void ctx.close().catch(() => {}), 500);
    }
  } catch {
    // ignore audio chime errors
  }

  try {
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification('FrameScript Export Complete', {
          body: `${resolution.toUpperCase()} MP4 ready (${sizeMb} MB).`,
        });
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            new Notification('FrameScript Export Complete', {
              body: `${resolution.toUpperCase()} MP4 ready (${sizeMb} MB).`,
            });
          }
        });
      }
    }
  } catch {
    // ignore notification errors
  }
}

export async function exportProjectWithFfmpeg(params: {
  scenes: SceneItem[];
  aspectRatio: AspectRatio;
  resolution?: ExportResolution;
  fps?: ExportFps;
  quality?: ExportQuality;
  subtitles: SubtitleSettings;
  audioSettings: AudioSettings;
  narrator?: NarratorAvatarSettings;
  voiceBuffers: Map<string, AudioBuffer>;
  musicBuffer: AudioBuffer | null;
  imageCache: Map<string, HTMLImageElement>;
  onProgress: (percent: number, label: string) => void;
  onLog?: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
  signal?: AbortSignal;
}): Promise<FfmpegExportResult> {
  const {
    scenes,
    aspectRatio,
    resolution = '1080p',
    subtitles,
    audioSettings,
    narrator,
    voiceBuffers,
    musicBuffer,
    imageCache,
    onProgress,
    onLog,
    signal,
  } = params;
  const renderFps = normalizeExportFps(params.fps);
  const quality: ExportQuality = isExportQuality(params.quality) ? params.quality : DEFAULT_EXPORT_QUALITY;
  const frameJpegQuality = getFrameJpegQuality(quality, resolution);

  if (scenes.length === 0) {
    throw new Error('No scenes to export.');
  }

  // Quantize scene durations to integer frames at the chosen fps so master WAV voice cues and
  // concatenated MP4 scene segments never accumulate rounding drift over long timelines.
  const quantizedScenes = quantizeScenesForFps(scenes, renderFps);

  const { width, height } = getCanvasDimensions(aspectRatio, resolution);
  let jobId = '';

  // Fingerprints let an interrupted export (sleep, network drop) continue from the last good scene.
  const sceneHashes = computeSceneHashes(
    quantizedScenes,
    fingerprintGlobals({
      width,
      height,
      fps: renderFps,
      quality,
      subtitles,
      narrator,
      audioSettings,
      voiceDurations: quantizedScenes.map((sc) => voiceBuffers.get(sc.id)?.duration ?? 0),
      musicSeconds: musicBuffer?.duration ?? 0,
    }),
  );
  const projectFingerprint = fnv1a(sceneHashes.join(','));
  const completedScenes = new Set<number>();
  let resumedJob = false;
  let hasSavedProgress = false;

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new Error('Export cancelled.');
    }
  };

  try {
    // Continue an interrupted export of this exact project state if the server still holds it.
    const resumeRecord = loadResumeRecord();
    if (resumeRecord && resumeRecord.projectFingerprint === projectFingerprint) {
      try {
        const statusResp = await fetch('/api/render/resume-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({ jobId: resumeRecord.jobId, sceneHashes }),
        });
        const status = await parseJsonResponse<{ alive?: boolean; hasAudio?: boolean; pending?: number[]; completed?: number }>(statusResp);
        if (statusResp.ok && status.alive && status.hasAudio && (status.completed ?? 0) > 0) {
          const pending = new Set(status.pending ?? []);
          for (let i = 0; i < quantizedScenes.length; i++) if (!pending.has(i)) completedScenes.add(i);
          jobId = resumeRecord.jobId;
          resumedJob = true;
          onLog?.('FFmpeg Export', `Resuming interrupted export: ${completedScenes.size} of ${quantizedScenes.length} scenes are already rendered.`, 'success');
        }
      } catch {
        // resume is a shortcut only; fall through to a fresh render
      }
    }

    onProgress(2, `Initializing ${resolution.toUpperCase()} FFmpeg render...`);
    onLog?.('FFmpeg Export', `Starting ${width}x${height} @ ${renderFps}fps (${EXPORT_QUALITY_PROFILES[quality].label} quality) render for ${quantizedScenes.length} scenes.`);

    if (!resumedJob) {
      // 1. Initialize server FFmpeg workspace
      const initResp = await fetch('/api/render/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({ width, height, fps: renderFps, quality }),
      });
      const initData = await parseJsonResponse<{ jobId?: string; error?: string }>(initResp);
      if (!initResp.ok || !initData.jobId) {
        throw new Error(initData.error || 'Could not start FFmpeg render job.');
      }
      jobId = initData.jobId;

      // 2. Render master stereo WAV track (voice + music + SFX + fadeout) aligned to exact frame boundaries
      checkAborted();
      onProgress(5, 'Mixing master studio audio (voice + music + SFX)...');
      const wavBytes = await renderMasterMixWavBytes({
        scenes: quantizedScenes,
        audioSettings,
        voiceBuffers,
        musicBuffer,
      });
      checkAborted();

      const AUDIO_CHUNK_BYTES = 3 * 1024 * 1024;
      const totalAudioChunks = Math.max(1, Math.ceil(wavBytes.byteLength / AUDIO_CHUNK_BYTES));
      for (let cIdx = 0; cIdx < totalAudioChunks; cIdx++) {
        checkAborted();
        const startByte = cIdx * AUDIO_CHUNK_BYTES;
        const endByte = Math.min(wavBytes.byteLength, startByte + AUDIO_CHUNK_BYTES);
        const chunkSlice = wavBytes.subarray(startByte, endByte);
        const chunkBlob = new Blob([new Uint8Array(chunkSlice)], { type: 'application/octet-stream' });

        if (totalAudioChunks > 1) {
          onProgress(
            5 + Math.round(((cIdx + 1) / totalAudioChunks) * 4),
            `Uploading studio audio (${cIdx + 1}/${totalAudioChunks})...`,
          );
        }

        const audioResp = await fetchWithRetry(
          `/api/render/audio/${encodeURIComponent(jobId)}?append=${cIdx > 0 ? '1' : '0'}&offset=${startByte}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            signal,
            body: chunkBlob,
          },
        );
        if (!audioResp.ok) {
          const audioErr = await parseJsonResponse<{ error?: string }>(audioResp);
          throw new Error(audioErr.error || 'Failed to upload master audio track.');
        }
      }
      onLog?.('FFmpeg Audio', `Mixed & uploaded ${(wavBytes.byteLength / (1024 * 1024)).toFixed(2)} MB studio WAV.`);
      saveResumeRecord({ jobId, projectFingerprint, savedAt: Date.now() });
    }

    const totalRenderDuration = quantizedScenes.reduce((sum, s) => sum + s.duration, 0);
    const frameBatchSize = totalRenderDuration > 300 ? 24 : FRAME_BATCH_SIZE;

    // 3. Pre-scale large stock photos once & render frames (using OffscreenCanvas when available)
    const activeImageCache = buildPrescaledImageCache(imageCache, width, height);
    const useOffscreen = typeof OffscreenCanvas !== 'undefined';
    const canvas = useOffscreen ? new OffscreenCanvas(width, height) : document.createElement('canvas');
    if (!useOffscreen) {
      (canvas as HTMLCanvasElement).width = width;
      (canvas as HTMLCanvasElement).height = height;
    }
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) {
      throw new Error('Could not create 2D export canvas.');
    }

    const totalExpectedFrames = quantizedScenes.reduce(
      (sum, s) => sum + Math.max(12, Math.round(s.duration * renderFps)),
      0,
    );
    const renderStartMs = performance.now();
    let renderedFramesTotal = 0;
    const pendingEncodes: Promise<void>[] = [];
    const MAX_PARALLEL_ENCODES = 2;

    let sceneStartTimelineSec = 0;
    for (let sceneIdx = 0; sceneIdx < quantizedScenes.length; sceneIdx++) {
      checkAborted();
      const scene = quantizedScenes[sceneIdx];
      const dur = scene.duration;
      const sceneFrameCount = Math.max(12, Math.round(dur * renderFps));
      if (completedScenes.has(sceneIdx)) {
        renderedFramesTotal += sceneFrameCount;
        sceneStartTimelineSec += dur;
        continue;
      }

      const elapsedSec = Math.max(0.2, (performance.now() - renderStartMs) / 1000);
      const currentFps = renderedFramesTotal > 0 ? renderedFramesTotal / elapsedSec : renderFps;
      const remainingFrames = Math.max(0, totalExpectedFrames - renderedFramesTotal);
      const etaSec = Math.round(remainingFrames / Math.max(1, currentFps));
      const etaLabel = etaSec >= 60 ? `${Math.floor(etaSec / 60)}m ${etaSec % 60}s` : `${etaSec}s`;

      const basePct = 10 + Math.round((sceneIdx / quantizedScenes.length) * 76);
      onProgress(
        basePct,
        `Scene ${sceneIdx + 1}/${quantizedScenes.length} · ${currentFps.toFixed(1)} fps · ETA ${etaLabel}`,
      );

      let frameBatch: string[] = [];
      let batchStartIndex = 0;
      let batchBytes = 0;
      const MAX_BATCH_BYTES = 2_200_000;

      for (let f = 0; f < sceneFrameCount; f++) {
        checkAborted();
        const t = sceneStartTimelineSec + f / renderFps + 1e-4;
        renderTimelineFrame(
          ctx,
          width,
          height,
          quantizedScenes,
          t,
          subtitles,
          activeImageCache,
          narrator,
          voiceBuffers,
        );

        let dataUrl: string;
        if (useOffscreen && 'convertToBlob' in canvas) {
          const blob = await (canvas as OffscreenCanvas).convertToBlob({
            type: 'image/jpeg',
            quality: frameJpegQuality,
          });
          dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
        } else {
          dataUrl = (canvas as HTMLCanvasElement).toDataURL('image/jpeg', frameJpegQuality);
        }
        renderedFramesTotal++;
        frameBatch.push(dataUrl);
        batchBytes += dataUrl.length;

        if (
          frameBatch.length >= frameBatchSize ||
          batchBytes >= MAX_BATCH_BYTES ||
          f === sceneFrameCount - 1
        ) {
          const uploadResp = await fetchWithRetry('/api/render/scene-frames', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              jobId,
              sceneIndex: sceneIdx,
              startFrameIndex: batchStartIndex,
              frames: frameBatch,
            }),
          });
          if (!uploadResp.ok) {
            const errBody = await parseJsonResponse<{ error?: string }>(uploadResp);
            throw new Error(errBody.error || `Failed uploading frames for scene ${sceneIdx + 1}.`);
          }
          batchStartIndex += frameBatch.length;
          frameBatch = [];
          batchBytes = 0;
          await yieldToBrowser();
        }
      }

      // Queue scene encode into parallel worker pool (up to 2 concurrent encodes)
      const encodeTask = (async (idxToEncode: number) => {
        const encResp = await fetchWithRetry('/api/render/encode-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({ jobId, sceneIndex: idxToEncode, sceneHash: sceneHashes[idxToEncode] }),
        });
        if (!encResp.ok) {
          const encErr = await parseJsonResponse<{ error?: string }>(encResp);
          throw new Error(encErr.error || `FFmpeg failed encoding scene ${idxToEncode + 1}.`);
        }
        hasSavedProgress = true;
      })(sceneIdx);
      pendingEncodes.push(encodeTask);
      if (pendingEncodes.length >= MAX_PARALLEL_ENCODES) {
        await pendingEncodes.shift();
      }

      sceneStartTimelineSec += dur;
    }
    if (pendingEncodes.length > 0) {
      await Promise.all(pendingEncodes);
    }

    // 4. Concatenate all segments & mux studio AAC audio into final MP4
    checkAborted();
    onProgress(90, 'Stitching scenes & mastering final MP4...');
    onLog?.('FFmpeg Stitch', `Concatenating ${quantizedScenes.length} H.264 segments with AAC audio...`);

    const finResp = await fetchWithRetry('/api/render/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ jobId, sceneCount: quantizedScenes.length, voiceEqPreset: audioSettings.voiceEqPreset || 'none' }),
    });
    const finData = await parseJsonResponse<{ sizeBytes?: number; error?: string }>(finResp);
    if (!finResp.ok) {
      throw new Error(finData.error || 'FFmpeg failed finalizing MP4.');
    }

    // 5. Fetch final MP4 blob for instant in-browser playback, download & Google Drive backup
    onProgress(96, 'Downloading finished MP4...');
    const fileResp = await fetch(`/api/render/file/${encodeURIComponent(jobId)}`, { signal });
    if (!fileResp.ok) {
      throw new Error('Could not retrieve finished MP4 from render server.');
    }
    const blob = await fileResp.blob();
    const url = URL.createObjectURL(blob);

    // Clean temporary render folder cleanly after downloading the blob to browser memory
    void fetch(`/api/render/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
    clearResumeRecord();

    onProgress(100, 'MP4 export ready');
    notifyExportComplete(resolution, (blob.size / (1024 * 1024)).toFixed(2));
    onLog?.(
      'FFmpeg Export',
      `Export complete: ${(blob.size / (1024 * 1024)).toFixed(2)} MB MP4 (${resolution.toUpperCase()}).`,
      'success',
    );

    return {
      jobId,
      blob,
      url,
      extension: 'mp4',
      mimeType: 'video/mp4',
    };
  } catch (err) {
    const cancelled = err instanceof Error && err.message === 'Export cancelled.';
    if (jobId && (cancelled || (completedScenes.size === 0 && !resumedJob && !hasSavedProgress))) {
      void fetch(`/api/render/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
      clearResumeRecord();
    }
    // Otherwise the job (and the rendered scene segments) stay on the server so the next export
    // of the same project can continue instead of starting over.
    throw err;
  }
}
