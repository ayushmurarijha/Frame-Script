import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rewriteAlgorithmToAudienceMindset,
  scoreViewerPullFit,
  evaluatePackageBeforeProduceGate,
  diagnoseCtrAvdLevers,
  verifyFirst5SecondsClickConfirmation,
} from './book01YoutubeFormulaBatch1.ts';

test('Book 1 Batch 1 (Learnings 1-5): audience framing, pull fit, package gate, CTR/AVD levers, and 5s confirmation work', () => {
  const mindset = rewriteAlgorithmToAudienceMindset('The YouTube algorithm killed my impressions.');
  assert.equal(mindset.isAudienceFirst, false);
  assert.equal(mindset.replacementsCount, 1);
  assert.ok(mindset.rewrittenText.toLowerCase().includes('the audience'));

  const pull = scoreViewerPullFit(['ipl', 'valuation', 'business'], ['ipl', 'business', 'finance']);
  assert.equal(pull.verdict, 'strong-pull');
  assert.equal(pull.overlapScore, 67);

  const blocked = evaluatePackageBeforeProduceGate({ workingTitle: 'IPL Paradox' });
  assert.equal(blocked.unlockedForProduction, false);
  assert.deepEqual(blocked.missingFields, ['thumbnailConcept', 'corePromise']);
  const unlocked = evaluatePackageBeforeProduceGate({
    workingTitle: 'Loss Ke Baad Bhi IPL $20B Ka?',
    thumbnailConcept: 'Kohli face + $20.6B',
    corePromise: 'Explain how IPL valuation rises while TV ratings fall.',
  });
  assert.equal(unlocked.unlockedForProduction, true);

  const diag = diagnoseCtrAvdLevers({ ctrPct: 2.1, avdPct: 44 });
  assert.equal(diag.bottleneck, 'packaging-ctr');

  const confirm = verifyFirst5SecondsClickConfirmation({
    title: 'Loss Ke Baad Bhi IPL Teams $1.78B Ki?',
    thumbnailText: '$20.6B',
    openingNarration: 'Loss ke baad bhi IPL teams $1.78B mein kyun bik rahi hain?',
  });
  assert.equal(confirm.confirmed, true);
  assert.ok(confirm.matchedTerms.includes('ipl'));
});
