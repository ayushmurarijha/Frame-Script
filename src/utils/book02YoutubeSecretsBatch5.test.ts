import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTeachingFirstRatio,
  buildTargetedCommentCta,
  auditSponsorBrandFit,
  extractAutocompleteQueries,
  planTentpoleCoverage,
} from './book02YoutubeSecretsBatch5.ts';

test('Book 2 Batch 5 (Learnings 21-25): teaching-first, targeted CTA, sponsor guard, autocomplete, and tentpole plan work', () => {
  const teach = evaluateTeachingFirstRatio(540, 45, 520, 600);
  assert.equal(teach.leadsWithTeaching, true);

  const cta = buildTargetedCommentCta('IPL rights', 'TV reach', 'Digital scale');
  assert.equal(cta.hasSingleQuestion, true);

  const badSponsor = auditSponsorBrandFit({
    brandName: 'Sketchy Tip App',
    alignsWithNiche: false,
    hasRegulatoryOrScamRisk: true,
    disclosesClearly: false,
  });
  assert.equal(badSponsor.approved, false);
  assert.equal(badSponsor.riskLevel, 'high');

  const queries = extractAutocompleteQueries(['how to value ipl team', 'How To Value IPL Team', 'ipl vs epl valuation']);
  assert.equal(queries.length, 2);
  assert.equal(queries[0].intent, 'how-to');
  assert.equal(queries[1].intent, 'comparison');

  const tentpole = planTentpoleCoverage('IPL Media Rights Auction', '2027-06-01');
  assert.equal(tentpole.windows.length, 3);
});
