import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapDropOffMarkersToScenes,
  summarizeHookBenchmarks,
  detectReusedAssets,
  computeSceneTypeDistribution,
  estimateProductionQuota,
  formatSponsorDisclosureBlock,
  formatEpisodeBadge,
  buildEpisodeFilename,
  convertIdeaToDraftScript,
  isWeeklyBackupDue,
} from './creatorAnalyticsV2.ts';
import type { SceneItem } from '../types/video';

test('mapDropOffMarkersToScenes maps YouTube retention timestamps to exact scenes', () => {
  const scenes = [
    { id: 's1', duration: 10 },
    { id: 's2', duration: 15 },
    { id: 's3', duration: 20 },
  ] as unknown as SceneItem[];
  const markers = mapDropOffMarkersToScenes('0:05, 0:20, 0:35', scenes);
  assert.equal(markers.length, 3);
  assert.equal(markers[0].sceneId, 's1');
  assert.equal(markers[1].sceneId, 's2');
  assert.equal(markers[2].sceneId, 's3');
});

test('hook benchmarks, asset reuse tracker, scene distribution & quota estimator work', () => {
  const summary = summarizeHookBenchmarks([
    { projectId: '1', title: 'A', hookStyle: 'stat', retention30sPct: 78, recordedAt: '2026-12-01' },
    { projectId: '2', title: 'B', hookStyle: 'question', retention30sPct: 64, recordedAt: '2026-12-05' },
  ]);
  assert.equal(summary.bestStyle, 'stat');
  assert.equal(summary.avgRetentionPct, 71);

  const reuse = detectReusedAssets(
    [{ id: '1', selectedPhotoUrl: 'https://img/a.jpg' }] as unknown as SceneItem[],
    'desi-beat',
    [{ projectTitle: 'Last Ep', photoUrls: ['https://img/a.jpg'], musicTrack: 'desi-beat' }],
  );
  assert.deepEqual(reuse.reusedPhotos, ['https://img/a.jpg']);
  assert.equal(reuse.musicReusedIn, 'Last Ep');

  const dist = computeSceneTypeDistribution([
    { visualType: 'cinematic' },
    { visualType: 'motion-story' },
    { visualType: 'stickman' },
    { visualType: 'stat-card' },
  ] as unknown as SceneItem[]);
  assert.equal(dist.length, 4);
  assert.ok(dist.every((d) => d.pct === 25));

  const quota = estimateProductionQuota('word '.repeat(220), 500);
  assert.equal(quota.estimatedTtsCalls, 10);
  assert.equal(quota.withinFreeTier, true);
});

test('sponsor library, episode numbering, idea inbox & weekly backup reminder work', () => {
  const block = formatSponsorDisclosureBlock([
    { id: '1', brand: 'Notion', url: 'https://notion.so', disclosure: 'Affiliate' },
  ]);
  assert.ok(block.includes('Notion') && block.includes('Affiliate'));

  assert.equal(formatEpisodeBadge(4), 'EP 04');
  assert.equal(buildEpisodeFilename('IPL Business Model', 4), 'ep04-ipl-business-model.mp4');

  const draft = convertIdeaToDraftScript({
    id: 'i1',
    viewerHandle: '@rahul',
    prompt: 'Why Zepto is growing so fast',
    createdAt: '2026-12-20',
  });
  assert.ok(draft.script.includes('@rahul'));

  const now = Date.parse('2026-12-24T00:00:00Z');
  assert.equal(isWeeklyBackupDue('2026-12-22T00:00:00Z', now), false);
  assert.equal(isWeeklyBackupDue('2026-12-10T00:00:00Z', now), true);
});
