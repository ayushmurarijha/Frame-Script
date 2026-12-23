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
import { encodeAudioBufferToWavBytes, scheduleTransitionSfx } from './musicComposer';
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

async function renderMasterMixWavBytes(params: {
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

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new Error('Export cancelled.');
    }
  };

  try {
    onProgress(2, `Initializing ${resolution.toUpperCase()} FFmpeg render...`);
    onLog?.('FFmpeg Export', `Starting ${width}x${height} @ ${renderFps}fps (${EXPORT_QUALITY_PROFILES[quality].label} quality) render for ${quantizedScenes.length} scenes.`);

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

    const totalRenderDuration = quantizedScenes.reduce((sum, s) => sum + s.duration, 0);
    const frameBatchSize = totalRenderDuration > 300 ? 24 : FRAME_BATCH_SIZE;

    // 3. Render scenes one by one onto offscreen canvas and encode segments immediately
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create 2D export canvas.');
    }

    let sceneStartTimelineSec = 0;
    for (let sceneIdx = 0; sceneIdx < quantizedScenes.length; sceneIdx++) {
      checkAborted();
      const scene = quantizedScenes[sceneIdx];
      const dur = scene.duration;
      const sceneFrameCount = Math.max(12, Math.round(dur * renderFps));

      const basePct = 10 + Math.round((sceneIdx / quantizedScenes.length) * 76);
      onProgress(
        basePct,
        `Rendering scene ${sceneIdx + 1} / ${quantizedScenes.length} (${resolution.toUpperCase()})...`,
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
          imageCache,
          narrator,
          voiceBuffers,
        );

        const dataUrl = canvas.toDataURL('image/jpeg', frameJpegQuality);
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

      // Immediately encode this scene into a standalone H.264 segment & purge raw JPEGs on disk
      const encResp = await fetchWithRetry('/api/render/encode-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({ jobId, sceneIndex: sceneIdx }),
      });
      if (!encResp.ok) {
        const encErr = await parseJsonResponse<{ error?: string }>(encResp);
        throw new Error(encErr.error || `FFmpeg failed encoding scene ${sceneIdx + 1}.`);
      }

      sceneStartTimelineSec += dur;
    }

    // 4. Concatenate all segments & mux studio AAC audio into final MP4
    checkAborted();
    onProgress(90, 'Stitching scenes & mastering final MP4...');
    onLog?.('FFmpeg Stitch', `Concatenating ${quantizedScenes.length} H.264 segments with AAC audio...`);

    const finResp = await fetchWithRetry('/api/render/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ jobId, sceneCount: quantizedScenes.length }),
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

    onProgress(100, 'MP4 export ready');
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
    if (jobId) {
      void fetch(`/api/render/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
    }
    throw err;
  }
}
