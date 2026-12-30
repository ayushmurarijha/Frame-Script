import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditThreeElementThumbnailLimit,
  checkTitleThumbnailComplementarity,
  auditCuriosityGapVsClickbait,
  buildViewerAvatarProfile,
  evaluateBrowseSuggestedTrafficMix,
} from './book01YoutubeFormulaBatch3.ts';

test('Book 1 Batch 3 (Learnings 11-15): 3-element thumb, title/thumb complement, payoff audit, avatar, and traffic mix work', () => {
  assert.equal(
    auditThreeElementThumbnailLimit({ focalSubjectCount: 1, contrastRatio: 7.2, textWordCount: 2, extraOverlayCount: 1 }).passed,
    true,
  );
  assert.equal(
    auditThreeElementThumbnailLimit({ focalSubjectCount: 2, contrastRatio: 3.1, textWordCount: 5, extraOverlayCount: 2 }).passed,
    false,
  );

  const compOk = checkTitleThumbnailComplementarity('IPL Dekhne Wale Kam, Par Paisa Zyada Kyun?', '$20.6B');
  assert.equal(compOk.complementary, true);
  const compBad = checkTitleThumbnailComplementarity('IPL $20.6B Valuation Secret', 'IPL $20.6B');
  assert.equal(compBad.complementary, false);
  assert.ok(compBad.repeatedTokens.includes('$20.6b'));

  const payoff = auditCuriosityGapVsClickbait({
    title: 'Kam Viewers, Phir Bhi IPL Itna Mehenga Kyun?',
    promiseKeywords: ['broadcast', 'media rights', 'valuation'],
    scriptBodyAndEnding: 'Asli wajah hai media rights auction aur franchise valuation ka compounding model.',
  });
  assert.equal(payoff.verdict, 'curiosity-gap-delivered');

  const avatar = buildViewerAvatarProfile({
    name: 'Indian Investor',
    ageRange: '35-44',
    fears: ['losing savings', 'bad stock tips'],
    ambitions: ['financial freedom'],
    vocabulary: ['Hinglish', 'crore', 'valuation'],
    favoriteChannels: ['Think School', 'Soch by Mohak'],
  });
  assert.equal(avatar.isComplete, true);
  assert.equal(avatar.completenessPct, 100);

  const mix = evaluateBrowseSuggestedTrafficMix({ browsePct: 55, suggestedPct: 35, searchPct: 5 });
  assert.equal(mix.scaleTier, 'high-scale');
  assert.equal(mix.browseSuggestedPct, 90);
});
