import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveMetricTrend, splitCalloutParts } from './metricText.ts';

test('callout keeps a parenthesised minus sign attached to the value', () => {
  assert.deepEqual(splitCalloutParts('$680 MILLION (-8%)'), ['$680 MILLION (-8%)']);
});

test('callout keeps a range and a negative number in one piece', () => {
  assert.deepEqual(splitCalloutParts('1996-2005'), ['1996-2005']);
  assert.deepEqual(splitCalloutParts('TV RATINGS -18.8%'), ['TV RATINGS -18.8%']);
});

test('callout still splits on its real separators', () => {
  assert.deepEqual(splitCalloutParts('1996 · JAMNAGAR'), ['1996', 'JAMNAGAR']);
  assert.deepEqual(splitCalloutParts('36 MONTHS | RECORD'), ['36 MONTHS', 'RECORD']);
  assert.deepEqual(splitCalloutParts('2G - 4G'), ['2G', '4G']);
  assert.deepEqual(splitCalloutParts('Reliance — Jio'), ['Reliance', 'Jio']);
});

test('a negative target draws a falling line', () => {
  assert.equal(resolveMetricTrend({ headline: 'TV Ratings', metricStart: '100%', metricEnd: 'TV RATINGS -18.8%' }), 'down');
});

test('fall words in the headline draw a falling line', () => {
  assert.equal(resolveMetricTrend({ headline: 'TV Ratings Fall 18.8%', metricStart: '', metricEnd: '18.8%' }), 'down');
});

test('a start larger than the end with the same unit is a fall', () => {
  assert.equal(resolveMetricTrend({ headline: 'Share', metricStart: '60%', metricEnd: '35%' }), 'down');
});

test('growth stays a rise, including year captions and positive deltas', () => {
  assert.equal(resolveMetricTrend({ headline: 'Jio subscribers', metricStart: '2016', metricEnd: '470 million' }), 'up');
  assert.equal(resolveMetricTrend({ headline: 'Connected TV reach', metricStart: '', metricEnd: '+26%' }), 'up');
  assert.equal(resolveMetricTrend({ headline: 'Revenue', metricStart: '1996', metricEnd: '2005' }), 'up');
});
