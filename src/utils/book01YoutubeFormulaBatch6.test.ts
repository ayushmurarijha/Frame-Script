import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectChannelOutliers,
  rankTopicsByWhoBeforeWhat,
  compareAdjacentChannelPackaging,
  evaluateSideBySideThumbnailContrast,
  diagnoseImpressionFunnel,
} from './book01YoutubeFormulaBatch6.ts';

test('Book 1 Batch 6 (Learnings 26-30): outliers, Who-before-What, adjacent packaging, side-by-side thumb, and funnel work', () => {
  const outliers = detectChannelOutliers([
    { id: '1', title: 'Base A', views: 10_000 },
    { id: '2', title: 'Base B', views: 12_000 },
    { id: '3', title: 'Outlier', views: 96_000 },
  ]);
  assert.equal(outliers[2].tier, 'breakout-10x');

  const ranked = rankTopicsByWhoBeforeWhat([
    { topic: 'Novel Niche', viewerMatchPct: 25, noveltyPct: 95 },
    { topic: 'Core Avatar', viewerMatchPct: 90, noveltyPct: 60 },
  ]);
  assert.equal(ranked[0].topic, 'Core Avatar');

  const adj = compareAdjacentChannelPackaging('Why IPL Valuation Hit $20B', ['ipl', 'valuation']);
  assert.equal(adj.alignmentScore, 100);

  const bench = evaluateSideBySideThumbnailContrast(
    { contrastRatio: 9, focalClarityPct: 90, wordCount: 2 },
    [{ contrastRatio: 4, focalClarityPct: 65, wordCount: 5 }],
  );
  assert.equal(bench.leadsCompetitors, true);

  const funnel = diagnoseImpressionFunnel(60_000, 1_200);
  assert.equal(funnel.stage, 'low-ctr-stall');
});
