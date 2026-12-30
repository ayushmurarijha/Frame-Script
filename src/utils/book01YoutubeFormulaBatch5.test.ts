import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recommendPackagingSwap,
  generateTitleDrafts,
  auditFrontLoadedKeywords,
  scoreTitleEmotionalTriggers,
  detectRepeatableFormats,
} from './book01YoutubeFormulaBatch5.ts';

test('Book 1 Batch 5 (Learnings 21-25): swap advisor, 15 title drafts, front-load audit, triggers, and repeatable formats work', () => {
  const swap = recommendPackagingSwap({ ctrPct: 2.1, avgPctViewed: 48, hoursSincePublish: 36 });
  assert.equal(swap.shouldSwap, true);
  assert.equal(swap.priority, 'high');

  const drafts = generateTitleDrafts({ topic: 'IPL Valuation', metric: '$20.6B', targetCount: 15 });
  assert.equal(drafts.length, 15);
  assert.ok(drafts.every((d) => d.title.length > 0));

  const front = auditFrontLoadedKeywords('IPL Valuation: Why Loss Makers Win', ['ipl', 'valuation']);
  assert.equal(front.passed, true);
  assert.ok(front.matchedKeywords.includes('ipl'));

  const emo = scoreTitleEmotionalTriggers('Secret $20.6B Paradox Before 2028!');
  assert.equal(emo.isDry, false);
  assert.ok(emo.detectedTriggers.includes('curiosity'));

  const formats = detectRepeatableFormats([
    { formatKey: 'paradox-breakdown', ctrPct: 6.2 },
    { formatKey: 'paradox-breakdown', ctrPct: 5.8 },
    { formatKey: 'paradox-breakdown', ctrPct: 6.5 },
    { formatKey: 'news-recap', ctrPct: 2.9 },
  ]);
  assert.equal(formats[0].formatKey, 'paradox-breakdown');
  assert.equal(formats[0].isRepeatable, true);
});
