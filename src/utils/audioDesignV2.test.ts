import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dbToLinearGain,
  normalizeSceneFadeTrim,
  clampPitchTempoDrift,
  buildDeclickDeesserFilter,
  parseCustomSfxTags,
  computeBeatGridTicks,
  computeStickmanStereoPan,
  computeVoiceSpeedMatch,
  silenceDbToAmplitude,
  buildAudioStemsManifest,
} from './audioDesignV2.ts';
import type { SceneItem } from '../types/video';

test('dbToLinearGain and normalizeSceneFadeTrim clamp values safely', () => {
  assert.equal(dbToLinearGain(0), 1);
  assert.ok(dbToLinearGain(6) > 1.9);
  assert.ok(dbToLinearGain(-12) < 0.3);

  const fades = normalizeSceneFadeTrim(2.0, 1.2, 1.2);
  assert.equal(fades.fadeInSec, 0.7);
  assert.equal(fades.fadeOutSec, 0.7);
});

test('clampPitchTempoDrift clamps aggressive drift', () => {
  const res = clampPitchTempoDrift(1.4, 4);
  assert.equal(res.safeRate, 1.12);
  assert.equal(res.safeSemitones, 1.5);
  assert.equal(res.clamped, true);
});

test('declick filter, custom SFX tags, and beat grid ticks work', () => {
  assert.ok(buildDeclickDeesserFilter(true).includes('adeclick'));
  assert.equal(buildDeclickDeesserFilter(false), '');

  const tags = parseCustomSfxTags('Flash! [sfx:camera] Then a [sfx:riser] hits.');
  assert.equal(tags.length, 2);
  assert.equal(tags[0].assetUrl, '/assets/sfx/camera.mp3');

  const ticks = computeBeatGridTicks(10, 120);
  assert.equal(ticks[0], 0);
  assert.equal(ticks[1], 0.5);
  assert.ok(ticks.length >= 20);
});

test('dual-character stereo pan, speed match, silence threshold, and stems manifest work', () => {
  const panA = computeStickmanStereoPan({ stickman: { secondCharacter: true } } as unknown as SceneItem, 'A');
  const panB = computeStickmanStereoPan({ stickman: { secondCharacter: true } } as unknown as SceneItem, 'B');
  assert.equal(panA, -0.25);
  assert.equal(panB, 0.25);

  const speeds = computeVoiceSpeedMatch([{ id: 's1', narration: 'word '.repeat(20), duration: 10 }], 150);
  assert.ok(speeds[0].recommendedRate > 1.0);

  assert.ok(silenceDbToAmplitude(-40) < silenceDbToAmplitude(-25));

  const manifest = buildAudioStemsManifest('Test Video', [
    { id: '1', narration: '[sfx:boom] Hello', audioBase64: 'AAA' },
  ] as unknown as SceneItem[]);
  assert.equal(manifest.stems.length, 3);
  assert.equal(manifest.stems[0].sceneCount, 1);
  assert.equal(manifest.stems[2].sceneCount, 1);
});
