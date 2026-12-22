import { DEFAULT_EXPORT_QUALITY, EXPORT_QUALITY_PROFILES, isExportQuality } from '../utils/exportQuality';
import type {
  AspectRatio,
  AudioSettings,
  ExportQuality,
  ExportResolution,
  NarratorAvatarSettings,
  SceneItem,
  SubtitleSettings,
} from '../types/video';
import { quantizeScenesForFps } from './ffmpegExporter';
import { scheduleTransitionSfx } from './musicComposer';
import { scheduleSceneCueSfx } from './cueSfx';
import { buildTimedSubtitleCues } from './subtitleRenderer';
import { computeFallbackWordTimings } from './subtitleSync';
import { getCanvasDimensions, renderTimelineFrame } from './videoCanvasRenderer';

export interface ExportResult {
  blob: Blob;
  url: string;
  extension: string;
  mimeType: string;
}

function formatMmSs(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(Math.min(999, ms)).padStart(3, '0')}`;
}

/**
 * Generates a perfectly synchronized .srt subtitle file matching the exact audio-locked word timings.
 */
export function buildSrtSubtitles(scenes: SceneItem[], subtitles: SubtitleSettings): string {
  const syncedScenes = quantizeScenesForFps(scenes, 24);
  const lines: string[] = [];
  let cueIndex = 1;
  let elapsed = 0;
  const offsetSec = (subtitles.syncOffsetMs ?? 0) / 1000;

  for (const scene of syncedScenes) {
    const dur = Math.max(0.5, scene.duration);
    const text = (scene.subtitleText || scene.narration || '').trim();
    if (text) {
      const rawWords = text.split(/\s+/).filter(Boolean);
      const timings =
        scene.wordTimings && scene.wordTimings.length === rawWords.length
          ? scene.wordTimings.map((t, idx) => ({ ...t, word: rawWords[idx] }))
          : computeFallbackWordTimings(text, dur);

      const cues = buildTimedSubtitleCues(timings, subtitles.wordsPerCue);
      for (const cue of cues) {
        const start = Math.max(0, elapsed + cue.startSec - offsetSec);
        const end = Math.max(start + 0.15, elapsed + cue.endSec - offsetSec);
        const caption = cue.words.map((w) => w.word).join(' ');
        lines.push(`${cueIndex}`);
        lines.push(`${formatSrtTime(start)} --> ${formatSrtTime(end)}`);
        lines.push(subtitles.uppercase ? caption.toUpperCase() : caption);
        lines.push('');
        cueIndex++;
      }
    }
    elapsed += dur;
  }

  return lines.join('\n');
}

function pickRecorderMimeType(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export async function exportProjectToVideo(params: {
  scenes: SceneItem[];
  aspectRatio: AspectRatio;
  resolution?: ExportResolution;
  quality?: ExportQuality;
  subtitles: SubtitleSettings;
  audioSettings: AudioSettings;
  narrator?: NarratorAvatarSettings;
  voiceBuffers: Map<string, AudioBuffer>;
  musicBuffer: AudioBuffer | null;
  imageCache: Map<string, HTMLImageElement>;
  onProgress: (percent: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const {
    scenes,
    aspectRatio,
    resolution = '720p',
    quality: requestedQuality,
    subtitles,
    audioSettings,
    narrator,
    voiceBuffers,
    musicBuffer,
    imageCache,
    onProgress,
    signal,
  } = params;

  if (scenes.length === 0) {
    throw new Error('No scenes to export.');
  }

  const syncedScenes = quantizeScenesForFps(scenes, 24);
  const { width, height } = getCanvasDimensions(aspectRatio, resolution);
  const totalDuration = syncedScenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video export.');
  }

  // Create dedicated AudioContext for mixing voiceovers + background music into MediaStream
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const dest = audioCtx.createMediaStreamDestination();

  // Keep silent oscillator connected so audio track never goes empty if user has no audio
  const keepAliveOsc = audioCtx.createOscillator();
  const keepAliveGain = audioCtx.createGain();
  keepAliveGain.gain.setValueAtTime(0.00001, audioCtx.currentTime);
  keepAliveOsc.connect(keepAliveGain);
  keepAliveGain.connect(dest);

  const startCtxTime = audioCtx.currentTime + 0.12;
  keepAliveOsc.start(startCtxTime);
  keepAliveOsc.stop(startCtxTime + totalDuration + 0.3);

  let musicGain: GainNode | null = null;
  let musicSource: AudioBufferSourceNode | null = null;
  const fadeOutStart = startCtxTime + Math.max(0.2, totalDuration - 1.6);

  if (musicBuffer && audioSettings.musicVolume > 0.001) {
    musicSource = audioCtx.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;

    musicGain = audioCtx.createGain();
    musicGain.gain.setValueAtTime(0.001, startCtxTime);
    musicGain.gain.linearRampToValueAtTime(
      audioSettings.musicVolume,
      startCtxTime + Math.min(0.8, totalDuration * 0.15),
    );
    if (totalDuration > 2.0) {
      musicGain.gain.setValueAtTime(audioSettings.musicVolume, fadeOutStart);
      musicGain.gain.linearRampToValueAtTime(0.001, startCtxTime + totalDuration + 0.15);
    }

    musicSource.connect(musicGain);
    musicGain.connect(dest);
    musicSource.start(startCtxTime, 0, totalDuration + 0.25);
  }

  let cursor = 0;
  for (let i = 0; i < syncedScenes.length; i++) {
    const scene = syncedScenes[i];
    const dur = Math.max(0.5, scene.duration);
    const when = startCtxTime + cursor;
    if (i > 0 && audioSettings.sfxEnabled !== false) {
      scheduleTransitionSfx(
        audioCtx,
        dest,
        when,
        scene.transition || 'crossfade',
        audioSettings.sfxVolume ?? 0.45,
      );
    }
    if (scene.sfxCues?.length && audioSettings.sfxEnabled !== false) {
      scheduleSceneCueSfx(audioCtx, dest, when, scene.sfxCues, audioSettings.sfxVolume ?? 0.45);
    }
    const buf = voiceBuffers.get(scene.id);
    if (buf) {
      const vSrc = audioCtx.createBufferSource();
      vSrc.buffer = buf;
      const vGain = audioCtx.createGain();
      vGain.gain.setValueAtTime(audioSettings.voiceVolume, when);
      vSrc.connect(vGain);
      vGain.connect(dest);
      vSrc.onended = () => {
        try {
          vSrc.disconnect();
          vGain.disconnect();
        } catch {
          // ignore
        }
      };
      vSrc.start(when, 0, Math.min(buf.duration, dur));

      if (musicGain && audioSettings.autoDucking && when < fadeOutStart) {
        const duckVol = audioSettings.musicVolume * 0.42;
        musicGain.gain.setTargetAtTime(duckVol, when, 0.08);
        const recoverAt = Math.min(fadeOutStart - 0.05, when + Math.min(buf.duration, dur) - 0.08);
        if (recoverAt > when + 0.05) {
          musicGain.gain.setTargetAtTime(audioSettings.musicVolume, recoverAt, 0.15);
        }
      }
    }
    cursor += dur;
  }

  // Adaptive HD bitrate so 10-30 minute exports remain crisp while staying browser memory-safe
  const qualityProfile =
    EXPORT_QUALITY_PROFILES[isExportQuality(requestedQuality) ? requestedQuality : DEFAULT_EXPORT_QUALITY];
  const baseBitsPerSecond =
    totalDuration > 1200
      ? 2_400_000
      : totalDuration > 600
        ? 3_000_000
        : totalDuration > 180
          ? 4_200_000
          : 5_500_000;
  // Scale with canvas size (relative to 1080p) and the chosen quality preset, capped for browser memory.
  const pixelScale = Math.min(4, (width * height) / (1920 * 1080));
  const videoBitsPerSecond = Math.round(
    Math.min(40_000_000, baseBitsPerSecond * Math.max(0.5, pixelScale) * qualityProfile.browserBitrateScale),
  );

  // Combine video stream from canvas with mixed studio audio stream
  const videoStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = pickRecorderMimeType();
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType
      ? {
          mimeType,
          videoBitsPerSecond,
          audioBitsPerSecond: qualityProfile.audioKbps * 1000,
        }
      : undefined,
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      try {
        musicSource?.stop();
      } catch {
        // ignore
      }
      void audioCtx.close();
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanup();
      reject(new Error('Export cancelled.'));
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('MediaRecorder encountered an error during video export.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const finalType = mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalType });
      const url = URL.createObjectURL(blob);
      onProgress(100, 'Video ready');
      resolve({ blob, url, extension, mimeType: finalType });
    };

    // Draw initial frame before starting recorder (1000ms timeslice reduces memory churn on long videos)
    renderTimelineFrame(
      ctx,
      width,
      height,
      syncedScenes,
      0,
      subtitles,
      imageCache,
      narrator,
      voiceBuffers,
    );
    recorder.start(1000);

    const totalFormatted = formatMmSs(totalDuration);

    const tick = () => {
      if (settled) return;
      const elapsed = Math.max(0, audioCtx.currentTime - startCtxTime);
      renderTimelineFrame(
        ctx,
        width,
        height,
        syncedScenes,
        Math.min(totalDuration, elapsed),
        subtitles,
        imageCache,
        narrator,
        voiceBuffers,
      );

      const pct = Math.min(99, Math.round((elapsed / totalDuration) * 100));
      onProgress(pct, `Rendering ${formatMmSs(Math.min(totalDuration, elapsed))} / ${totalFormatted}`);

      if (elapsed >= totalDuration + 0.12) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
