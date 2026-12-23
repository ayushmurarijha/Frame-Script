import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBeatSyncedCuts,
  analyzeBufferLoudness,
  resolveChapterMusicMood,
  getVoiceEqFilter,
} from './audioMastering.ts';
import type { SceneItem } from '../types/video';

test('applyBeatSyncedCuts nudges scene transitions within +/-150ms to BPM grid', () => {
  const scenes = [
    { id: '1', duration: 2.08 },
    { id: '2', duration: 3.0 },
  ] as unknown as SceneItem[];
  // 120 BPM = 0.5s per beat; 2.08 is 0.08s away from 2.0s -> nudges to 2.0s
  const synced = applyBeatSyncedCuts(scenes, 120, 0.15);
  assert.equal(synced[0].duration, 2.0);
});

test('analyzeBufferLoudness reports peak dBFS, LUFS, and clipping status', () => {
  const quiet = new Float32Array(1000).fill(0.01);
  assert.equal(analyzeBufferLoudness(quiet).status, 'Quiet');

  const hot = new Float32Array(1000).fill(0.99);
  const hotRes = analyzeBufferLoudness(hot);
  assert.equal(hotRes.isClipping, true);
  assert.equal(hotRes.status, 'Hot / Clipping');
});

test('resolveChapterMusicMood switches moods across acts', () => {
  assert.equal(resolveChapterMusicMood(0, 9, 'documentary', ['suspense', 'upbeat', 'cinematic']), 'suspense');
  assert.equal(resolveChapterMusicMood(4, 9, 'documentary', ['suspense', 'upbeat', 'cinematic']), 'upbeat');
  assert.equal(resolveChapterMusicMood(8, 9, 'documentary', ['suspense', 'upbeat', 'cinematic']), 'cinematic');
});

test('getVoiceEqFilter returns FFmpeg equalizer strings for presets', () => {
  assert.ok(getVoiceEqFilter('podcast-warmth').includes('equalizer='));
  assert.ok(getVoiceEqFilter('crisp-documentary').includes('equalizer='));
  assert.ok(getVoiceEqFilter('broadcast-punch').includes('equalizer='));
  assert.equal(getVoiceEqFilter('none'), '');
});
