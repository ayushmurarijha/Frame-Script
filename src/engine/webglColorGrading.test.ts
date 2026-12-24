import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampColorGradeParams,
  getColorGradePreset,
  buildFragmentShaderSource,
  buildCanvas2dFallbackFilter,
  buildFfmpegColorGradeFilter,
  WebGLColorGrader,
} from './webglColorGrading.ts';

test('clampColorGradeParams and getColorGradePreset enforce safe bounds', () => {
  const clamped = clampColorGradeParams({ exposure: 9, contrast: 0.1, saturation: 5, grain: 2 });
  assert.equal(clamped.exposure, 1);
  assert.equal(clamped.contrast, 0.5);
  assert.equal(clamped.saturation, 2);
  assert.equal(clamped.grain, 0.35);

  const noir = getColorGradePreset('noir-high-contrast');
  assert.equal(noir.saturation, 0);
  assert.ok(noir.contrast > 1.3);
});

test('GLSL fragment shader, Canvas 2D fallback, and FFmpeg export filter build cleanly', () => {
  const glsl = buildFragmentShaderSource();
  assert.ok(glsl.includes('u_exposure'));
  assert.ok(glsl.includes('u_vignette'));
  assert.ok(glsl.includes('u_grain'));

  const preset = getColorGradePreset('vintage-35mm');
  const cssFilter = buildCanvas2dFallbackFilter(preset);
  assert.ok(cssFilter.includes('contrast(1.08)'));
  assert.ok(cssFilter.includes('sepia('));

  const ffFilter = buildFfmpegColorGradeFilter(preset);
  assert.ok(ffFilter.includes('eq='));
  assert.ok(ffFilter.includes('colorbalance='));
  assert.ok(ffFilter.includes('vignette='));
  assert.ok(ffFilter.includes('noise='));

  assert.equal(buildFfmpegColorGradeFilter(getColorGradePreset('none')), 'null');
});

test('WebGLColorGrader handles missing WebGL context gracefully in Node', () => {
  const grader = new WebGLColorGrader(null);
  assert.equal(grader.isAvailable(), false);
  grader.dispose();
});
