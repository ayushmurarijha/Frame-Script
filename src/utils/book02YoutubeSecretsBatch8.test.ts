import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planFillerAndPauseTrims,
  scoreActiveViewTrust,
  buildLeadMagnetOffer,
  buildNativeCrossPostTeasers,
  formatYouTubeChapters,
} from './book02YoutubeSecretsBatch8.ts';

test('Book 2 Batch 8 (Learnings 36-40): filler trim, active trust, lead magnet, teasers, and chapters work', () => {
  const trim = planFillerAndPauseTrims('Basically, uh, the valuation is actually rising.', 3, 0.5);
  assert.ok(trim.fillerMatches.length >= 2);
  assert.ok(trim.estimatedSavedSec >= 2);

  const trust = scoreActiveViewTrust({ avgPctViewed: 72, engagedCommentRatePct: 1.8, returningSharePct: 65 });
  assert.equal(trust.tier, 'high-trust');

  const magnet = buildLeadMagnetOffer('IPL Media Rights', 'checklist');
  assert.ok(magnet.magnetTitle.includes('checklist'));

  const teasers = buildNativeCrossPostTeasers({ title: 'IPL Paradox', keyStat: '$20.6B', url: 'https://youtu.be/x' });
  assert.ok(teasers.xPost.includes('$20.6B'));

  const chapters = formatYouTubeChapters([
    { startSec: 45, title: 'Broadcast Economics' },
    { startSec: 180, title: '2028 Auction Risk' },
  ]);
  assert.ok(chapters.startsWith('00:00 Hook & Overview'));
});
