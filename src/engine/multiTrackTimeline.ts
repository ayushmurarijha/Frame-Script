/**
 * Upgrade #4 (v35): True Multi-Track Timeline Engine (V1/V2/V3 + A1/A2/A3 & J/L-Cuts)
 * Projects scenes onto independent video (V1/V2/V3) and audio (A1/A2/A3) tracks,
 * supports J-cut / L-cut audio overlap offsets, razor-blade splitting at exact
 * playhead timestamps, magnetic edge snapping, and mute/solo/visibility evaluation.
 */
import type { SceneItem } from '../types/video';

export type VideoTrackId = 'V1' | 'V2' | 'V3';
export type AudioTrackId = 'A1' | 'A2' | 'A3';
export type TrackId = VideoTrackId | AudioTrackId;

export interface TimelineClip {
  id: string;
  trackId: TrackId;
  sceneId?: string;
  label: string;
  startSec: number;
  durationSec: number;
  sourceOffsetSec: number;
  gainDb?: number;
  opacity?: number;
  jCutLeadSec?: number; // audio starts earlier than visual cut (>= 0)
  lCutTrailSec?: number; // audio trails past visual cut (>= 0)
  locked?: boolean;
}

export interface TimelineTrack {
  id: TrackId;
  kind: 'video' | 'audio';
  name: string;
  muted: boolean;
  solo: boolean;
  hidden: boolean;
  locked: boolean;
  clips: TimelineClip[];
}

export interface MultiTrackTimeline {
  tracks: Record<TrackId, TimelineTrack>;
  totalDurationSec: number;
}

const TRACK_ORDER: TrackId[] = ['V3', 'V2', 'V1', 'A1', 'A2', 'A3'];

function createEmptyTracks(): Record<TrackId, TimelineTrack> {
  return {
    V3: { id: 'V3', kind: 'video', name: 'V3 · Captions & HUD', muted: false, solo: false, hidden: false, locked: false, clips: [] },
    V2: { id: 'V2', kind: 'video', name: 'V2 · Overlays & Stickman', muted: false, solo: false, hidden: false, locked: false, clips: [] },
    V1: { id: 'V1', kind: 'video', name: 'V1 · Primary Visuals', muted: false, solo: false, hidden: false, locked: false, clips: [] },
    A1: { id: 'A1', kind: 'audio', name: 'A1 · Voiceover', muted: false, solo: false, hidden: false, locked: false, clips: [] },
    A2: { id: 'A2', kind: 'audio', name: 'A2 · Music Bed', muted: false, solo: false, hidden: false, locked: false, clips: [] },
    A3: { id: 'A3', kind: 'audio', name: 'A3 · SFX & Ambience', muted: false, solo: false, hidden: false, locked: false, clips: [] },
  };
}

function roundMs(sec: number): number {
  return Number(Math.max(0, sec).toFixed(3));
}

export function computeTimelineDuration(tracks: Record<TrackId, TimelineTrack>): number {
  let maxEnd = 0;
  for (const id of TRACK_ORDER) {
    for (const clip of tracks[id].clips) {
      const end = clip.startSec + clip.durationSec;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return roundMs(maxEnd);
}

/**
 * Projects a linear SceneItem[] storyboard onto a 6-track MultiTrackTimeline.
 */
export function convertScenesToMultiTrack(scenes: SceneItem[]): MultiTrackTimeline {
  const tracks = createEmptyTracks();
  let cursor = 0;

  scenes.forEach((scene, idx) => {
    const dur = Math.max(0.5, Number(scene.duration || 3));
    const startSec = roundMs(cursor);

    // V1: primary visual
    tracks.V1.clips.push({
      id: `v1_${scene.id}`,
      trackId: 'V1',
      sceneId: scene.id,
      label: scene.photoCaption || `Scene ${idx + 1}`,
      startSec,
      durationSec: roundMs(dur),
      sourceOffsetSec: 0,
      opacity: 1,
      locked: Boolean(scene.locked),
    });

    // V2: stickman / motion overlay if applicable
    if (scene.visualType === 'stickman' || scene.calloutStat) {
      tracks.V2.clips.push({
        id: `v2_${scene.id}`,
        trackId: 'V2',
        sceneId: scene.id,
        label: scene.calloutStat || `Overlay ${idx + 1}`,
        startSec,
        durationSec: roundMs(dur),
        sourceOffsetSec: 0,
        opacity: 1,
      });
    }

    // V3: subtitle / ticker layer
    if ((scene.subtitleText || scene.narration || '').trim()) {
      tracks.V3.clips.push({
        id: `v3_${scene.id}`,
        trackId: 'V3',
        sceneId: scene.id,
        label: (scene.subtitleText || scene.narration || '').trim().slice(0, 32),
        startSec,
        durationSec: roundMs(dur),
        sourceOffsetSec: 0,
      });
    }

    // A1: narration voiceover
    if (scene.audioBase64 || (scene.narration || '').trim()) {
      tracks.A1.clips.push({
        id: `a1_${scene.id}`,
        trackId: 'A1',
        sceneId: scene.id,
        label: `VO ${idx + 1}`,
        startSec,
        durationSec: roundMs(dur),
        sourceOffsetSec: 0,
        gainDb: scene.voiceGainDb ?? 0,
      });
    }

    cursor += dur;
  });

  const totalDurationSec = roundMs(cursor);
  if (totalDurationSec > 0) {
    tracks.A2.clips.push({
      id: 'a2_music_bed',
      trackId: 'A2',
      label: 'Background Music Bed',
      startSec: 0,
      durationSec: totalDurationSec,
      sourceOffsetSec: 0,
      gainDb: -14,
    });
  }

  return { tracks, totalDurationSec };
}

/**
 * Applies a J-cut (audio leads in before visual cut) and/or L-cut (audio trails past visual cut)
 * to a specific audio clip, clamping startSec >= 0 and max overlap <= 2.5s.
 */
export function applyJlCutToClip(
  timeline: MultiTrackTimeline,
  clipId: string,
  jCutLeadSec = 0,
  lCutTrailSec = 0,
): MultiTrackTimeline {
  const safeJ = Math.max(0, Math.min(2.5, jCutLeadSec));
  const safeL = Math.max(0, Math.min(2.5, lCutTrailSec));

  const nextTracks = createEmptyTracks();
  for (const id of TRACK_ORDER) {
    nextTracks[id] = {
      ...timeline.tracks[id],
      clips: timeline.tracks[id].clips.map((clip) => {
        if (clip.id !== clipId || clip.locked) return { ...clip };
        const prevJ = clip.jCutLeadSec ?? 0;
        const prevL = clip.lCutTrailSec ?? 0;
        const baseStart = clip.startSec + prevJ;
        const baseDur = Math.max(0.2, clip.durationSec - prevJ - prevL);
        const appliedJ = Math.min(safeJ, baseStart);
        const newStart = roundMs(baseStart - appliedJ);
        const newDur = roundMs(baseDur + appliedJ + safeL);
        return {
          ...clip,
          startSec: newStart,
          durationSec: newDur,
          jCutLeadSec: roundMs(appliedJ),
          lCutTrailSec: roundMs(safeL),
        };
      }),
    };
  }

  return {
    tracks: nextTracks,
    totalDurationSec: computeTimelineDuration(nextTracks),
  };
}

/**
 * Razor / Blade Tool: splits a clip at an exact playhead timestamp (splitTimeSec).
 */
export function splitClipAtTime(
  timeline: MultiTrackTimeline,
  clipId: string,
  splitTimeSec: number,
): MultiTrackTimeline {
  const nextTracks = createEmptyTracks();
  for (const id of TRACK_ORDER) {
    const outClips: TimelineClip[] = [];
    for (const clip of timeline.tracks[id].clips) {
      const endSec = clip.startSec + clip.durationSec;
      if (
        clip.id === clipId &&
        !clip.locked &&
        splitTimeSec > clip.startSec + 0.1 &&
        splitTimeSec < endSec - 0.1
      ) {
        const leftDur = roundMs(splitTimeSec - clip.startSec);
        const rightDur = roundMs(endSec - splitTimeSec);
        outClips.push({
          ...clip,
          id: `${clip.id}_a`,
          durationSec: leftDur,
        });
        outClips.push({
          ...clip,
          id: `${clip.id}_b`,
          startSec: roundMs(splitTimeSec),
          durationSec: rightDur,
          sourceOffsetSec: roundMs(clip.sourceOffsetSec + leftDur),
        });
      } else {
        outClips.push({ ...clip });
      }
    }
    nextTracks[id] = { ...timeline.tracks[id], clips: outClips };
  }

  return {
    tracks: nextTracks,
    totalDurationSec: computeTimelineDuration(nextTracks),
  };
}

/**
 * Evaluates all active video & audio clips at a given playhead time, respecting mute/solo/hidden.
 */
export function resolveActiveClipsAtTime(
  timeline: MultiTrackTimeline,
  timeSec: number,
): { videoClips: TimelineClip[]; audioClips: TimelineClip[] } {
  const audioTracks: AudioTrackId[] = ['A1', 'A2', 'A3'];
  const anyAudioSolo = audioTracks.some((id) => timeline.tracks[id].solo);

  const videoClips: TimelineClip[] = [];
  for (const id of ['V1', 'V2', 'V3'] as VideoTrackId[]) {
    const track = timeline.tracks[id];
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (timeSec >= clip.startSec && timeSec < clip.startSec + clip.durationSec) {
        videoClips.push(clip);
      }
    }
  }

  const audioClips: TimelineClip[] = [];
  for (const id of audioTracks) {
    const track = timeline.tracks[id];
    if (track.muted) continue;
    if (anyAudioSolo && !track.solo) continue;
    for (const clip of track.clips) {
      if (timeSec >= clip.startSec && timeSec < clip.startSec + clip.durationSec) {
        audioClips.push(clip);
      }
    }
  }

  return { videoClips, audioClips };
}

/**
 * Magnetic Snapping: snaps candidateSec to the nearest clip start/end edge within thresholdSec.
 */
export function snapTimeToTrackEdges(
  timeline: MultiTrackTimeline,
  candidateSec: number,
  thresholdSec = 0.15,
): { snappedSec: number; didSnap: boolean } {
  let bestSec = candidateSec;
  let bestDist = thresholdSec;
  let didSnap = false;

  for (const id of TRACK_ORDER) {
    for (const clip of timeline.tracks[id].clips) {
      for (const edge of [clip.startSec, clip.startSec + clip.durationSec]) {
        const d = Math.abs(candidateSec - edge);
        if (d <= bestDist) {
          bestDist = d;
          bestSec = edge;
          didSnap = true;
        }
      }
    }
  }

  return { snappedSec: roundMs(bestSec), didSnap };
}
