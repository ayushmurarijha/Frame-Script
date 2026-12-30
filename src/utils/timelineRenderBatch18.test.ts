import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveNleKeyboardShortcut,
  rippleDeleteWithTrackProtection,
  computeRenderTelemetryBar,
  buildViralShortsSpinoffPlan,
  createBatchExportQueue,
  enqueueBatchExportJob,
  markBatchJobStatus,
} from './timelineRenderBatch18.ts';

test('Batch 18 (86-90): NLE shortcuts, ripple delete, telemetry bar, 9:16 spinoff, and batch queue work', () => {
  assert.equal(resolveNleKeyboardShortcut({ key: ' ' }), 'toggle-play');
  assert.equal(resolveNleKeyboardShortcut({ key: 'b' }), 'razor-split');
  assert.equal(resolveNleKeyboardShortcut({ key: 'z', metaKey: true, shiftKey: true }), 'redo');
  assert.equal(resolveNleKeyboardShortcut({ key: ' ', targetIsInput: true }), null);

  const ripple = rippleDeleteWithTrackProtection(
    [
      { id: 'c1', startSec: 0, durationSec: 4 },
      { id: 'c2', startSec: 4, durationSec: 5 },
      { id: 'c3', startSec: 9, durationSec: 3 },
    ],
    'c2',
    { ripple: true, lockedTrackIds: ['A1', 'A2'] },
  );
  assert.equal(ripple.deleted, true);
  assert.equal(ripple.clips[1].startSec, 4);
  assert.deepEqual(ripple.protectedTrackIds, ['A1', 'A2']);

  const telem = computeRenderTelemetryBar({ renderedFrames: 600, totalFrames: 1200, elapsedMs: 10_000, hardwareVideoToolbox: true });
  assert.equal(telem.fps, 60);
  assert.equal(telem.etaSec, 10);
  assert.ok(telem.summaryText.includes('VideoToolbox (HW)'));

  const shorts = buildViralShortsSpinoffPlan([
    { id: 's1', narration: 'Regular intro beat.', duration: 4 },
    { id: 's2', narration: 'IPL crash ke baad bhi $20.6B kaise?', duration: 6, focalX: 0.8 },
  ], 5);
  assert.equal(shorts[0].sceneIds[0], 's2');
  assert.equal(shorts[0].aspectRatio, '9:16');

  let q = createBatchExportQueue([{ id: 'long', label: 'Full Documentary', kind: 'long-form' }]);
  q = enqueueBatchExportJob(q, { id: 'sh1', label: 'Short 1', kind: 'short-9x16' });
  q = markBatchJobStatus(q, 'long', 'running');
  assert.equal(q.activeJobId, 'long');
  q = markBatchJobStatus(q, 'long', 'completed');
  assert.equal(q.completedCount, 1);
  assert.equal(q.totalCount, 2);
});
