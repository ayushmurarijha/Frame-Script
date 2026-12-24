import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeOfflineTtsText,
  detectOfflineTtsEngines,
  buildOfflineTtsCommand,
} from './localOfflineTts.ts';

test('sanitizeOfflineTtsText strips inline studio tags and normalizes whitespace', () => {
  const cleaned = sanitizeOfflineTtsText('[CHAPTER: Intro] Hello   [sfx:boom] world! [pause:0.5s]');
  assert.equal(cleaned, 'Hello world!');
});

test('detectOfflineTtsEngines prioritizes kokoro -> piper -> macos-say', () => {
  const found = detectOfflineTtsEngines(
    (p) => p === '/opt/homebrew/bin/piper' || p === '/usr/bin/say',
    'darwin',
  );
  assert.equal(found[0].id, 'kokoro');
  assert.equal(found[0].available, false);
  assert.equal(found[1].id, 'piper');
  assert.equal(found[1].available, true);
  assert.equal(found[2].id, 'macos-say');
  assert.equal(found[2].available, true);
});

test('buildOfflineTtsCommand constructs valid args for macOS say and Piper', () => {
  const engines = detectOfflineTtsEngines(
    (p) => p === '/opt/homebrew/bin/piper' || p === '/usr/bin/say',
    'darwin',
  );

  const piperPlan = buildOfflineTtsCommand(
    { text: 'Jio changed telecom.', rateWpm: 165, piperModelPath: '/models/en.onnx' },
    '/tmp/out.wav',
    engines,
  );
  assert.ok(piperPlan);
  assert.equal(piperPlan.engine, 'piper');
  assert.ok(piperPlan.args.includes('/models/en.onnx'));
  assert.equal(piperPlan.stdinText, 'Jio changed telecom.');

  const macPlan = buildOfflineTtsCommand(
    { text: 'Hello Mumbai.', preferredEngine: 'macos-say', voice: 'Rishi', rateWpm: 180 },
    '/tmp/mac.wav',
    engines,
  );
  assert.ok(macPlan);
  assert.equal(macPlan.engine, 'macos-say');
  assert.ok(macPlan.args.includes('Rishi'));
  assert.ok(macPlan.args.includes('--data-format=LEI16@24000'));
});
