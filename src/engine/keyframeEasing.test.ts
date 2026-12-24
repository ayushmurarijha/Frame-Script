import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEasingPreset,
  evaluateCubicBezier,
  evaluateSceneKeyframes,
} from './keyframeEasing.ts';

test('evaluateCubicBezier honors boundary values and preset shapes', () => {
  assert.equal(evaluateCubicBezier(0, [0.22, 1, 0.36, 1]), 0);
  assert.equal(evaluateCubicBezier(1, [0.22, 1, 0.36, 1]), 1);
  assert.equal(applyEasingPreset(0.5, 'linear'), 0.5);

  // ease-out / cinematic accelerates early so midpoint > 0.5
  assert.ok(applyEasingPreset(0.5, 'cinematic') > 0.7);
  // overshoot exceeds 1.0 before settling back to 1.0
  assert.ok(applyEasingPreset(0.65, 'overshoot') > 1.0);
});

test('evaluateSceneKeyframes interpolates scale, position, opacity, and rotation cleanly', () => {
  const kfs = [
    { timeSec: 0, scale: 1.0, offsetX: -40, opacity: 0, rotationDeg: -4 },
    { timeSec: 2, scale: 1.2, offsetX: 40, opacity: 1, rotationDeg: 0, easing: 'linear' as const },
  ];

  const start = evaluateSceneKeyframes(kfs, 0);
  assert.equal(start.scale, 1);
  assert.equal(start.opacity, 0);

  const mid = evaluateSceneKeyframes(kfs, 1);
  assert.equal(mid.scale, 1.1);
  assert.equal(mid.offsetX, 0);
  assert.equal(mid.opacity, 0.5);
  assert.equal(mid.rotationDeg, -2);

  const end = evaluateSceneKeyframes(kfs, 3);
  assert.equal(end.scale, 1.2);
  assert.equal(end.opacity, 1);
});
