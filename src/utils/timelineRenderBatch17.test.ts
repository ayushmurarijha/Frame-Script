import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultMultiTrackState,
  toggleTrackMute,
  toggleTrackSolo,
  getActiveTrackIds,
  resolveProxyPreviewConfig,
  buildRenderResumeBanner,
  buildFfmpegStdinPipeExportArgs,
  classifySceneColorTag,
} from './timelineRenderBatch17.ts';

test('Batch 17 (81-85): multi-track mute/solo, 480p proxy swap, render resume, stdin pipe, and color tags work', () => {
  let tracks = createDefaultMultiTrackState();
  tracks = toggleTrackMute(tracks, 'A2');
  assert.deepEqual(getActiveTrackIds(tracks, 'audio'), ['A1', 'A3']);
  tracks = toggleTrackSolo(tracks, 'A1');
  assert.deepEqual(getActiveTrackIds(tracks, 'audio'), ['A1']);

  const preview = resolveProxyPreviewConfig({ proxyEnabled: true, isExporting: false, sourceWidth: 1920, sourceHeight: 1080 });
  assert.equal(preview.isProxyActive, true);
  assert.equal(preview.height, 480);
  const exp = resolveProxyPreviewConfig({ proxyEnabled: true, isExporting: true, sourceWidth: 1920, sourceHeight: 1080 });
  assert.equal(exp.isProxyActive, false);
  assert.equal(exp.height, 1080);

  const banner = buildRenderResumeBanner({ jobId: 'j1', completedScenes: 53, totalScenes: 93 });
  assert.equal(banner.canResume, true);
  assert.equal(banner.buttonLabel, 'Resume from Scene 54/93');

  const pipe = buildFfmpegStdinPipeExportArgs({ width: 1920, height: 1080, fps: 24, outputPath: '/tmp/out.mp4', useHardwareEncoder: true });
  assert.equal(pipe.tempDiskJpegs, 0);
  assert.ok(pipe.args.includes('pipe:0'));
  assert.ok(pipe.args.includes('-fps_mode'));

  assert.equal(classifySceneColorTag({ sceneIndex: 0 }).hex, '#F97316');
  assert.equal(classifySceneColorTag({ sceneIndex: 3, hasWarnings: true }).key, 'risk-review');
  assert.equal(classifySceneColorTag({ sceneIndex: 4, claimType: 'opinion' }).key, 'opinion');
});
