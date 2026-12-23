import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitSceneManually,
  mergeSceneWithNext,
  reorderScenesById,
  computeTimelineChapters,
  applyBulkSceneUpdate,
  searchAndReplaceScenes,
} from './timelineEditorOps.ts';
import type { SceneItem } from '../types/video';

const mk = (id: string, narration: string, duration = 4): SceneItem =>
  ({ id, narration, subtitleText: narration, duration, visualType: 'cinematic', cameraMotion: 'ken-burns', transition: 'crossfade' }) as unknown as SceneItem;

test('splitSceneManually splits at sentence midpoint and resets audio', () => {
  const scenes = [mk('s1', 'First sentence here. Second sentence follows.', 6)];
  const res = splitSceneManually(scenes, 's1', () => 's2');
  assert.equal(res.scenes.length, 2);
  assert.equal(res.newSceneId, 's2');
  assert.equal(res.scenes[0].narration, 'First sentence here.');
  assert.equal(res.scenes[1].narration, 'Second sentence follows.');
});

test('mergeSceneWithNext combines narration and durations', () => {
  const scenes = [mk('s1', 'Hello', 3), mk('s2', 'world.', 2.5)];
  const merged = mergeSceneWithNext(scenes, 's1');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].narration, 'Hello world.');
  assert.equal(merged[0].duration, 5.5);
});

test('reorderScenesById moves a scene cleanly', () => {
  const scenes = [mk('a', 'A'), mk('b', 'B'), mk('c', 'C')];
  const reordered = reorderScenesById(scenes, 'c', 'a');
  assert.deepEqual(reordered.map((s) => s.id), ['c', 'a', 'b']);
});

test('applyBulkSceneUpdate updates only selected IDs', () => {
  const scenes = [mk('a', 'A'), mk('b', 'B'), mk('c', 'C')];
  const updated = applyBulkSceneUpdate(scenes, new Set(['a', 'c']), { cameraMotion: 'zoom-in' });
  assert.equal(updated[0].cameraMotion, 'zoom-in');
  assert.equal(updated[1].cameraMotion, 'ken-burns');
  assert.equal(updated[2].cameraMotion, 'zoom-in');
});

test('searchAndReplaceScenes replaces across all scenes', () => {
  const scenes = [mk('a', 'Reliance Jio grew fast.'), mk('b', 'Jio changed telecom.')];
  const res = searchAndReplaceScenes(scenes, 'Jio', 'JioStar');
  assert.equal(res.matchCount, 2);
  assert.equal(res.updatedSceneCount, 2);
  assert.equal(res.scenes[0].narration, 'Reliance JioStar grew fast.');
});

test('computeTimelineChapters groups scenes into acts', () => {
  const scenes = Array.from({ length: 13 }, (_, i) => mk(`s${i}`, `Line ${i}`));
  const chapters = computeTimelineChapters(scenes, 6);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].startIdx, 0);
  assert.equal(chapters[0].endIdx, 5);
});
