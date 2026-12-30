import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkScene1RealPhotoLock,
  detectAndStripOpeningGreetings,
  evaluate15SecondHookZone,
  scoreParadoxAndStakes,
  measureVisualChangeFrequency,
} from './hookRetentionBatch5.ts';

test('Batch 5 (21-25): Scene 1 photo lock, greeting stripper, 15s hook, paradox score, and visual pace work', () => {
  assert.equal(checkScene1RealPhotoLock({ id: 's1', visualType: 'stickman' }).passed, false);
  assert.equal(
    checkScene1RealPhotoLock({ id: 's1', visualType: 'cinematic', selectedPhotoUrl: 'https://img/a.jpg' }).passed,
    true,
  );

  const stripped = detectAndStripOpeningGreetings('Namaskar Dosto! Welcome back! IPL value $20.6B hai.');
  assert.equal(stripped.hadGreeting, true);
  assert.equal(stripped.cleanedText, 'IPL value $20.6B hai.');

  const hook = evaluate15SecondHookZone([
    { id: 's1', narration: 'Loss ke baad bhi valuation $20.6B kaise hai?', duration: 6 },
    { id: 's2', narration: 'Yahi sabse bada paradox hai.', duration: 5 },
  ]);
  assert.equal(hook.status, 'strong');
  assert.equal(hook.hasBigNumber, true);

  const paradox = scoreParadoxAndStakes('Ratings gir rahi hain, lekin loss ke baad bhi valuation record par hai.');
  assert.equal(paradox.passed, true);

  const pace = measureVisualChangeFrequency([
    { id: 's1', duration: 5 },
    { id: 's2', duration: 12 },
  ]);
  assert.equal(pace.staticWarnings.length, 1);
});
