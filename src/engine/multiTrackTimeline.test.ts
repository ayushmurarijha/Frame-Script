import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertScenesToMultiTrack,
  applyJlCutToClip,
  splitClipAtTime,
  resolveActiveClipsAtTime,
  snapTimeToTrackEdges,
} from './multiTrackTimeline.ts';
import type { SceneItem } from '../types/video';

const SAMPLE_SCENES = [
  { id: 's1', narration: 'Opening hook.', visualType: 'cinematic', duration: 4, calloutStat: '$10B' },
  { id: 's2', narration: 'Second beat.', visualType: 'stickman', duration: 5 },
] as unknown as SceneItem[];

test('convertScenesToMultiTrack builds V1-V3 and A1-A3 tracks with accurate duration', () => {
  const tl = convertScenesToMultiTrack(SAMPLE_SCENES);
  assert.equal(tl.totalDurationSec, 9);
  assert.equal(tl.tracks.V1.clips.length, 2);
  assert.equal(tl.tracks.V2.clips.length, 2);
  assert.equal(tl.tracks.A1.clips.length, 2);
  assert.equal(tl.tracks.A2.clips.length, 1);
  assert.equal(tl.tracks.V1.clips[1].startSec, 4);
});

test('applyJlCutToClip shifts audio lead-in (J-cut) and trail-out (L-cut) cleanly', () => {
  const tl = convertScenesToMultiTrack(SAMPLE_SCENES);
  const jl = applyJlCutToClip(tl, 'a1_s2', 0.5, 0.75);
  const clip = jl.tracks.A1.clips.find((c) => c.id === 'a1_s2')!;
  assert.equal(clip.startSec, 3.5);
  assert.equal(clip.durationSec, 6.25);
  assert.equal(clip.jCutLeadSec, 0.5);
  assert.equal(clip.lCutTrailSec, 0.75);
});

test('splitClipAtTime (razor tool), resolveActiveClipsAtTime (mute/solo), and magnetic snapping work', () => {
  const tl = convertScenesToMultiTrack(SAMPLE_SCENES);
  const split = splitClipAtTime(tl, 'v1_s2', 6.5);
  assert.equal(split.tracks.V1.clips.length, 3);
  const rightHalf = split.tracks.V1.clips.find((c) => c.id === 'v1_s2_b')!;
  assert.equal(rightHalf.startSec, 6.5);
  assert.equal(rightHalf.sourceOffsetSec, 2.5);

  // Solo A1 should silence A2 music bed
  split.tracks.A1.solo = true;
  const active = resolveActiveClipsAtTime(split, 5.0);
  assert.ok(active.audioClips.every((c) => c.trackId === 'A1'));
  assert.ok(active.videoClips.some((c) => c.trackId === 'V1'));

  // Magnetic snapping within 0.15s of edge 4.0s
  const snap = snapTimeToTrackEdges(split, 4.08, 0.15);
  assert.equal(snap.didSnap, true);
  assert.equal(snap.snappedSec, 4);
});
