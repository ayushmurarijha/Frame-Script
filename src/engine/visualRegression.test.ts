import test from 'node:test';
import assert from 'node:assert/strict';
import { renderStoryMotionScene } from './storyMotionRenderer.ts';
import type { SceneItem } from '../types/video';

/** Lightweight recording 2D canvas mock for headless visual regression snapshot checks. */
function createRecordingContext() {
  const ops: string[] = [];
  const texts: string[] = [];
  const noopGrad = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => ops.push('arc'),
    arcTo: () => {},
    quadraticCurveTo: () => {},
    ellipse: () => {},
    rect: () => {},
    clip: () => {},
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    fillRect: () => ops.push('fillRect'),
    strokeRect: () => ops.push('strokeRect'),
    clearRect: () => {},
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    setLineDash: () => {},
    drawImage: () => ops.push('drawImage'),
    createLinearGradient: () => noopGrad,
    createRadialGradient: () => noopGrad,
    measureText: (t: string) => ({ width: (t || '').length * 10 }),
    fillText: (t: string) => {
      ops.push('fillText');
      texts.push(String(t));
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, texts };
}

const baseScene = (template: string): SceneItem =>
  ({
    id: 'vr-1',
    narration: 'Revenue grew from 100 to 500 crore.',
    subtitleText: 'Revenue grew from 100 to 500 crore.',
    visualType: 'motion-story',
    celebrityName: '',
    photoCaption: 'Growth',
    selectedPhotoUrl: '',
    photoCandidates: [],
    cameraMotion: 'zoom-in',
    bgTheme: 'cinema-noir',
    cinematicMood: 'golden-epic',
    duration: 5,
    audioStatus: 'idle',
    stickman: { action: 'explaining', prop: 'none', speechBubble: '', secondCharacter: false, mood: 'happy', label: '' },
    storyMotion: {
      template,
      headline: '5-Year Growth',
      beats: ['2021: 100', '2023: 300', '2025: 500'],
      metricStart: '100',
      metricEnd: '500',
      intensity: 'dynamic',
    },
  }) as unknown as SceneItem;

test('visual regression: growth-curve, versus-clash, bar-line-chart, pie-donut render cleanly', () => {
  for (const tpl of ['growth-curve', 'versus-clash', 'bar-line-chart', 'pie-donut']) {
    const rec = createRecordingContext();
    renderStoryMotionScene(rec.ctx, 1280, 720, baseScene(tpl), 0.5, 2.5, new Map());
    assert.ok(rec.ops.length > 15, `${tpl} rendered too few draw ops`);
    assert.ok(rec.texts.length >= 1, `${tpl} rendered no text`);
  }
});
