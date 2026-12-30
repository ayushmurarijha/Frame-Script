import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareApvByVideoLength,
  computeViewsPerUniqueViewer,
  buildPlaylistBingeSession,
  evaluateRashDeletionGuard,
  scoreViewerSatisfactionSignals,
} from './book01YoutubeFormulaBatch8.ts';

test('Book 1 Batch 8 (Learnings 36-40): APV length benchmark, views/unique, playlist binge, deletion guard, and satisfaction work', () => {
  const apv = compareApvByVideoLength(720, 46);
  assert.equal(apv.status, 'above-benchmark');

  const binge = computeViewsPerUniqueViewer(2100, 1000);
  assert.equal(binge.tier, 'high-binge');

  const playlist = buildPlaylistBingeSession([
    { id: 'v1', title: 'Episode 1' },
    { id: 'v2', title: 'Episode 2' },
  ]);
  assert.equal(playlist[0].bridgeToNext, 'Next up: "Episode 2"');

  const guard = evaluateRashDeletionGuard({ ageDays: 180, hasSearchOrEvergreenTopic: true, recent30dViews: 120 });
  assert.equal(guard.allowDelete, false);
  assert.equal(guard.resurfacingCandidate, true);

  const sat = scoreViewerSatisfactionSignals({ likeRatePct: 6, commentRatePct: 0.9, shareRatePct: 0.7, surveyPositivePct: 90 });
  assert.equal(sat.tier, 'high-satisfaction');
});
