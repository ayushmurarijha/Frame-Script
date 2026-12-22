import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUniversalScript, estimateScriptMetrics } from './scriptParser.ts';

const marked = `'Mars is cold and far away.'
"red dusty planet from orbit"
'''whoosh'''
'Yet we reached it for less than a movie cost.'
'''applause'''`;

test('quote markup is used by default', () => {
  const r = parseUniversalScript(marked);
  assert.equal(r.isQuoteMarkup, true);
  assert.equal(r.narrationLineCount, 2);
  assert.deepEqual(r.visualCues, ['red dusty planet from orbit']);
  assert.equal(r.sfxCues?.length, 2);
  assert.ok(!r.spokenScript.includes('whoosh'));
});

test('server can opt out of quote markup', () => {
  assert.notEqual(parseUniversalScript(marked, { quoteMarkup: false }).isQuoteMarkup, true);
});

test('plain scripts still use the old parser', () => {
  const r = parseUniversalScript("It's a plain paragraph about space travel.");
  assert.equal(r.isQuoteMarkup, undefined);
  assert.match(r.spokenScript, /plain paragraph/);
});

test('metrics report markup counts', () => {
  const m = estimateScriptMetrics(marked, '16:9');
  assert.equal(m.isQuoteMarkup, true);
  assert.equal(m.sfxCount, 2);
});
