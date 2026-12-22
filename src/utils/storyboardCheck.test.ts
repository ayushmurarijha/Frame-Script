import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkStoryboardCoverage, scenesMissingVoice } from './storyboardCheck.ts';

const scene = (id: string, narration: string): any => ({ id, narration });
const words = (n: number) => Array(n).fill('word').join(' ');

describe('storyboard coverage', () => {
  it('accepts a matching storyboard', () => {
    const r = checkStoryboardCoverage(words(300), [scene('a', words(150)), scene('b', words(150))]);
    assert.equal(r.warning, null);
    assert.equal(r.ratio, 1);
  });
  it('warns when a chapter is missing', () => {
    const r = checkStoryboardCoverage(words(1350), Array.from({ length: 4 }, (_, i) => scene(String(i), words(200))));
    assert.match(r.warning!, /covers about 59%/);
  });
  it('warns on repeated narration', () => {
    const r = checkStoryboardCoverage(words(300), [scene('a', words(200)), scene('b', words(200))]);
    assert.match(r.warning!, /repeated/);
  });
  it('ignores very short scripts', () => {
    assert.equal(checkStoryboardCoverage('hello there', [scene('a', 'hello')]).warning, null);
  });
  it('lists scenes without audio', () => {
    const missing = scenesMissingVoice([scene('a', 'x'), scene('b', 'y'), scene('c', '  ')], (id) => id === 'a');
    assert.deepEqual(missing.map((s) => s.id), ['b']);
  });
});
