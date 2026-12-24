import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nudgeWordBoundary,
  shiftWordTimingsFromIndex,
  validateWordTimingsMonotonic,
  parseCustomFontFileName,
  buildCustomFontFaceCss,
} from './wordRetimingAndFonts.ts';

const SAMPLE_TIMINGS = [
  { word: 'India', startSec: 0.0, endSec: 0.5 },
  { word: 'grew', startSec: 0.55, endSec: 1.0 },
  { word: 'fast', startSec: 1.1, endSec: 1.6 },
];

test('nudgeWordBoundary clamps against neighbors and minimum duration', () => {
  // Try pushing word 1 start earlier than word 0 end (0.5) -> clamps to 0.5
  const nudgedStart = nudgeWordBoundary(SAMPLE_TIMINGS, 1, 'start', -0.4, 3.0);
  assert.equal(nudgedStart[1].startSec, 0.5);

  // Try pushing word 1 end past word 2 start (1.1) -> clamps to 1.1
  const nudgedEnd = nudgeWordBoundary(SAMPLE_TIMINGS, 1, 'end', 0.5, 3.0);
  assert.equal(nudgedEnd[1].endSec, 1.1);

  assert.equal(validateWordTimingsMonotonic(nudgedStart).valid, true);
  assert.equal(validateWordTimingsMonotonic(nudgedEnd).valid, true);
});

test('shiftWordTimingsFromIndex shifts tail words cleanly within scene bounds', () => {
  const shifted = shiftWordTimingsFromIndex(SAMPLE_TIMINGS, 1, 0.25, 2.5);
  assert.equal(shifted[0].startSec, 0.0);
  assert.equal(shifted[1].startSec, 0.8);
  assert.equal(shifted[2].endSec, 1.85);
  assert.equal(validateWordTimingsMonotonic(shifted).valid, true);
});

test('parseCustomFontFileName and buildCustomFontFaceCss handle valid and unsafe filenames', () => {
  const font = parseCustomFontFileName('BebasNeue-Regular.ttf');
  assert.ok(font);
  assert.equal(font.family, 'BebasNeue Regular');
  assert.equal(font.format, 'truetype');
  assert.equal(font.url, '/assets/fonts/BebasNeue-Regular.ttf');

  const css = buildCustomFontFaceCss(font);
  assert.ok(css.includes('font-family: "BebasNeue Regular"'));
  assert.ok(css.includes('format("truetype")'));

  assert.equal(parseCustomFontFileName('../evil.ttf'), null);
  assert.equal(parseCustomFontFileName('malware.exe'), null);
});
