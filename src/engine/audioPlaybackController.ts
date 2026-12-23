import type { AudioSettings, SceneItem } from '../types/video';
import { scheduleTransitionSfx } from './musicComposer';
import { scheduleSceneCueSfx } from './cueSfx';

interface ActiveVoiceNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class StudioAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceNodes: ActiveVoiceNode[] = [];
  private isPlayingState = false;
  private startedAtCtxTime = 0;
  private startTimelineOffset = 0;
  private totalDuration = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      // Browsers can suspend audio on their own (device change, power saving, background tab).
      // The playhead follows the audio clock, so a suspended context looked like playback "randomly stopping".
      this.ctx.onstatechange = () => this.resumeIfPlaying();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') this.resumeIfPlaying();
        });
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** Resumes the audio clock if the browser suspended it while we are meant to be playing. */
  private resumeIfPlaying() {
    const state = this.ctx?.state as string | undefined;
    if (this.isPlayingState && this.ctx && (state === 'suspended' || state === 'interrupted')) {
      void this.ctx.resume().catch(() => {});
    }
  }

  stop() {
    this.isPlayingState = false;
    if (this.musicSource) {
      try {
        this.musicSource.stop();
        this.musicSource.disconnect();
      } catch {
        // already stopped
      }
      this.musicSource = null;
    }
    if (this.musicGain) {
      try {
        this.musicGain.disconnect();
      } catch {
        // ignore
      }
      this.musicGain = null;
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
    for (const node of this.voiceNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.voiceNodes = [];
  }

  setMuted(muted: boolean) {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.015);
  }

  async playFrom(
    offsetSeconds: number,
    scenes: SceneItem[],
    voiceBuffers: Map<string, AudioBuffer>,
    musicBuffer: AudioBuffer | null,
    audioSettings: AudioSettings,
    muted: boolean,
  ) {
    this.stop();
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const totalDur = scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0);
    this.totalDuration = totalDur;
    const clampedOffset = Math.max(0, Math.min(totalDur, offsetSeconds));
    const now = ctx.currentTime + 0.04;
    this.startedAtCtxTime = now;
    this.startTimelineOffset = clampedOffset;
    this.isPlayingState = true;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0 : 1, now);
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    const effectiveVoiceVol = audioSettings.voiceVolume;
    const effectiveMusicVol = audioSettings.musicVolume;

    // Schedule seamlessly looping background music with dynamic fade-in/out & voice ducking
    if (musicBuffer && effectiveMusicVol > 0.001) {
      const mSource = ctx.createBufferSource();
      mSource.buffer = musicBuffer;
      mSource.loop = true;

      const mGain = ctx.createGain();
      const baseVol = effectiveMusicVol;
      const remaining = Math.max(0.05, totalDur - clampedOffset);

      if (clampedOffset < 0.15) {
        mGain.gain.setValueAtTime(0.001, now);
        mGain.gain.linearRampToValueAtTime(baseVol, now + Math.min(0.8, remaining * 0.2));
      } else {
        mGain.gain.setValueAtTime(baseVol, now);
      }

      if (remaining > 1.8) {
        mGain.gain.setValueAtTime(baseVol, now + remaining - 1.5);
        mGain.gain.linearRampToValueAtTime(0.001, now + remaining + 0.1);
      }

      mSource.connect(mGain);
      mGain.connect(masterGain);

      const musicOffset = clampedOffset % Math.max(0.5, musicBuffer.duration);
      mSource.start(now, musicOffset, remaining + 0.15);

      this.musicSource = mSource;
      this.musicGain = mGain;
    }

    // Schedule scene voiceover buffers, transition SFX, and duck music during speech
    let cursor = 0;
    for (let idx = 0; idx < scenes.length; idx++) {
      const scene = scenes[idx];
      const dur = Math.max(0.5, scene.duration);
      const sceneStart = cursor;
      const sceneEnd = cursor + dur;
      cursor = sceneEnd;

      // Subtle transition SFX on scene boundaries (scenes 1..N-1)
      if (
        idx > 0 &&
        audioSettings.sfxEnabled !== false &&
        sceneStart >= clampedOffset
      ) {
        const sfxTime = now + (sceneStart - clampedOffset);
        scheduleTransitionSfx(
          ctx,
          masterGain,
          sfxTime,
          scene.transition || 'crossfade',
          audioSettings.sfxVolume ?? 0.45,
        );
      }

      // Script-defined '''sound effects''' for this scene
      if (
        scene.sfxCues?.length &&
        audioSettings.sfxEnabled !== false &&
        sceneStart >= clampedOffset
      ) {
        scheduleSceneCueSfx(
          ctx,
          masterGain,
          now + (sceneStart - clampedOffset),
          scene.sfxCues,
          audioSettings.sfxVolume ?? 0.45,
        );
      }

      const buf = voiceBuffers.get(scene.id);
      if (!buf) continue;
      if (sceneEnd <= clampedOffset) continue;

      const vSource = ctx.createBufferSource();
      vSource.buffer = buf;
      if (scene.speechRate && Math.abs(scene.speechRate - 1) > 0.005) vSource.playbackRate.value = Math.max(0.75, Math.min(1.35, scene.speechRate));

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(effectiveVoiceVol, now);

      vSource.connect(vGain);
      vGain.connect(masterGain);

      vSource.onended = () => {
        try {
          vSource.disconnect();
          vGain.disconnect();
        } catch {
          // ignore
        }
      };

      const fadeOutStart = now + Math.max(0.1, totalDur - clampedOffset - 1.6);

      if (sceneStart >= clampedOffset) {
        const when = now + (sceneStart - clampedOffset);
        vSource.start(when, 0, Math.min(buf.duration, dur));

        if (this.musicGain && audioSettings.autoDucking && when < fadeOutStart) {
          const duckVol = effectiveMusicVol * 0.42;
          this.musicGain.gain.setTargetAtTime(duckVol, when, 0.08);
          const recoverAt = Math.min(fadeOutStart - 0.05, when + Math.min(buf.duration, dur) - 0.08);
          if (recoverAt > when + 0.05) {
            this.musicGain.gain.setTargetAtTime(effectiveMusicVol, recoverAt, 0.15);
          }
        }
      } else {
        // Playhead started mid-scene
        const clipOffset = clampedOffset - sceneStart;
        if (clipOffset < buf.duration) {
          const playLen = Math.min(buf.duration - clipOffset, sceneEnd - clampedOffset);
          vSource.start(now, clipOffset, playLen);
          if (this.musicGain && audioSettings.autoDucking && now < fadeOutStart) {
            const duckVol = effectiveMusicVol * 0.42;
            this.musicGain.gain.setTargetAtTime(duckVol, now, 0.05);
            const recoverAt = Math.min(fadeOutStart - 0.05, now + Math.max(0.05, playLen - 0.08));
            if (recoverAt > now + 0.05) {
              this.musicGain.gain.setTargetAtTime(effectiveMusicVol, recoverAt, 0.15);
            }
          }
        }
      }

      this.voiceNodes.push({ source: vSource, gain: vGain });
    }
  }

  getCurrentTime(): number {
    if (!this.isPlayingState || !this.ctx) {
      return this.startTimelineOffset;
    }
    const ctxWithLatency = this.ctx as AudioContext & {
      outputLatency?: number;
      baseLatency?: number;
    };
    const rawLatency = ctxWithLatency.outputLatency || ctxWithLatency.baseLatency || 0;
    // Clamp reported latency to realistic range (0..0.25s) so visual playhead matches heard audio
    const latency = Math.max(0, Math.min(0.25, rawLatency));
    const elapsed = Math.max(0, this.ctx.currentTime - latency - this.startedAtCtxTime);
    return Math.min(this.totalDuration, this.startTimelineOffset + elapsed);
  }

  isPlaying(): boolean {
    return this.isPlayingState;
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
