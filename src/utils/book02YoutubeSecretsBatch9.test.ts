import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTopFiveVideoPatterns,
  planCreatorReinvestment,
  evaluatePeerAccountabilityCohort,
  filterToxicSpamComments,
  evaluateEarlyAdopterFeatures,
} from './book02YoutubeSecretsBatch9.ts';

test('Book 2 Batch 9 (Learnings 41-45): top-5 patterns, reinvestment, peer cohort, spam filter, and feature radar work', () => {
  const patterns = extractTopFiveVideoPatterns([
    { id: '1', title: 'IPL Paradox: $20.6B Valuation?', views: 5000, ctrPct: 5.2, topicTag: 'finance' },
    { id: '2', title: 'Buffett Cash: $377B Mystery?', views: 8000, ctrPct: 6.1, topicTag: 'finance' },
    { id: '3', title: 'Ambani Move: 13F Breakdown', views: 3000, ctrPct: 4.4, topicTag: 'finance' },
  ]);
  assert.equal(patterns.dominantTopic, 'finance');
  assert.ok(patterns.sharedTitlePatterns.includes('specific-number-hook'));

  const invest = planCreatorReinvestment({ audioScore: 4, lightingScore: 7, editingToolsScore: 8 });
  assert.equal(invest.topRecommendation, 'audio');

  const cohort = evaluatePeerAccountabilityCohort({ memberCount: 4, weeklyCheckIns: true, sharesHonestCritique: true });
  assert.equal(cohort.health, 'strong-cohort');

  const spam = filterToxicSpamComments([
    'Great breakdown on the 2028 rights.',
    'DM me for Telegram VIP guaranteed returns!',
  ]);
  assert.equal(spam.removedCount, 1);
  assert.equal(spam.keptComments.length, 1);

  const radar = evaluateEarlyAdopterFeatures([
    { feature: 'Chapters', adopted: true, expectedLift: 'medium' },
    { feature: 'A/B Thumbnails', adopted: false, expectedLift: 'high' },
  ]);
  assert.deepEqual(radar.unadoptedHighLift, ['A/B Thumbnails']);
  assert.equal(radar.adoptionRatePct, 50);
});
