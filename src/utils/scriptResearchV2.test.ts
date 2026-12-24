import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findUncitedFactClaims,
  computeSpokenClarityScore,
  generateHookAbVariants,
  createSponsorSlotScene,
  importMarkdownScript,
  detectBusinessJargon,
  computeTargetRuntimePacing,
  applySeriesFraming,
  DEFAULT_SERIES_TEMPLATES,
  extractStressMarkers,
  computeScriptDiffAgainstScenes,
} from './scriptResearchV2.ts';
import type { SceneItem } from '../types/video';

test('findUncitedFactClaims flags unsourced stats and skips cited ones', () => {
  const script = 'Revenue jumped 45% in 2024. According to Reuters, profit reached $2 billion.';
  const uncited = findUncitedFactClaims(script);
  assert.equal(uncited.length, 1);
  assert.ok(uncited[0].matchedFigures.includes('45%'));
});

test('computeSpokenClarityScore scores short sentences higher than dense prose', () => {
  const shortRes = computeSpokenClarityScore('Jio changed everything. Data became cheap. Millions came online.');
  const denseRes = computeSpokenClarityScore(
    'Consequently, the unprecedented telecommunications infrastructure consolidation fundamentally restructured macroeconomic profitability metrics across metropolitan conglomerates instantaneously.',
  );
  assert.ok(shortRes.score > denseRes.score);
});

test('generateHookAbVariants returns 3 distinct hook styles', () => {
  const hooks = generateHookAbVariants('IPL Valuation', 'The league is worth $18 billion.');
  assert.equal(hooks.length, 3);
  assert.deepEqual(hooks.map((h) => h.id), ['question', 'stat', 'cold-open']);
});

test('createSponsorSlotScene marks sponsor flags and duration', () => {
  const sc = createSponsorSlotScene('Notion', 30, () => 'sp-1');
  assert.equal(sc.duration, 30);
  assert.equal(sc.isSponsorSlot, true);
  assert.equal(sc.excludeFromChapters, true);
});

test('importMarkdownScript maps headers, quotes, and bullets', () => {
  const md = '# My Title\n## Act 1\n> Big quote\n- Bullet one';
  const res = importMarkdownScript(md);
  assert.equal(res.title, 'My Title');
  assert.equal(res.chapterCount, 1);
  assert.equal(res.quoteCount, 1);
  assert.equal(res.bulletCount, 1);
  assert.ok(res.normalizedScript.includes('[CHAPTER: Act 1]'));
});

test('detectBusinessJargon, pacing, series framing, stress markers, and diff work', () => {
  const jargon = detectBusinessJargon('Their EBITDA and CAC improved YoY.');
  assert.equal(jargon.length, 3);

  const pacing = computeTargetRuntimePacing('word '.repeat(725), 5, 145);
  assert.equal(pacing.status, 'On Target');

  const framed = applySeriesFraming('Core story here.', DEFAULT_SERIES_TEMPLATES[0]);
  assert.ok(framed.includes(DEFAULT_SERIES_TEMPLATES[0].intro));

  const stress = extractStressMarkers('[[RE-liance]] launched [[Jee-oh]].');
  assert.equal(stress.cleanedScript, 'REliance launched Jeeoh.');
  assert.equal(stress.pronunciationPatch['REliance'], 'RE-liance');

  const diff = computeScriptDiffAgainstScenes('New line one. Same line two.', [
    { id: '1', narration: 'Old line one.' },
    { id: '2', narration: 'Same line two.' },
  ] as unknown as SceneItem[]);
  assert.equal(diff[0].needsRevoice, true);
  assert.equal(diff[1].needsRevoice, false);
});
