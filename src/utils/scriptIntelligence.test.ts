import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateBeatSheet,
  extractUnverifiedClaims,
  computeScriptSceneDiff,
  predictRetentionDropOffs,
  normalizeHinglish,
  expandBrollQueries,
  resolveEntityCoreferenceInQuery,
  analyzeCallbacks,
  analyzeReadingLevelAndJargon,
} from './scriptIntelligence.ts';
import type { SceneItem } from '../types/video';

test('generateBeatSheet produces 5-7 acts for a multi-paragraph script', () => {
  const sample = Array.from({ length: 12 }, (_, i) => `Sentence ${i + 1} explains how the business scaled rapidly across India.`).join(' ');
  const beats = generateBeatSheet(sample, 'Empire Story');
  assert.ok(beats.length >= 5 && beats.length <= 7);
  assert.equal(beats[0].act, 1);
  assert.equal(beats[0].title, 'Empire Story');
});

test('extractUnverifiedClaims flags unsourced numbers and ignores sourced lines', () => {
  const script = `Reliance invested $30 billion in telecom.\nJio reached 400 million users.\n"Source: TRAI Annual Report"\nIn 2026 revenue grew 24% fast.`;
  const claims = extractUnverifiedClaims(script);
  assert.ok(claims.some((c) => c.claim.includes('$30 billion')));
  assert.ok(!claims.some((c) => c.claim.includes('400 million')));
});

test('computeScriptSceneDiff detects only edited scene lines', () => {
  const scenes = [
    { id: 's1', narration: 'IPL became a global sports giant in 2008.' },
    { id: 's2', narration: 'BCCI sold media rights for billions of dollars.' },
  ] as unknown as SceneItem[];
  const editedScript = `IPL became a global sports giant in 2008.\nBCCI sold media rights for 48390 crore rupees.`;
  const diffs = computeScriptSceneDiff(editedScript, scenes);
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].sceneId, 's2');
});

test('normalizeHinglish standardizes common Romanized Hindi variants', () => {
  const res = normalizeHinglish('Kyuki ye bohot zyada nhi hai, lekn fir bhi mtlb samjh aaya.');
  assert.equal(res.text, 'Kyunki ye bahut zyada nahi hai, lekin phir bhi matlab samajh aaya.');
  assert.ok(res.replacements.length >= 5);
});

test('expandBrollQueries returns specific, broad, and metaphorical fallbacks', () => {
  const q = expandBrollQueries('Mumbai cricket stadium night crowd', 'IPL match', 'BCCI valuation hit billions');
  assert.ok(q.length >= 2 && q.length <= 3);
  assert.equal(q[0], 'Mumbai cricket stadium night crowd');
});

test('resolveEntityCoreferenceInQuery replaces pronouns with last named entity', () => {
  const r1 = resolveEntityCoreferenceInQuery('Mukesh Ambani speech', 'Mukesh Ambani launched Jio in 2016.', '');
  assert.equal(r1.nextEntity, 'Mukesh Ambani');
  const r2 = resolveEntityCoreferenceInQuery('his office building', 'He built the largest network.', r1.nextEntity);
  assert.ok(r2.resolvedQuery.includes('Mukesh Ambani'));
});

test('analyzeCallbacks checks hook open loops against outro payoff', () => {
  const script = [
    'Why did Maggi survive the 2015 ban?',
    'Here is how Nestle built supply chains across India.',
    'Small shops stocked packets everywhere.',
    'Competitors tried to take shelf space.',
    'In the end, Maggi won back trust after the 2015 ban through nostalgia.',
  ].join('\n');
  const loops = analyzeCallbacks(script);
  assert.ok(loops.length >= 1);
  assert.equal(loops[0].paidOff, true);
});

test('analyzeReadingLevelAndJargon flags academic words and simplifies them', () => {
  const rep = analyzeReadingLevelAndJargon('Companies utilize unprecedented methodology to facilitate synergy.');
  assert.ok(rep.jargonHits.length >= 3);
  assert.ok(rep.simplifiedScript.includes('use'));
  assert.ok(rep.simplifiedScript.includes('help'));
});

test('predictRetentionDropOffs scores 30-second blocks', () => {
  const longText = Array.from({ length: 85 }, () => 'corporate strategy').join(' ') + '.';
  const blocks = predictRetentionDropOffs(longText);
  assert.ok(blocks.length >= 1);
  assert.ok(blocks[0].riskScore >= 40);
});
