import type {
  AspectRatio,
  AudioSettings,
  ExportResolution,
  NarratorAvatarSettings,
  SceneItem,
  SubtitleSettings,
} from '../types/video';
import { parseJsonResponse } from '../utils/apiClient';
import { encodeAudioBufferToWavBytes, scheduleTransitionSfx } from './musicComposer';
import { getCanvasDimensions, renderTimelineFrame } from './videoCanvasRenderer';
import type { ExportResult } from './videoExporter';

export interface FfmpegExportResult extends ExportResult {
  jobId: string;
}

const RENDER_FPS = 24;
const FRAME_BATCH_SIZE = 16;

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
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
  const sampleRate = 44100;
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
        const duckVol = audioSettings.musicVolume * 0.42;
        musicGain.gain.setTargetAtTime(duckVol, cursor, 0.08);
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

  if (scenes.length === 0) {
    throw new Error('No scenes to export.');
  }

  const { width, height } = getCanvasDimensions(aspectRatio, resolution);
  let jobId = '';

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new Error('Export cancelled.');
    }
  };

  try {
    onProgress(2, `Initializing ${resolution.toUpperCase()} FFmpeg render...`);
    onLog?.('FFmpeg Export', `Starting ${width}x${height} @ ${RENDER_FPS}fps render for ${scenes.length} scenes.`);

    // 1. Initialize server FFmpeg workspace
    const initResp = await fetch('/api/render/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ width, height, fps: RENDER_FPS }),
    });
    const initData = await parseJsonResponse<{ jobId?: string; error?: string }>(initResp);
    if (!initResp.ok || !initData.jobId) {
      throw new Error(initData.error || 'Could not start FFmpeg render job.');
    }
    jobId = initData.jobId;

    // 2. Render master stereo WAV track (voice + music + SFX + fadeout) and upload binary
    checkAborted();
    onProgress(5, 'Mixing master studio audio (voice + music + SFX)...');
    const wavBytes = await renderMasterMixWavBytes({
      scenes,
      audioSettings,
      voiceBuffers,
      musicBuffer,
    });
    checkAborted();

    const wavBlob = new Blob([new Uint8Array(wavBytes)], { type: 'application/octet-stream' });
    const audioResp = await fetch(`/api/render/audio/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      signal,
      body: wavBlob,
    });
    if (!audioResp.ok) {
      const audioErr = await parseJsonResponse<{ error?: string }>(audioResp);
      throw new Error(audioErr.error || 'Failed to upload master audio track.');
    }
    onLog?.('FFmpeg Audio', `Mixed & uploaded ${(wavBytes.byteLength / (1024 * 1024)).toFixed(2)} MB studio WAV.`);

    // 3. Render scenes one by one onto offscreen canvas and encode segments immediately
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create 2D export canvas.');
    }

    let sceneStartTimelineSec = 0;
    for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
      checkAborted();
      const scene = scenes[sceneIdx];
      const dur = Math.max(0.5, scene.duration);
      const sceneFrameCount = Math.max(12, Math.round(dur * RENDER_FPS));

      const basePct = 10 + Math.round((sceneIdx / scenes.length) * 76);
      onProgress(
        basePct,
        `Rendering scene ${sceneIdx + 1} / ${scenes.length} (${resolution.toUpperCase()})...`,
      );

      let frameBatch: string[] = [];
      let batchStartIndex = 0;

      for (let f = 0; f < sceneFrameCount; f++) {
        checkAborted();
        const t = sceneStartTimelineSec + f / RENDER_FPS;
        renderTimelineFrame(
          ctx,
          width,
          height,
          scenes,
          t,
          subtitles,
          imageCache,
          narrator,
          voiceBuffers,
        );

        frameBatch.push(canvas.toDataURL('image/jpeg', 0.9));

        if (frameBatch.length >= FRAME_BATCH_SIZE || f === sceneFrameCount - 1) {
          const uploadResp = await fetch('/api/render/scene-frames', {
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
          await yieldToBrowser();
        }
      }

      // Immediately encode this scene into a standalone H.264 segment & purge raw JPEGs on disk
      const encResp = await fetch('/api/render/encode-scene', {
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
    onLog?.('FFmpeg Stitch', `Concatenating ${scenes.length} H.264 segments with AAC audio...`);

    const finResp = await fetch('/api/render/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ jobId, sceneCount: scenes.length }),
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
