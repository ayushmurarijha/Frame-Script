import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseInlineVoiceTags,
  suggestPhoneticHints,
} from './voiceIntelligence.ts';

test('parseInlineVoiceTags extracts pauses and emphasis cleanly', () => {
  const r = parseInlineVoiceTags('This was a *massive* bet [pause 0.5s] that changed *everything*.');
  assert.equal(r.subtitleText, 'This was a massive bet that changed everything.');
  assert.equal(r.extraPauseSec, 0.5);
  assert.deepEqual(r.emphasisWords, ['massive', 'everything']);
  assert.ok(r.ttsText.includes('...'));
});

test('suggestPhoneticHints detects acronyms and CamelCase brands not in dict', () => {
  const hints = suggestPhoneticHints('FSSAI and TRAI reviewed JioStar and PhonePe filings.', {
    TRAI: 'T R A I',
  });
  assert.ok(hints.some((h) => h.term === 'FSSAI' && h.suggestedSpoken === 'F S S A I'));
  assert.ok(hints.some((h) => h.term === 'JioStar' && h.suggestedSpoken === 'Jio Star'));
  assert.ok(!hints.some((h) => h.term === 'TRAI'));
});
