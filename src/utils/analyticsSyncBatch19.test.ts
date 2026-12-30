import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recordAbTestEntry,
  evaluateAbTestLift,
  parseDropOffTimestampSec,
  mapDropOffMarkersToScenes,
  applyHinglishBusinessDocPreset,
  evaluateDesktopDriveStatus,
  computeMultiDeviceSyncPlan,
} from './analyticsSyncBatch19.ts';

test('Batch 19 (91-95): A/B tracker, drop-off import, Hinglish preset, Drive status, and multi-device sync work', () => {
  const log = recordAbTestEntry([], {
    id: 'v1',
    variantLabel: 'A',
    title: 'IPL Valuation',
    impressions: 800,
    ctrPct: 1.4,
    avdSec: 136,
  });
  assert.equal(log.length, 1);
  const lift = evaluateAbTestLift({ ctrPct: 1.4, avdSec: 136 }, { ctrPct: 3.1, avdSec: 150 });
  assert.equal(lift.verdict, 'winner');
  assert.equal(lift.ctrDeltaPct, 1.7);

  assert.equal(parseDropOffTimestampSec('3:12'), 192);
  const markers = mapDropOffMarkersToScenes(['0:45', '1:10'], [
    { id: 's1', duration: 30 },
    { id: 's2', duration: 30 },
    { id: 's3', duration: 40 },
  ]);
  assert.equal(markers[0].sceneId, 's2');
  assert.equal(markers[1].sceneId, 's3');

  const preset = applyHinglishBusinessDocPreset({ customNote: 'keep' });
  assert.equal(preset.scene1RealPhotoLock, true);
  assert.equal(preset.maxTitleChars, 50);
  assert.equal(preset.customNote, 'keep');

  assert.equal(
    evaluateDesktopDriveStatus({ isElectron: true, hasPreloadBridge: false, hasClientId: true }).status,
    'missing-preload',
  );
  assert.equal(
    evaluateDesktopDriveStatus({ isElectron: true, hasPreloadBridge: true, hasClientId: true, lastTestUploadOk: true }).connected,
    true,
  );

  const sync = computeMultiDeviceSyncPlan(
    [
      { projectId: 'p1', contentHash: 'aaa', updatedAtMs: 200_000, deviceName: 'MacBook Air' },
      { projectId: 'p2', contentHash: 'bbb', updatedAtMs: 100_000, deviceName: 'MacBook Air' },
    ],
    [
      { projectId: 'p1', contentHash: 'zzz', updatedAtMs: 180_000, deviceName: 'Mac Mini' },
      { projectId: 'p2', contentHash: 'bbb', updatedAtMs: 100_000, deviceName: 'Mac Mini' },
      { projectId: 'p3', contentHash: 'ccc', updatedAtMs: 300_000, deviceName: 'Mac Mini' },
    ],
  );
  assert.equal(sync.find((s) => s.projectId === 'p1')?.action, 'conflict');
  assert.equal(sync.find((s) => s.projectId === 'p2')?.action, 'in-sync');
  assert.equal(sync.find((s) => s.projectId === 'p3')?.action, 'download');
});
