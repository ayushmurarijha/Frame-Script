import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPackaging, extractBigNumbers, runPreExportQa } from './preExportQa.ts';

const scene = (over: Record<string, unknown> = {}) => ({
  id: 's' + Math.random().toString(36).slice(2, 6),
  narration: 'Reliance ne 2023 mein 48,390 Cr ka profit kamaya.',
  subtitleText: '',
  visualType: 'cinematic' as const,
  selectedPhotoUrl: 'https://upload.wikimedia.org/a.jpg',
  ...over,
});

test('extracts money and percent numbers', () => {
  const found = extractBigNumbers('Profit was $377B, up 18.8% to ₹48,390 Cr and 20.6 billion units.');
  assert.ok(found.some((n) => /377B/i.test(n)));
  assert.ok(found.some((n) => /18\.8%/.test(n)));
  assert.ok(found.some((n) => /48,390/.test(n)));
  assert.ok(found.some((n) => /20\.6 billion/i.test(n)));
});

test('a clean script has no issues', () => {
  const r = runPreExportQa({
    scenes: [scene({ narration: 'Ek company ne 13 billion dollar gawa diye. Lekin kyun?' }), scene({ narration: 'Chaliye samajhte hain.', selectedPhotoUrl: 'https://upload.wikimedia.org/b.jpg' })],
    title: 'Ambani ka 13 billion ka sach',
    thumbnailText: 'BIG LOSS',
    hasVoice: () => true,
  });
  assert.equal(r.blockers, 0);
  assert.equal(r.warnings, 0);
});

test('leaked tags, missing voice and missing photo block export', () => {
  const r = runPreExportQa({
    scenes: [scene({ narration: 'Yeh hai [SFX: boom] kahani.' }), scene({ selectedPhotoUrl: '' })],
    title: 't',
    hasVoice: (id) => id !== 'none',
  });
  const ids = r.issues.filter((i) => i.severity === 'block').map((i) => i.id);
  assert.ok(ids.includes('leak-0'));
  assert.ok(ids.includes('no-photo-1'));
  const noVoice = runPreExportQa({ scenes: [scene()], title: 't', hasVoice: () => false });
  assert.equal(noVoice.issues.filter((i) => i.id.startsWith('no-voice')).length, 1);
});

test('doubled number and repeated phrase are flagged', () => {
  const r = runPreExportQa({
    scenes: [scene({ narration: 'Unhone 13 billion dollar liye, yaani 13 billion dollar ka loan.' }), scene({ narration: 'Yeh bahut bahut zyada hai.' })],
    title: 't',
  });
  assert.ok(r.issues.some((i) => i.id === 'dup-number-0'));
  assert.ok(r.issues.some((i) => i.id === 'repeat-1'));
});

test('number repeated across a scene boundary is flagged', () => {
  const r = runPreExportQa({
    scenes: [scene({ narration: 'Total nuksan hua 20.6B' }), scene({ narration: '20.6B dollar kahan gaye?' })],
    title: 't',
  });
  assert.ok(r.issues.some((i) => i.id === 'boundary-1'));
});

test('intro: greeting and stickman opening are warned', () => {
  const r = runPreExportQa({
    scenes: [scene({ narration: 'Namaskar dosto, aaj ke video mein baat karenge', visualType: 'stickman' })],
    title: 't',
  });
  assert.ok(r.issues.some((i) => i.id === 'intro-visual'));
  assert.ok(r.issues.some((i) => i.id === 'intro-greeting'));
});

test('packaging: long title, repeated number and wordy thumbnail', () => {
  const issues = checkPackaging('Reliance Jio ka asli sach jo koi nahi batata aapko $20.6B ke baare mein', 'JIO LOSS $20B EXPOSED TODAY');
  const ids = issues.map((i) => i.id);
  assert.ok(ids.includes('title-length'));
  assert.ok(ids.includes('thumbnail-words'));
  const same = checkPackaging('Short title $20.6B', 'Crash $20.6B').map((i) => i.id);
  assert.ok(same.includes('packaging-number-repeat'));
});

test('same photo in two scenes is reported as info', () => {
  const r = runPreExportQa({ scenes: [scene(), scene()], title: 't' });
  assert.ok(r.issues.some((i) => i.id.startsWith('dup-photo') && i.severity === 'info'));
  assert.equal(r.blockers, 0);
});
