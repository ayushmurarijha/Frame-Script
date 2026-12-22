import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assignSfxToScenes,
  chapterForWordIndex,
  isQuoteMarkupScript,
  parseQuoteMarkup,
  parseQuoteMarkupIfPresent,
} from './quoteMarkup.ts';

const SAMPLE = `Opening notes (ignored)
"Dark city skyline at night"
'''distant thunder'''
'The city never sleeps, and tonight it's holding its breath.'
"Close-up of a ringing phone"
'''phone ringing'''
'She picked up the call.'
'Nobody spoke.'`;

describe('quote markup parsing', () => {
  it('separates narration, visual hints and sound effects', () => {
    const r = parseQuoteMarkup(SAMPLE)!;
    assert.deepEqual(r.narrationLines, [
      "The city never sleeps, and tonight it's holding its breath.",
      'She picked up the call.',
      'Nobody spoke.',
    ]);
    assert.deepEqual(r.visualCues, ['Dark city skyline at night', 'Close-up of a ringing phone']);
    assert.deepEqual(r.sfxCues.map((c) => c.text), ['distant thunder', 'phone ringing']);
  });
  it('anchors cues to the narration that follows them', () => {
    const r = parseQuoteMarkup(SAMPLE)!;
    assert.deepEqual(r.visualCueAnchors, [0, 10]);
    assert.deepEqual(r.sfxCues.map((c) => c.wordIndex), [0, 10]);
  });
  it('keeps apostrophes and possessives inside narration', () => {
    const r = parseQuoteMarkup(`'The dogs' bowl isn't empty.' '''bark'''`)!;
    assert.deepEqual(r.narrationLines, ["The dogs' bowl isn't empty."]);
    assert.equal(r.sfxCues[0].text, 'bark');
  });
  it('keeps double quotes spoken inside narration', () => {
    const r = parseQuoteMarkup(`'He said "run" and left.'`)!;
    assert.deepEqual(r.narrationLines, ['He said "run" and left.']);
    assert.equal(r.visualCues.length, 0);
  });
  it('supports several items on one line and curly quotes', () => {
    const r = parseQuoteMarkup(`“Wide shot” ‘Hello there.’ '''ding'''`)!;
    assert.deepEqual(r.narrationLines, ['Hello there.']);
    assert.deepEqual(r.visualCues, ['Wide shot']);
    assert.deepEqual(r.sfxCues.map((c) => c.text), ['ding']);
  });
  it('returns null without narration or with unclosed quotes', () => {
    assert.equal(parseQuoteMarkup(`"only a visual"`), null);
    assert.equal(parseQuoteMarkup(`'never closed`), null);
  });
});

describe('quote markup detection', () => {
  it('detects marked-up scripts even with a stray note line', () => {
    assert.equal(isQuoteMarkupScript(SAMPLE), true);
  });
  it('leaves ordinary scripts and dialogue-only scripts alone', () => {
    const plain = 'The story begins in a small town.\nNobody expected what came next.\nThen the lights went out.';
    assert.equal(isQuoteMarkupScript(plain), false);
    assert.equal(parseQuoteMarkupIfPresent(plain), null);
    const dialogue = '"Hello," she said.\nHe nodded and walked away.\nThe room fell silent again.';
    assert.equal(isQuoteMarkupScript(dialogue), false);
    assert.equal(isQuoteMarkupScript('"just a visual"\n"another"'), false);
    assert.equal(isQuoteMarkupScript(''), false);
  });
});

describe('placing cues', () => {
  it('maps cues to chapters by word position', () => {
    assert.equal(chapterForWordIndex([300, 300, 100], 0), 0);
    assert.equal(chapterForWordIndex([300, 300, 100], 299), 0);
    assert.equal(chapterForWordIndex([300, 300, 100], 300), 1);
    assert.equal(chapterForWordIndex([300, 300, 100], 700), 2);
  });
  it('maps sound effects to scenes, scaling for a rephrased storyboard', () => {
    const w = (n: number) => Array(n).fill('w').join(' ');
    const scenes = [
      { id: 'a', narration: w(10) },
      { id: 'b', narration: w(10) },
      { id: 'c', narration: w(10) },
    ];
    const m = assignSfxToScenes(
      scenes,
      [
        { text: 'first', wordIndex: 0 },
        { text: 'middle', wordIndex: 12 },
        { text: 'end', wordIndex: 30 },
      ],
      30,
    );
    assert.deepEqual(m.get('a'), ['first']);
    assert.deepEqual(m.get('b'), ['middle']);
    assert.deepEqual(m.get('c'), ['end']);
    const shorter = assignSfxToScenes(scenes, [{ text: 'x', wordIndex: 20 }], 40);
    assert.deepEqual(shorter.get('b'), ['x']);
  });
});
