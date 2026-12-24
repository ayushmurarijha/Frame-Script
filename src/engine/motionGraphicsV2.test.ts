import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMapPinsFromText,
  resolveFocalCropOffsets,
  renderStockTickerOverlay,
  renderGlitchRgbTransition,
  renderPersistentWatermark,
  renderMotionGraphicsV2Template,
} from './motionGraphicsV2.ts';
import type { SceneItem, SubtitleSettings } from '../types/video';

function createMockCtx() {
  const ops: string[] = [];
  const texts: string[] = [];
  const noopGrad = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => ops.push('arc'),
    rect: () => {},
    roundRect: () => {},
    clip: () => {},
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    fillRect: () => ops.push('fillRect'),
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    setLineDash: () => {},
    drawImage: () => ops.push('drawImage'),
    createLinearGradient: () => noopGrad,
    measureText: (t: string) => ({ width: (t || '').length * 10 }),
    fillText: (t: string) => {
      ops.push('fillText');
      texts.push(String(t));
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, texts };
}

test('all 6 V2 motion templates render cleanly on canvas', () => {
  for (const tpl of ['newspaper-cutout', 'annotated-map', 'timeline-scrubber', 'social-post', 'share-split', 'split-screen']) {
    const rec = createMockCtx();
    const ok = renderMotionGraphicsV2Template(
      rec.ctx,
      1280,
      720,
      {
        id: 'v2-1',
        narration: 'Mumbai to Delhi expansion hit 48% share.',
        duration: 5,
        storyMotion: { template: tpl, headline: 'Market Shift', beats: ['2020', '2025'], intensity: 'dynamic' },
      } as unknown as SceneItem,
      1.2,
      new Map(),
    );
    assert.equal(ok, true);
    assert.ok(rec.ops.length > 5, `${tpl} produced too few ops`);
  }
});

test('resolveFocalCropOffsets keeps focal point inside bounds', () => {
  const { dx, dy } = resolveFocalCropOffsets(1280, 720, 1600, 900, { x: 0.5, y: 0.2 });
  assert.ok(dx <= 0 && dy <= 0);
});

test('extractMapPinsFromText detects Indian & global cities', () => {
  const pins = extractMapPinsFromText('From Darbhanga to Mumbai and London');
  assert.equal(pins.length, 3);
});

test('ticker, glitch transition, and watermark auto-hide on outro work', () => {
  const rec = createMockCtx();
  renderStockTickerOverlay(rec.ctx, 1280, 720, 'NIFTY +1.4% | JIO +4.2%', 2.0);
  renderGlitchRgbTransition(rec.ctx, 1280, 720, 0.05);
  assert.ok(rec.texts.some((t) => t.includes('NIFTY')));

  const wmRec = createMockCtx();
  renderPersistentWatermark(
    wmRec.ctx,
    1280,
    720,
    { watermarkHandle: '@ayush', watermarkHideOnOutro: true } as SubtitleSettings,
    55,
    60,
  );
  assert.equal(wmRec.texts.length, 0);
});
