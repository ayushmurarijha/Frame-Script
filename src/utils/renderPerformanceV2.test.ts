import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packFramesToBinaryBuffer,
  unpackBinaryFrameBuffer,
  computeSceneContentHash,
  createExportQueueJob,
  buildStreamingAudioMixPlan,
  resolveBrollDecodeHints,
  buildRenderSummaryCard,
  createExportPauseController,
  buildGifExportFfmpegArgs,
  buildTransparentWebmFfmpegArgs,
} from './renderPerformanceV2.ts';
import type { SceneItem } from '../types/video';

test('packFramesToBinaryBuffer round-trips binary JPEG frames cleanly', () => {
  const f1 = new Uint8Array([1, 2, 3, 4]);
  const f2 = new Uint8Array([9, 8, 7]);
  const packed = packFramesToBinaryBuffer([f1, f2]);
  const unpacked = unpackBinaryFrameBuffer(packed);
  assert.equal(unpacked.length, 2);
  assert.deepEqual(Array.from(unpacked[0]), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(unpacked[1]), [9, 8, 7]);
});

test('computeSceneContentHash detects scene changes deterministically', () => {
  const base = { id: 's1', narration: 'Hello', visualType: 'cinematic', duration: 4 } as unknown as SceneItem;
  const h1 = computeSceneContentHash(base);
  const h2 = computeSceneContentHash({ ...base });
  const h3 = computeSceneContentHash({ ...base, narration: 'Hello updated' });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('queue, streaming audio chunks, B-roll hints, summary card, pause/resume, GIF & WebM args work', async () => {
  const job = createExportQueueJob('16:9 Master', '16:9', '1080p', 30, 'high');
  assert.equal(job.status, 'queued');

  const chunks = buildStreamingAudioMixPlan(95, 30);
  assert.equal(chunks.length, 4);
  assert.equal(chunks[3].endSec, 95);

  assert.deepEqual(resolveBrollDecodeHints(true).ffmpegHwaccelArgs, ['-hwaccel', 'auto']);

  const card = buildRenderSummaryCard({ elapsedMs: 10000, totalFrames: 300, encoder: 'h264_videotoolbox', peakRamMb: 420 });
  assert.equal(card.avgFps, 30);
  assert.ok(card.summaryLine.includes('h264_videotoolbox'));

  const ctrl = createExportPauseController();
  ctrl.pause();
  assert.equal(ctrl.isPaused(), true);
  let resumed = false;
  const p = ctrl.waitIfPaused().then(() => {
    resumed = true;
  });
  ctrl.resume();
  await p;
  assert.equal(resumed, true);

  const gifArgs = buildGifExportFfmpegArgs('in.mp4', 'out.gif', 12, 640);
  assert.ok(gifArgs.includes('out.gif'));

  const webmArgs = buildTransparentWebmFfmpegArgs('frame_%04d.png', 'overlay.webm', 30);
  assert.ok(webmArgs.includes('yuva420p'));
});
