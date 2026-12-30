import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateLightingAndFramingCues,
  auditNicheBackgroundCues,
  buildShortsToLongFormFunnel,
  evaluateLowViewResilience,
  buildCommunityValidationPoll,
} from './book02YoutubeSecretsBatch7.ts';

test('Book 2 Batch 7 (Learnings 31-35): lighting, background cues, Shorts funnel, resilience, and polls work', () => {
  const light = evaluateLightingAndFramingCues({ usesSoftFrontLight: true, harshBacklight: false, eyeLevelCamera: true });
  assert.equal(light.ready, true);

  const bg = auditNicheBackgroundCues({ clutterLevel: 'low', nicheCues: ['market ledger'] });
  assert.equal(bg.clean, true);
  assert.equal(bg.hasNicheCue, true);

  const funnel = buildShortsToLongFormFunnel({ shortHook: 'Why banks hate this', longFormTitle: 'RBI Rate Cycle' });
  assert.equal(funnel.hookSec, 3);
  assert.ok(funnel.bridgeLine.includes('RBI Rate Cycle'));

  const res = evaluateLowViewResilience({ viewsLast30d: 4000, baseline30dViews: 10000, channelWhy: 'Clarity first' });
  assert.equal(res.inSlowStretch, true);

  const poll = buildCommunityValidationPoll('Which case study next?', ['JioStar', 'Zomato', 'SEBI']);
  assert.equal(poll.valid, true);
});
