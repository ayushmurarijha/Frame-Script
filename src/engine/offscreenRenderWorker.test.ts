import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOffscreenWorkerCapabilities,
  OffscreenFrameEncoderPool,
} from './offscreenRenderWorker.ts';

test('getOffscreenWorkerCapabilities reports structured status in Node environment', () => {
  const caps = getOffscreenWorkerCapabilities();
  assert.equal(typeof caps.supported, 'boolean');
  assert.ok(caps.reason.length > 0);
});

test('OffscreenFrameEncoderPool falls back cleanly when Worker is unavailable', async () => {
  const pool = new OffscreenFrameEncoderPool(true);
  assert.equal(pool.isWorkerActive(), false);

  const mockCanvas = {
    width: 1280,
    height: 720,
    toBlob: (cb: (b: Blob | null) => void) => {
      cb(new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' }));
    },
  } as unknown as HTMLCanvasElement;

  const res = await pool.encodeCanvasFrame(mockCanvas, 7, 0.9);
  assert.equal(res.frameIndex, 7);
  assert.equal(res.usedWorker, false);
  assert.deepEqual(Array.from(res.bytes), [255, 216, 255, 217]);
  pool.dispose();
});
