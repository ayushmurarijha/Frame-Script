import test from 'node:test';
import assert from 'node:assert/strict';
import { isOfflineFallbackStatus, offlineTtsAvailable, wavDurationSec } from './localOfflineTts.ts';

function makeWav(seconds: number, rate = 24000): Buffer {
  const dataBytes = Math.round(seconds * rate * 2);
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

test('wav duration is read from the header', () => {
  assert.equal(wavDurationSec(makeWav(2.5)), 2.5);
  assert.equal(wavDurationSec(Buffer.from('not a wav file at all, definitely not')), 0);
});

test('wav with an extra chunk before data is still parsed', () => {
  const wav = makeWav(1);
  const extra = Buffer.alloc(8 + 4);
  extra.write('LIST', 0);
  extra.writeUInt32LE(4, 4);
  const withExtra = Buffer.concat([wav.subarray(0, 36), extra, wav.subarray(36)]);
  assert.equal(wavDurationSec(withExtra), 1);
});

test('fallback only on cloud failures and only if an engine exists', () => {
  assert.ok(isOfflineFallbackStatus(429));
  assert.ok(isOfflineFallbackStatus(503));
  assert.ok(!isOfflineFallbackStatus(400));
  assert.equal(offlineTtsAvailable([{ id: 'piper', available: false, binaryPath: null, note: '' }]), false);
  assert.equal(offlineTtsAvailable([{ id: 'piper', available: true, binaryPath: '/x', note: '' }]), true);
});
