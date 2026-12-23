import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFE_ZONES_FRACTION,
  THUMB_H,
  THUMB_W,
  checkThumbnailText,
  dataUrlBytes,
  encodeJpegUnder,
  intersects,
  layoutHeadline,
  pickBigNumber,
  zoneToPixels,
} from './thumbnailRules.ts';

test('headline layout stays clear of the duration badge and progress bar', () => {
  for (const text of ['IPL KA SACH', '30 BILLION GAMBLE', 'Ambani ka 30 billion dollar ka jua', 'X']) {
    const { box, fontPx, lines } = layoutHeadline(text);
    assert.ok(lines.length >= 1 && lines.length <= 3);
    assert.ok(fontPx >= 36 && fontPx <= 170);
    for (const zone of Object.values(SAFE_ZONES_FRACTION)) {
      assert.equal(intersects(box, zoneToPixels(zone)), false, text);
    }
    assert.ok(box.x + box.w <= THUMB_W * 0.62);
    assert.ok(box.y + box.h <= THUMB_H * 0.84);
  }
});

test('jpeg encoder lowers quality until under the size limit', () => {
  const fake = (q: number) => 'data:image/jpeg;base64,' + 'A'.repeat(Math.round(q * 4000));
  const r = encodeJpegUnder(fake, 2500);
  assert.ok(r.bytes <= 2500);
  assert.ok(r.quality < 0.95);
  assert.equal(dataUrlBytes('data:image/jpeg;base64,QUJD'), 3);
});

test('headline check catches promises the script never makes', () => {
  const script = 'Mukesh Ambani ne 30 billion dollar ka daav lagaya. Reliance Jio aur green energy par.';
  assert.equal(checkThumbnailText('30 BILLION GAMBLE', script)[0].severity, 'bad'); // gamble not spoken
  const ok = checkThumbnailText('30 BILLION DAAV', script);
  assert.equal(ok[0].severity, 'good');
  assert.ok(checkThumbnailText('Ambani ka bada daav 30 billion dollar', script).some((c) => /4 se kam/.test(c.message)));
  assert.ok(checkThumbnailText('99 BILLION DAAV', script).some((c) => c.severity === 'bad'));
  assert.equal(checkThumbnailText('', script)[0].severity, 'warn');
});

test('big number extraction', () => {
  assert.equal(pickBigNumber('no digits', '$30 billion bet'), '$30 BILLION');
  assert.equal(pickBigNumber(undefined, ''), '');
});
