import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProxyMediaFfmpegArgs,
  resolveMediaSourceForMode,
  createRenderCheckpoint,
  recordCompletedSceneSegment,
  getPendingSceneIndices,
  computeResumeProgressPct,
} from './proxyAndResume.ts';

test('buildProxyMediaFfmpegArgs and resolveMediaSourceForMode swap proxy vs original cleanly', () => {
  const args = buildProxyMediaFfmpegArgs({
    inputPath: '/media/4k_clip.mp4',
    outputPath: '/cache/4k_clip_proxy.mp4',
    maxHeight: 480,
    stripAudio: true,
  });
  assert.ok(args.includes('scale=-2:480'));
  assert.ok(args.includes('ultrafast'));
  assert.ok(args.includes('-an'));
  assert.equal(args[args.length - 1], '/cache/4k_clip_proxy.mp4');

  assert.equal(
    resolveMediaSourceForMode('/media/orig.mp4', '/cache/proxy.mp4', 'preview'),
    '/cache/proxy.mp4',
  );
  assert.equal(
    resolveMediaSourceForMode('/media/orig.mp4', '/cache/proxy.mp4', 'export'),
    '/media/orig.mp4',
  );
});

test('auto-resume checkpoint skips unchanged completed scenes and re-queues modified or missing ones', () => {
  let cp = createRenderCheckpoint('job_123', 'IPL Breakdown', 4);
  cp = recordCompletedSceneSegment(cp, 0, 'hash_a', '/tmp/seg_0.mp4');
  cp = recordCompletedSceneSegment(cp, 1, 'hash_b', '/tmp/seg_1.mp4');
  cp = recordCompletedSceneSegment(cp, 2, 'hash_c', '/tmp/seg_2.mp4');

  const existingFiles = new Set(['/tmp/seg_0.mp4', '/tmp/seg_1.mp4']); // seg_2 missing on disk
  const currentHashes = ['hash_a', 'hash_b_edited', 'hash_c', 'hash_d'];

  // Scene 0: hash matches + file exists -> skipped
  // Scene 1: hash changed -> pending
  // Scene 2: file missing -> pending
  // Scene 3: never completed -> pending
  const pending = getPendingSceneIndices(cp, currentHashes, (p) => existingFiles.has(p));
  assert.deepEqual(pending, [1, 2, 3]);
  assert.equal(computeResumeProgressPct(cp, currentHashes, (p) => existingFiles.has(p)), 25);
});
