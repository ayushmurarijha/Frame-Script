import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreProgressiveComplications,
  auditInvisibleExposition,
  detectPressureChoiceBeats,
  validateEarnedClimax,
  auditAudienceIntelligenceRespect,
} from './book03StoryBatch2.ts';

test('Book 3 Batch 2 (Learnings 6-10): complications, exposition, choices, earned climax, and audience respect work', () => {
  const comp = scoreProgressiveComplications([
    'TV ratings dip',
    'Auction pressure rises',
    'Regulatory risk hits',
  ]);
  assert.ok(comp.escalationScore >= 65);

  const expo = auditInvisibleExposition([
    { text: 'History founded in 1990.' },
    { text: 'Back in the origin era.' },
    { text: 'Live auction.' },
    { text: 'Final payoff.' },
  ]);
  assert.equal(expo.heavyFrontLoad, true);

  const choice = detectPressureChoiceBeats(['Board was forced to choose between cash and control.']);
  assert.equal(choice.hasHardChoiceUnderPressure, true);

  const climax = validateEarnedClimax(
    'Broadcasters paid billions for exclusivity.',
    'Yet exclusivity turned out to trap margins when viewers shifted.',
  );
  assert.equal(climax.earned, true);

  const respect = auditAudienceIntelligenceRespect('Compare the filing numbers directly.');
  assert.equal(respect.respectsIntelligence, true);
});
