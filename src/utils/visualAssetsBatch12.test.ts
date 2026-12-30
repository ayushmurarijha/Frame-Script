import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSmartFocalCrop,
  sampleKenBurnsFrame,
  computeHeadlineMarkerSweep,
  buildOnScreenSourceChip,
  buildProjectMediaBundleManifest,
} from './visualAssetsBatch12.ts';

test('Batch 12 (56-60): focal framing, Ken Burns, headline highlighter, source chip, and media bundler work', () => {
  const defaultCrop = computeSmartFocalCrop(null);
  assert.equal(defaultCrop.cssObjectPosition, '50% 28%');
  const faceCrop = computeSmartFocalCrop({ x: 0.6, y: 0.2, w: 0.2, h: 0.2 });
  assert.equal(faceCrop.objectPositionX, 70);

  const kbMid = sampleKenBurnsFrame('slow-zoom-in', 0.5);
  assert.equal(kbMid.scale, 1.04);

  const sweep = computeHeadlineMarkerSweep('SEBI Flags Disclosure Gap', 0.45, 0.9);
  assert.equal(sweep.widthPct, 50);

  const chip = buildOnScreenSourceChip({ sourceUrl: 'https://www.reuters.com/markets/ipl' });
  assert.equal(chip.visible, true);
  assert.equal(chip.text, 'Source: reuters.com');

  const bundle = buildProjectMediaBundleManifest({
    projectName: 'IPL Case Study',
    imageUrls: ['https://img/a.jpg', 'https://img/a.jpg', 'https://img/b.png'],
    audioRefs: ['scene1.wav'],
    fontFiles: ['Inter.ttf'],
  });
  assert.equal(bundle.totalAssets, 4);
  assert.equal(bundle.entries[0].bundlePath, 'images/image_001.jpg');
});
