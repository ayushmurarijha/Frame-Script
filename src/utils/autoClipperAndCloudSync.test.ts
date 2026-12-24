import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreSceneHookPotential,
  extractViralShortsCandidates,
  computeSyncContentHash,
  buildDriveSyncManifest,
  computeDriveSyncDiff,
} from './autoClipperAndCloudSync.ts';
import type { SceneItem } from '../types/video';

test('scoreSceneHookPotential rewards stats, questions, and hook tags', () => {
  const strong = scoreSceneHookPotential({
    narration: 'Why did this ₹100 Crore strategy crash overnight?',
    calloutStat: '₹100 Cr',
    duration: 5,
    colorTag: 'hook',
    visualType: 'motion-story',
  });
  const weak = scoreSceneHookPotential({
    narration: 'Then they opened an office in the city.',
    duration: 5,
    visualType: 'cinematic',
  });
  assert.ok(strong.score > weak.score + 30);
  assert.ok(strong.reasons.length >= 3);
});

test('extractViralShortsCandidates returns non-overlapping ranked 20-60s clips', () => {
  const scenes = Array.from({ length: 12 }, (_, i) => ({
    id: `s${i + 1}`,
    narration: i % 3 === 0 ? `Why did revenue jump ${i * 10 + 20}% in one quarter?` : `Supporting detail ${i + 1}.`,
    calloutStat: i % 3 === 0 ? `+${i * 10 + 20}%` : undefined,
    duration: 12,
    visualType: 'cinematic',
  })) as unknown as SceneItem[];

  const clips = extractViralShortsCandidates(scenes, { maxClips: 5, minDurationSec: 20, maxDurationSec: 45 });
  assert.ok(clips.length >= 3 && clips.length <= 5);
  assert.equal(clips[0].rank, 1);

  // Verify no overlapping scene ranges
  for (let i = 0; i < clips.length; i++) {
    for (let j = i + 1; j < clips.length; j++) {
      const overlap =
        clips[i].startSceneIndex <= clips[j].endSceneIndex &&
        clips[i].endSceneIndex >= clips[j].startSceneIndex;
      assert.equal(overlap, false);
    }
  }
});

test('computeDriveSyncDiff classifies upload, download, noop, and conflict accurately', () => {
  const h1 = computeSyncContentHash({ title: 'Ep 1', script: 'v1', sceneCount: 5 });
  const h2 = computeSyncContentHash({ title: 'Ep 1', script: 'v2', sceneCount: 6 });

  const local = buildDriveSyncManifest(
    [
      { projectId: 'p1', title: 'Same', updatedAt: '2026-12-24T08:00:00Z', contentHash: h1, sceneCount: 5 },
      { projectId: 'p2', title: 'LocalNewer', updatedAt: '2026-12-24T09:00:00Z', contentHash: h2, sceneCount: 6 },
      { projectId: 'p3', title: 'Conflict', updatedAt: '2026-12-24T09:00:10Z', contentHash: h1, sceneCount: 5 },
      { projectId: 'p4', title: 'LocalOnly', updatedAt: '2026-12-24T09:00:00Z', contentHash: h1, sceneCount: 5 },
    ],
    'mac-air-m5',
  );

  const remote = buildDriveSyncManifest(
    [
      { projectId: 'p1', title: 'Same', updatedAt: '2026-12-24T08:00:00Z', contentHash: h1, sceneCount: 5 },
      { projectId: 'p2', title: 'LocalNewer', updatedAt: '2026-12-24T07:00:00Z', contentHash: h1, sceneCount: 5 },
      { projectId: 'p3', title: 'Conflict', updatedAt: '2026-12-24T09:00:25Z', contentHash: h2, sceneCount: 6 },
      { projectId: 'p5', title: 'RemoteOnly', updatedAt: '2026-12-24T09:00:00Z', contentHash: h2, sceneCount: 6 },
    ],
    'mac-mini',
  );

  const diffs = computeDriveSyncDiff(local, remote, 60_000);
  const byId = new Map(diffs.map((d) => [d.projectId, d.action]));
  assert.equal(byId.get('p1'), 'noop');
  assert.equal(byId.get('p2'), 'upload');
  assert.equal(byId.get('p3'), 'conflict');
  assert.equal(byId.get('p4'), 'upload');
  assert.equal(byId.get('p5'), 'download');
});
