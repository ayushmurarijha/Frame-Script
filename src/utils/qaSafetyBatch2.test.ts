import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkChartDirectionSanity,
  detectAudioClippingAndSilence,
  findMissingOrBrokenMedia,
  checkSubtitleSafeZoneOverflow,
  createPreExportSignOff,
  canStartFinalRender,
} from './qaSafetyBatch2.ts';

test('Batch 2 (6-7): chart direction sanity & audio clipping/silence detectors work', () => {
  const scenes = [
    { id: 's1', narration: 'TV ratings giri aur market crash ho gaya', chartTrend: 'up' as const, audioPeakDb: 0.6 },
    { id: 's2', narration: 'Valuation exploded to record high', chartTrend: 'up' as const, maxSilenceGapSec: 2.1 },
  ];
  const chartIssues = checkChartDirectionSanity(scenes);
  assert.equal(chartIssues.length, 1);
  assert.equal(chartIssues[0].expectedTrend, 'down');

  const audioIssues = detectAudioClippingAndSilence(scenes);
  assert.equal(audioIssues.length, 2);
  assert.equal(audioIssues[0].kind, 'clipping');
  assert.equal(audioIssues[1].kind, 'silence-gap');
});

test('Batch 2 (8-10): missing media blocker, subtitle safe-zone, and 5-point sign-off work', () => {
  const scenes = [
    {
      id: 's1',
      visualType: 'cinematic',
      selectedPhotoUrl: '',
      subtitleText: 'This is an excessively long subtitle line that will definitely overflow mobile edges',
      subtitleBottomMarginPct: 6,
    },
  ];
  assert.equal(findMissingOrBrokenMedia(scenes).length, 1);
  assert.equal(checkSubtitleSafeZoneOverflow(scenes).length, 2);

  const partial = createPreExportSignOff({ photos: true, numbers: true, packaging: true });
  assert.equal(canStartFinalRender(partial).allowed, false);
  assert.deepEqual(canStartFinalRender(partial).missing, ['audio', 'chapters']);

  const complete = createPreExportSignOff({ photos: true, numbers: true, packaging: true, audio: true, chapters: true });
  assert.equal(canStartFinalRender(complete).allowed, true);
});
