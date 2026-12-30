import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarketTickerLowerThird,
  buildRegionMapHighlight,
  getFinanceDocumentaryTheme,
  getFinancialSvgIcon,
  checkChartReadability,
} from './chartsVizBatch14.ts';

test('Batch 14 (66-70): market ticker, map highlights, themes, SVG icons, and chart readability guard work', () => {
  const ticker = buildMarketTickerLowerThird([
    { symbol: 'NIFTY 50', price: '24,500', changePct: 1.2 },
    { symbol: 'BRK.B', price: '$452', changePct: -0.8 },
  ]);
  assert.equal(ticker.items[0].direction, 'up');
  assert.equal(ticker.items[0].colorHex, '#10B981');
  assert.equal(ticker.items[1].direction, 'down');
  assert.equal(ticker.items[1].colorHex, '#EF4444');

  const map = buildRegionMapHighlight('india', [
    { regionCode: 'MH', label: 'Maharashtra', value: 100 },
    { regionCode: 'KA', label: 'Karnataka', value: 50 },
  ]);
  assert.equal(map.pins.length, 2);
  assert.equal(map.pins[0].intensity, 1);
  assert.equal(map.pins[1].intensity, 0.5);

  const theme = getFinanceDocumentaryTheme('warm-finance');
  assert.equal(theme.bgHex, '#0F172A');
  assert.equal(theme.accentHex, '#F59E0B');

  const icon = getFinancialSvgIcon('rupee');
  assert.ok(icon.svgMarkup.includes('<svg'));

  const badChart = checkChartReadability({
    barsCount: 8,
    labels: ['A very long unreadable category label'],
    minLabelFontPx: 11,
  });
  assert.equal(badChart.passed, false);
  assert.equal(badChart.warnings.length, 3);
});
