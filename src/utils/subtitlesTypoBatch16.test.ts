import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSubtitleReadingSpeedCps,
  batchFindReplaceSubtitles,
  buildMultiLanguageSrtPack,
  resolveSubtitleExportMode,
  buildSubtitleBackdropPillStyle,
} from './subtitlesTypoBatch16.ts';

test('Batch 16 (76-80): CPS alert, batch find/replace, multi-lang SRT, burn-in toggle, and pill opacity work', () => {
  const cps = checkSubtitleReadingSpeedCps([
    { id: 's1', subtitleText: 'A'.repeat(50), duration: 2 },
    { id: 's2', subtitleText: 'Short caption.', duration: 3 },
  ]);
  assert.equal(cps.length, 1);
  assert.equal(cps[0].cps, 25);

  const rep = batchFindReplaceSubtitles(
    [{ id: 's1', subtitleText: 'Jio Star deal', narration: 'Jio Star grew fast.' }],
    'Jio Star',
    'JioStar',
  );
  assert.equal(rep.totalReplacements, 2);
  assert.equal(rep.affectedSceneCount, 1);
  assert.equal(rep.scenes[0].subtitleText, 'JioStar deal');

  const pack = buildMultiLanguageSrtPack([
    {
      id: 's1',
      duration: 4,
      subtitleText: 'IPL value $20.6B hai',
      englishSubtitle: 'IPL valuation is $20.6B',
      hindiSubtitle: 'आईपीएल की वैल्यू $20.6B है',
    },
  ]);
  assert.ok(pack.hinglishSrt.includes('00:00:00,000 --> 00:00:04,000'));
  assert.ok(pack.englishSrt.includes('IPL valuation is $20.6B'));
  assert.ok(pack.hindiSrt.includes('आईपीएल की वैल्यू'));

  const soft = resolveSubtitleExportMode('soft-srt');
  assert.equal(soft.burnInOnCanvas, false);
  assert.equal(soft.emitSidecarSrt, true);

  const pill = buildSubtitleBackdropPillStyle(0.8);
  assert.equal(pill.backgroundRgba, 'rgba(15, 23, 42, 0.8)');
  assert.equal(pill.readabilityTier, 'high-contrast');
});
