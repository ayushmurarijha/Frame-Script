import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSmartAutoCropRect,
  smoothAutoCropTrack,
  buildAutoCropFfmpegFilter,
  parseLottieMetadata,
  evaluateLottieFrameAtTime,
  sanitizeSvgOverlayMarkup,
} from './smartAutoCropAndLottie.ts';

test('computeSmartAutoCropRect produces even 9:16 crop clamped inside 16:9 bounds', () => {
  const centerCrop = computeSmartAutoCropRect(1920, 1080, { centerX: 0.5, centerY: 0.5 });
  assert.equal(centerCrop.height, 1080);
  assert.equal(centerCrop.width, 608);
  assert.equal(centerCrop.width % 2, 0);
  assert.equal(centerCrop.x, 656);

  // Far-right subject clamps cleanly without overflowing 1920
  const rightCrop = computeSmartAutoCropRect(1920, 1080, { centerX: 0.98, centerY: 0.5 });
  assert.equal(rightCrop.x + rightCrop.width, 1920);

  const filter = buildAutoCropFfmpegFilter(centerCrop, 1080, 1920);
  assert.equal(filter, 'crop=608:1080:656:0,scale=1080:1920:flags=lanczos');
});

test('smoothAutoCropTrack dampens sudden jumps between frames', () => {
  const raw = [
    { x: 100, y: 0, width: 608, height: 1080 },
    { x: 500, y: 0, width: 608, height: 1080 },
    { x: 500, y: 0, width: 608, height: 1080 },
  ];
  const smoothed = smoothAutoCropTrack(raw, 0.25);
  assert.equal(smoothed[0].x, 100);
  assert.equal(smoothed[1].x, 200);
  assert.equal(smoothed[2].x, 275);
});

test('parseLottieMetadata, evaluateLottieFrameAtTime, and sanitizeSvgOverlayMarkup work', () => {
  const sampleLottie = JSON.stringify({
    v: '5.12.2',
    fr: 30,
    ip: 0,
    op: 60,
    w: 512,
    h: 512,
    layers: [{ nm: 'badge' }, { nm: 'glow' }],
  });
  const meta = parseLottieMetadata(sampleLottie);
  assert.ok(meta);
  assert.equal(meta.durationSec, 2);
  assert.equal(meta.layerCount, 2);

  // At 2.5s with loop=true on a 2s (60f) animation -> frame 15
  assert.equal(evaluateLottieFrameAtTime(meta, 2.5, { loop: true }), 15);
  // With loop=false -> clamps at outPoint (60)
  assert.equal(evaluateLottieFrameAtTime(meta, 2.5, { loop: false }), 60);

  const safeSvg = sanitizeSvgOverlayMarkup('<svg onclick="alert(1)"><script>evil()</script><circle r="10"/></svg>');
  assert.ok(safeSvg.includes('<circle'));
  assert.ok(!safeSvg.includes('<script>'));
  assert.ok(!safeSvg.includes('onclick'));
});
