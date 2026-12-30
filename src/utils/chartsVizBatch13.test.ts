import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsvToAnimatedChart,
  sampleBigNumberCallout,
  buildSplitComparisonCard,
  buildBreakdownDonutSlices,
  buildMilestoneTimelineStrip,
} from './chartsVizBatch13.ts';

test('Batch 13 (61-65): CSV chart, big-number callout, split comparison, donut slices, and milestone strip work', () => {
  const chart = parseCsvToAnimatedChart('Year,Revenue\n2008,$67M\n2026,$1650M', 'racing-bar');
  assert.equal(chart.rows.length, 2);
  assert.equal(chart.maxValue, 1650);

  const stat = sampleBigNumberCallout({ targetValue: 20.6, prefix: '$', suffix: 'B', decimals: 1, progress: 1 });
  assert.equal(stat.displayText, '$20.6B');

  const cmp = buildSplitComparisonCard(
    { label: '2008', value: 67, formattedValue: '$67M' },
    { label: '2026', value: 1650, formattedValue: '$1.65B' },
  );
  assert.equal(cmp.winner, 'right');
  assert.equal(cmp.multiplierText, '24.6x');

  const donut = buildBreakdownDonutSlices([
    { label: 'Media Rights', value: 60 },
    { label: 'Sponsorship', value: 40 },
  ]);
  assert.equal(donut.length, 2);
  assert.equal(donut[0].pct, 60);
  assert.equal(donut[1].endAngleDeg, 360);

  const strip = buildMilestoneTimelineStrip(
    [
      { year: '2008', title: 'Launch' },
      { year: '2018', title: 'Star Deal' },
      { year: '2023', title: 'JioCinema' },
    ],
    0.5,
  );
  assert.equal(strip[0].active, true);
  assert.equal(strip[1].active, true);
  assert.equal(strip[2].active, false);
});
