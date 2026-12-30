import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisualContactSheet,
  scanVisualSafetyRisks,
  extractTtsNumbersForGuard,
  detectRepeatedPhrases,
  scanLeakedScriptTags,
} from './qaSafetyBatch1.ts';

test('Batch 1 (1-2): contact sheet & visual safety risk filter flag watermark/NSFW and missing images', () => {
  const scenes = [
    { id: 's1', selectedPhotoUrl: 'https://upload.wikimedia.org/a.jpg', photoCaption: 'Clean stadium' },
    { id: 's2', selectedPhotoUrl: 'https://media.gettyimages.com/photo.jpg', photoCaption: 'Getty shot' },
    { id: 's3', selectedPhotoUrl: '', photoCaption: 'Missing frame' },
  ];
  const risks = scanVisualSafetyRisks(scenes);
  assert.equal(risks.length, 1);
  assert.equal(risks[0].severity, 'high');

  const sheet = buildVisualContactSheet(scenes);
  assert.equal(sheet[0].riskLevel, 'safe');
  assert.equal(sheet[1].riskLevel, 'high');
  assert.equal(sheet[2].missingImage, true);
});

test('Batch 1 (3-5): TTS number guard, repeated phrase detector, and leaked tag scanner work', () => {
  const scenes = [
    { id: 's1', narration: 'Berkshire holds $377B in cash and grew 18.8%.', subtitleText: '[CHAPTER: Intro] Cash pile' },
    { id: 's2', narration: 'They still hold $377B and 13 billion 13 billion more. Source: Reuters' },
  ];

  const nums = extractTtsNumbersForGuard(scenes);
  assert.ok(nums.some((n) => n.rawFigure === '$377B' && n.spokenHint.includes('377 billion')));

  const reps = detectRepeatedPhrases(scenes);
  assert.ok(reps.some((r) => r.kind === 'repeated-phrase' && r.matched.toLowerCase() === '13 billion'));
  assert.ok(reps.some((r) => r.kind === 'repeated-number' && r.matched === '$377b'));

  const leaks = scanLeakedScriptTags(scenes);
  assert.ok(leaks.some((l) => l.field === 'subtitleText' && l.leakedTag.includes('[CHAPTER')));
  assert.ok(leaks.some((l) => l.field === 'narration' && l.leakedTag.includes('Source:')));
});
