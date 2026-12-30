import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFeedSimulatorSpec, FINANCE_VISUAL_STAMPS, createStampPlacement,
  isBoxInTimestampSafeZone, upsertPackagingVariant, selectUnder2MbExportQuality, YOUTUBE_THUMB_MAX_BYTES,
} from './packagingLabBatch4.ts';

test('Batch 4 (16-20): feed simulator, stamps, safe-zone, A/B variants, and <2MB export work', () => {
  const mobile = buildFeedSimulatorSpec({ title: 'A'.repeat(60), surface: 'mobile-browse', theme: 'dark' });
  assert.equal(mobile.cardWidthPx, 320);
  assert.equal(mobile.truncatedTitle.length, 50);
  assert.ok(FINANCE_VISUAL_STAMPS.length >= 5);
  assert.equal(createStampPlacement('badge-inr-cr', 120, -10, '₹48,390 Cr').xPct, 95);
  assert.equal(isBoxInTimestampSafeZone({ xPct: 82, yPct: 84, wPct: 12, hPct: 10 }), true);
  assert.equal(isBoxInTimestampSafeZone({ xPct: 10, yPct: 12, wPct: 30, hPct: 20 }), false);

  let list = upsertPackagingVariant([], { id: 'v1', label: 'A', title: 'T1', thumbnailText: 'CRASH' });
  for (const id of ['v2', 'v3', 'v4', 'v5']) list = upsertPackagingVariant(list, { id, label: id, title: id, thumbnailText: id });
  assert.equal(list.length, 4);

  const plan = selectUnder2MbExportQuality((q) => Math.round(q * 2_600_000));
  assert.equal(plan.underLimit, true);
  assert.ok(plan.estimatedBytes <= YOUTUBE_THUMB_MAX_BYTES);
});
