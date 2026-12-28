import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  appendSceneFramesAuto,
  cleanupRenderJob,
  encodeSceneSegment,
  finalizeRenderJob,
  getJobResumeStatus,
  getRenderedMp4Path,
  initRenderJob,
  saveJobMasterAudio,
} from './ffmpegPipeline.ts';

function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
const skip = !hasFfmpeg() && 'ffmpeg is not installed';

function makeJpegDataUrls(count: number): string[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-test-frames-'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-frames:v', String(count), path.join(dir, 'f%03d.jpg')]);
  const urls = fs
    .readdirSync(dir)
    .sort()
    .map((f) => `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`);
  fs.rmSync(dir, { recursive: true, force: true });
  return urls;
}

function makeSineWav(seconds: number): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-test-wav-'));
  const p = path.join(dir, 'a.wav');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-ar', '48000', '-ac', '2', p]);
  const b = fs.readFileSync(p);
  fs.rmSync(dir, { recursive: true, force: true });
  return b;
}

function probeDuration(file: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).toString();
  return parseFloat(out);
}

async function renderTwoScenes(sceneHashes: string[]) {
  const job = initRenderJob({ width: 640, height: 360, fps: 24, quality: undefined });
  const frames = makeJpegDataUrls(24);
  for (let scene = 0; scene < 2; scene++) {
    // two batches per scene, like the browser exporter
    const a = await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: scene, startFrameIndex: 0, framesDataUrls: frames.slice(0, 12) });
    const b = await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: scene, startFrameIndex: 12, framesDataUrls: frames.slice(12) });
    assert.equal(a.written + b.written, 24);
    await encodeSceneSegment({ jobId: job.jobId, sceneIndex: scene, sceneHash: sceneHashes[scene] });
  }
  saveJobMasterAudio(job.jobId, makeSineWav(2));
  const fin = await finalizeRenderJob({ jobId: job.jobId, sceneCount: 2 });
  return { job, fin };
}

test('disk mode renders a 2 second MP4 with two-pass loudness mastering', { skip }, async () => {
  delete process.env.FRAMESCRIPT_STDIN_PIPE;
  const { job, fin } = await renderTwoScenes(['h0', 'h1']);
  const out = getRenderedMp4Path(job.jobId);
  assert.ok(out && fs.existsSync(out));
  assert.ok(fin.sizeBytes > 1000);
  const dur = probeDuration(out!);
  assert.ok(Math.abs(dur - 2) < 0.15, `duration ${dur}`);
  cleanupRenderJob(job.jobId);
});

test('stdin pipe mode produces the same duration with no JPEG files on disk', { skip }, async () => {
  process.env.FRAMESCRIPT_STDIN_PIPE = '1';
  try {
    const job = initRenderJob({ width: 640, height: 360, fps: 24 });
    const frames = makeJpegDataUrls(24);
    const first = await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: frames.slice(0, 12) });
    if (first.mode !== 'pipe') {
      // hardware encoder machines intentionally keep the disk path
      cleanupRenderJob(job.jobId);
      return;
    }
    assert.ok(!fs.existsSync(path.join(job.jobDir, 'frames_0000')), 'no frame folder in pipe mode');
    // a retried batch must not be written twice
    const dup = await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: frames.slice(0, 12) });
    assert.equal(dup.written, 0);
    await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 12, framesDataUrls: frames.slice(12) });
    await assert.rejects(
      appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 1, startFrameIndex: 0, framesDataUrls: frames.slice(0, 6) }).then(() =>
        appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 1, startFrameIndex: 10, framesDataUrls: frames.slice(10, 12) }),
      ),
      /out of order/,
    );
    await encodeSceneSegment({ jobId: job.jobId, sceneIndex: 0 });
    const seg = path.join(job.jobDir, 'scene_0000.mp4');
    assert.ok(Math.abs(probeDuration(seg) - 1) < 0.1, 'one second segment');
    cleanupRenderJob(job.jobId);
  } finally {
    delete process.env.FRAMESCRIPT_STDIN_PIPE;
  }
});

test('resume status lists only scenes whose fingerprint still matches', { skip }, async () => {
  delete process.env.FRAMESCRIPT_STDIN_PIPE;
  const job = initRenderJob({ width: 640, height: 360, fps: 24 });
  const frames = makeJpegDataUrls(24);
  await appendSceneFramesAuto({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: frames });
  await encodeSceneSegment({ jobId: job.jobId, sceneIndex: 0, sceneHash: 'same' });

  const unchanged = getJobResumeStatus(job.jobId, ['same', 'new-scene']);
  assert.equal(unchanged.alive, true);
  assert.deepEqual(unchanged.pending, [1]);
  assert.equal(unchanged.completed, 1);

  const edited = getJobResumeStatus(job.jobId, ['edited', 'new-scene']);
  assert.deepEqual(edited.pending, [0, 1]);
  assert.equal(getJobResumeStatus('job_missing_00000000', ['x']).alive, false);
  cleanupRenderJob(job.jobId);
});
