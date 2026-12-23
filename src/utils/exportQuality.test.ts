import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getExportDimensions,
  getExportEffort,
  getFrameJpegQuality,
  getSceneEncodeTimeoutMs,
  isExportQuality,
  normalizeExportFps,
} from './exportQuality.ts';

test('16:9 dimensions keep the existing 720p and 1080p sizes and add 2K and 4K', () => {
  assert.deepEqual(getExportDimensions('16:9', '720p'), { width: 1280, height: 720 });
  assert.deepEqual(getExportDimensions('16:9', '1080p'), { width: 1920, height: 1080 });
  assert.deepEqual(getExportDimensions('16:9', '1440p'), { width: 2560, height: 1440 });
  assert.deepEqual(getExportDimensions('16:9', '2160p'), { width: 3840, height: 2160 });
});

test('9:16 and 1:1 follow the chosen resolution', () => {
  assert.deepEqual(getExportDimensions('9:16', '1080p'), { width: 1080, height: 1920 });
  assert.deepEqual(getExportDimensions('9:16', '2160p'), { width: 2160, height: 3840 });
  assert.deepEqual(getExportDimensions('1:1', '720p'), { width: 720, height: 720 });
  assert.deepEqual(getExportDimensions('1:1', '1080p'), { width: 1080, height: 1080 });
});

test('every dimension is even so yuv420p encoding never fails', () => {
  for (const ratio of ['16:9', '9:16', '1:1'] as const) {
    for (const res of ['720p', '1080p', '1440p', '2160p'] as const) {
      const { width, height } = getExportDimensions(ratio, res);
      assert.equal(width % 2, 0);
      assert.equal(height % 2, 0);
    }
  }
});

test('quality ids from untrusted input are validated', () => {
  assert.equal(isExportQuality('high'), true);
  assert.equal(isExportQuality('ultra'), false);
  assert.equal(isExportQuality('__proto__'), false);
  assert.equal(isExportQuality(undefined), false);
});

test('fps falls back to 24 unless it is 30 or 60', () => {
  assert.equal(normalizeExportFps(30), 30);
  assert.equal(normalizeExportFps('60'), 60);
  assert.equal(normalizeExportFps(25), 24);
  assert.equal(normalizeExportFps(undefined), 24);
});

test('frame JPEG quality is capped for 2K and 4K frames', () => {
  assert.equal(getFrameJpegQuality('max', '1080p'), 0.98);
  assert.equal(getFrameJpegQuality('max', '2160p'), 0.95);
  assert.equal(getFrameJpegQuality('standard', '2160p'), 0.92);
});

test('encode timeout grows with pixels and preset but stays bounded', () => {
  const hd = getSceneEncodeTimeoutMs(2400, 1920, 1080, 'standard');
  const uhd = getSceneEncodeTimeoutMs(2400, 3840, 2160, 'max');
  assert.ok(uhd > hd);
  assert.equal(getSceneEncodeTimeoutMs(1, 1280, 720, 'standard'), 180_000);
  assert.equal(getSceneEncodeTimeoutMs(10_000_000, 3840, 2160, 'max'), 3_600_000);
});

test('effort label rises with resolution, fps and quality', () => {
  assert.equal(getExportEffort('1080p', 24, 'standard'), 'normal');
  assert.equal(getExportEffort('1080p', 30, 'high'), 'normal');
  assert.equal(getExportEffort('2160p', 30, 'high'), 'very-slow');
  assert.equal(getExportEffort('1440p', 24, 'standard'), 'normal');
});

test('low-quality options exist and are cheaper than standard', async () => {
  const { EXPORT_QUALITY_PROFILES, EXPORT_RESOLUTIONS } = await import('./exportQuality.ts');
  assert.equal(isExportQuality('draft'), true);
  assert.equal(isExportQuality('low'), true);
  assert.ok(EXPORT_QUALITY_PROFILES.draft.crf > EXPORT_QUALITY_PROFILES.low.crf);
  assert.ok(EXPORT_QUALITY_PROFILES.low.crf > EXPORT_QUALITY_PROFILES.standard.crf);
  assert.ok(EXPORT_QUALITY_PROFILES.draft.encodeCost < EXPORT_QUALITY_PROFILES.standard.encodeCost);
  assert.ok(EXPORT_RESOLUTIONS.some((r) => r.id === '360p') && EXPORT_RESOLUTIONS.some((r) => r.id === '480p'));
  assert.deepEqual(getExportDimensions('16:9', '360p'), { width: 640, height: 360 });
  assert.deepEqual(getExportDimensions('16:9', '480p'), { width: 854, height: 480 });
  assert.deepEqual(getExportDimensions('9:16', '480p'), { width: 480, height: 854 });
});
