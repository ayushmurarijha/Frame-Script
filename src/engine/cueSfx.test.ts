import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifySfxCue } from './cueSfx.ts';

describe('classifySfxCue', () => {
  it('maps common words to effects', () => {
    assert.equal(classifySfxCue('Door slams shut'), 'impact');
    assert.equal(classifySfxCue('distant thunder rumbles'), 'thunder');
    assert.equal(classifySfxCue('whoosh'), 'whoosh');
    assert.equal(classifySfxCue('Notification ding'), 'ding');
    assert.equal(classifySfxCue('someone knocks'), 'knock');
    assert.equal(classifySfxCue('keyboard typing'), 'typing');
    assert.equal(classifySfxCue('crowd applause'), 'applause');
    assert.equal(classifySfxCue('cash register'), 'cash');
    assert.equal(classifySfxCue('police siren'), 'siren');
  });
  it('falls back to a generic hit', () => {
    assert.equal(classifySfxCue('mysterious unknown sound'), 'hit');
  });
});
