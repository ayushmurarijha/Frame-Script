import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignClaimStatusTags,
  scoreHinglishSentenceLengths,
  buildThreeActDocumentaryStructure,
  generateDebatePinnedComments,
  buildFormattedYouTubeDescription,
} from './scriptClarityBatch8.ts';

test('Batch 8 (36-40): claim tags, sentence-length scorer, 3-act structure, debate comments, and description builder work', () => {
  const tagged = assignClaimStatusTags([
    { id: 's1', sourceUrl: 'https://reuters.com/a' },
    { id: 's2', narration: 'Lagbhag 20% growth estimate hai.' },
    { id: 's3', claimType: 'opinion', narration: 'Meri raay mein ye risky hai.' },
  ]);
  assert.deepEqual(tagged.counts, { verified: 1, estimate: 1, opinion: 1 });

  const heavy = scoreHinglishSentenceLengths([
    { id: 's1', narration: 'word '.repeat(24).trim() + '.' },
    { id: 's2', narration: 'Short crisp line.' },
  ]);
  assert.equal(heavy.length, 1);
  assert.equal(heavy[0].wordCount, 24);

  const scenes8 = Array.from({ length: 8 }, (_, i) => ({ id: `s${i + 1}`, duration: 5 }));
  const acts = buildThreeActDocumentaryStructure(scenes8);
  assert.equal(acts.length, 5);
  assert.equal(acts[0].key, 'hook');
  assert.equal(acts[acts.length - 1].key, 'closing');

  const comments = generateDebatePinnedComments('IPL', 'falling TV ratings vs $20.6B value');
  assert.equal(comments.length, 3);
  assert.ok(comments[0].includes('IPL'));

  const desc = buildFormattedYouTubeDescription({
    summary: 'Deep dive into IPL economics.',
    chapters: [{ timeSec: 0, title: 'The $20.6B Paradox' }, { timeSec: 95, title: 'Media Rights' }],
    sources: [{ label: 'Reuters', url: 'https://reuters.com/ipl' }],
  });
  assert.ok(desc.includes('00:00 The $20.6B Paradox'));
  assert.ok(desc.includes('01:35 Media Rights'));
  assert.ok(desc.includes('Sources:\n- Reuters: https://reuters.com/ipl'));
  assert.ok(desc.includes('Disclaimer:'));
});
