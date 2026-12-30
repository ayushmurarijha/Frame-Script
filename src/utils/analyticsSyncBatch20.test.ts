import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pushAutoSaveSnapshot,
  restoreAutoSaveSnapshot,
  createChannelBrandKit,
  applyBrandKitToProject,
  serializeFsprojArchive,
  parseFsprojArchive,
  evaluateCrashRecoveryPrompt,
  buildYouTubePublishFolderManifest,
  buildYouTubeDraftUploadPayload,
} from './analyticsSyncBatch20.ts';

test('Batch 20 (96-100): auto-save, brand kit, .fsproj archive, crash recovery, and YouTube publish pack work', () => {
  const t0 = 1_000_000;
  let res = pushAutoSaveSnapshot([], { step: 1 }, { nowMs: t0 });
  assert.equal(res.saved, true);
  // Within 5-minute window -> throttled
  res = pushAutoSaveSnapshot(res.snapshots, { step: 2 }, { nowMs: t0 + 60_000 });
  assert.equal(res.saved, false);
  // After 5-minute window -> saved
  res = pushAutoSaveSnapshot(res.snapshots, { step: 3 }, { nowMs: t0 + 305_000 });
  assert.equal(res.saved, true);
  assert.deepEqual(restoreAutoSaveSnapshot(res.snapshots, res.snapshots[0].id), { step: 3 });

  const kit = createChannelBrandKit({ channelName: 'FinDoc India', accentHex: '#10B981' });
  const branded = applyBrandKitToProject({ title: 'IPL' }, kit);
  assert.equal(branded.watermarkHandle, '@findocindia');
  assert.equal(branded.accentHex, '#10B981');

  const raw = serializeFsprojArchive('IPL Breakdown', { scenes: [1, 2, 3] });
  const parsed = parseFsprojArchive<{ scenes: number[] }>(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.archive.payload.scenes, [1, 2, 3]);
  assert.equal(parseFsprojArchive(raw.replace(/\b3\b/, '4')).ok, false);

  const crash = evaluateCrashRecoveryPrompt({
    uncleanShutdown: true,
    lastCleanSaveAtMs: 100_000,
    recoverySavedAtMs: 150_000,
    nowMs: 180_000,
  });
  assert.equal(crash.shouldPrompt, true);
  assert.equal(crash.recoveryAgeSec, 30);

  const folder = buildYouTubePublishFolderManifest('IPL $20.6B Paradox');
  assert.equal(folder.folderName, 'ipl-20-6b-paradox_publish_pack');
  assert.equal(folder.files.length, 5);

  const draft = buildYouTubeDraftUploadPayload({
    title: 'IPL $20.6B Paradox',
    description: '00:00 Intro',
    tags: ['IPL', 'Business', 'Finance'],
    privacyStatus: 'unlisted',
  });
  assert.equal(draft.status.privacyStatus, 'unlisted');
  assert.equal(draft.snippet.categoryId, '27');
});
