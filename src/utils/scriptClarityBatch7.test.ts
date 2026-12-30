import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMultiNumberScenes,
  detectAndTrimRedundantVerbalSources,
  buildOpinionVisualBadge,
  normalizeCurrencyAndUnits,
  compileSceneSourceUrlVault,
} from './scriptClarityBatch7.ts';

test('Batch 7 (31-35): multi-number alert, verbal source trimmer, opinion badge, currency normalizer, and source vault work', () => {
  const alerts = detectMultiNumberScenes([
    { id: 's1', narration: 'Revenue $20.6B aur margin 18.8% rahi.' },
    { id: 's2', narration: 'Cash pile ₹48,390 Cr hai.' },
  ]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].sceneId, 's1');

  const trimmed = detectAndTrimRedundantVerbalSources({
    id: 's1',
    hasOnScreenSourceChip: true,
    narration: 'Reuters ke mutabik, valuation double ho gayi.',
  });
  assert.equal(trimmed.hasRedundantVerbalSource, true);
  assert.equal(trimmed.trimmedNarration, 'Valuation double ho gayi.');

  assert.equal(buildOpinionVisualBadge('opinion').visible, true);
  assert.equal(buildOpinionVisualBadge('fact').visible, false);

  const norm = normalizeCurrencyAndUnits('Deal Rs. 48,390 crores ya USD 20.6 billion par 18.8 percent upar hai.');
  assert.equal(norm.replacementsCount, 3);
  assert.ok(norm.normalizedScript.includes('₹48,390 Cr'));
  assert.ok(norm.normalizedScript.includes('$20.6B'));
  assert.ok(norm.normalizedScript.includes('18.8%'));

  const vault = compileSceneSourceUrlVault([
    { id: 's1', sourceLabel: 'Reuters', sourceUrl: 'https://reuters.com/ipl' },
    { id: 's2', sourceLabel: 'Duplicate', sourceUrl: 'https://reuters.com/ipl' },
    { id: 's3', sourceLabel: 'Brand Finance', sourceUrl: 'https://brandfinance.com/ipl' },
  ]);
  assert.equal(vault.entries.length, 2);
  assert.ok(vault.youtubeDescriptionBlock.includes('Sources:\n- Reuters: https://reuters.com/ipl'));
});
