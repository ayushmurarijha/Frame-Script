import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStdinPipeFfmpegArgs, FfmpegStdinPipeSession } from './ffmpegStdinPipe.ts';

test('buildStdinPipeFfmpegArgs builds valid image2pipe args for VideoToolbox', () => {
  const args = buildStdinPipeFfmpegArgs({
    ffmpegBin: 'ffmpeg',
    width: 1920,
    height: 1080,
    fps: 30,
    outputPath: '/tmp/out.mp4',
    inputFormat: 'mjpeg',
    videoCodec: 'h264_videotoolbox',
    bitrateKbps: 9000,
    audioInputPath: '/tmp/master.wav',
  });
  assert.ok(args.includes('image2pipe'));
  assert.ok(args.includes('pipe:0'));
  assert.ok(args.includes('h264_videotoolbox'));
  assert.ok(args.includes('9000k'));
  assert.ok(args.includes('/tmp/master.wav'));
  assert.equal(args[args.length - 1], '/tmp/out.mp4');
});

test('buildStdinPipeFfmpegArgs builds valid rawvideo RGBA args for libx264', () => {
  const args = buildStdinPipeFfmpegArgs({
    ffmpegBin: 'ffmpeg',
    width: 1280,
    height: 720,
    fps: 24,
    outputPath: '/tmp/raw.mp4',
    inputFormat: 'rgba',
    videoCodec: 'libx264',
    crf: 18,
  });
  assert.ok(args.includes('rawvideo'));
  assert.ok(args.includes('rgba'));
  assert.ok(args.includes('1280x720'));
  assert.ok(args.includes('libx264'));
  assert.ok(args.includes('18'));
});

test('FfmpegStdinPipeSession reports clean initial stats before start', () => {
  const session = new FfmpegStdinPipeSession({
    ffmpegBin: 'ffmpeg',
    width: 1920,
    height: 1080,
    fps: 30,
    outputPath: '/tmp/test.mp4',
  });
  const stats = session.getStats();
  assert.equal(stats.framesWritten, 0);
  assert.equal(stats.bytesWritten, 0);
  assert.equal(stats.closed, false);
});
