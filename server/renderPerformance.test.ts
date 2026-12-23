import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildVideoEncoderArgs,
  checkTempDiskSpace,
  purgeOrphanedRenderJobs,
  isValidSegmentDuration,
} from './renderPerformance.ts';

test('buildVideoEncoderArgs builds h264_videotoolbox and libx264 flags', () => {
  const vt = buildVideoEncoderArgs('h264_videotoolbox', 'faster', 18, 1920, 1080);
  assert.ok(vt.includes('h264_videotoolbox'));
  assert.ok(vt.includes('-q:v'));

  const x264 = buildVideoEncoderArgs('libx264', 'faster', 18, 1920, 1080);
  assert.deepEqual(x264, ['-c:v', 'libx264', '-preset', 'faster', '-crf', '18']);
});

test('purgeOrphanedRenderJobs deletes only stale job_* directories', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-orphan-test-'));
  try {
    const oldDir = path.join(tmp, 'job_old_123');
    const newDir = path.join(tmp, 'job_new_456');
    fs.mkdirSync(oldDir);
    fs.mkdirSync(newDir);
    const oldTime = new Date(Date.now() - 30 * 3600 * 1000);
    fs.utimesSync(oldDir, oldTime, oldTime);

    const purged = purgeOrphanedRenderJobs(tmp, 24 * 3600 * 1000);
    assert.equal(purged, 1);
    assert.equal(fs.existsSync(oldDir), false);
    assert.equal(fs.existsSync(newDir), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('checkTempDiskSpace and isValidSegmentDuration validate render health', () => {
  const disk = checkTempDiskSpace(os.tmpdir(), 1024);
  assert.equal(typeof disk.freeBytes, 'number');
  assert.equal(isValidSegmentDuration(3.2), true);
  assert.equal(isValidSegmentDuration(0), false);
  assert.equal(isValidSegmentDuration(undefined), false);
});
