import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSidechainDuckingFilterGraph,
  buildSidechainMasterFfmpegArgs,
  parseLoudnormJsonOutput,
} from './audioSidechainDucking.ts';

test('buildSidechainDuckingFilterGraph constructs sidechaincompress + -14 LUFS loudnorm graph', () => {
  const { filterComplex, outputLabel } = buildSidechainDuckingFilterGraph({
    musicBaseGainDb: -14,
    duckRatio: 8,
    targetLufs: -14,
    enableDeclick: true,
  });
  assert.equal(outputLabel, '[master_out]');
  assert.ok(filterComplex.includes('adeclick'));
  assert.ok(filterComplex.includes('sidechaincompress='));
  assert.ok(filterComplex.includes('ratio=8'));
  assert.ok(filterComplex.includes('loudnorm=I=-14:TP=-1:LRA=11'));
});

test('buildSidechainMasterFfmpegArgs supports optional SFX stem and 2-pass linear loudnorm', () => {
  const args = buildSidechainMasterFfmpegArgs({
    voicePath: '/tmp/vo.wav',
    musicPath: '/tmp/bgm.mp3',
    sfxPath: '/tmp/sfx.wav',
    outputPath: '/tmp/master.wav',
    twoPassStats: {
      inputI: -16.4,
      inputTp: -1.8,
      inputLra: 7.2,
      inputThresh: -26.5,
      targetOffset: 0.4,
    },
  });
  assert.ok(args.includes('/tmp/sfx.wav'));
  const fc = args[args.indexOf('-filter_complex') + 1];
  assert.ok(fc.includes('amix=inputs=3'));
  assert.ok(fc.includes('linear=true'));
  assert.equal(args[args.length - 1], '/tmp/master.wav');
});

test('parseLoudnormJsonOutput extracts measured stats from FFmpeg stderr', () => {
  const sampleStderr = `
[Parsed_loudnorm_3 @ 0x1234]
{
  "input_i" : "-15.20",
  "input_tp" : "-1.50",
  "input_lra" : "6.80",
  "input_thresh" : "-25.40",
  "target_offset" : "0.25"
}
`;
  const parsed = parseLoudnormJsonOutput(sampleStderr);
  assert.ok(parsed);
  assert.equal(parsed.inputI, -15.2);
  assert.equal(parsed.targetOffset, 0.25);
  assert.equal(parseLoudnormJsonOutput('no json here'), null);
});
