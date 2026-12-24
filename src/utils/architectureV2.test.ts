import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateIpcSavePayload,
  buildDiagnosticsBundle,
  packPortableProjectBundle,
  unpackPortableProjectBundle,
} from './architectureV2.ts';
import type { SceneItem } from '../types/video';

test('validateIpcSavePayload blocks path traversal and allows safe filenames', () => {
  assert.equal(validateIpcSavePayload({ defaultName: 'my-video.mp4' }).valid, true);
  assert.equal(validateIpcSavePayload({ defaultName: '../secret.txt' }).valid, false);
  assert.equal(validateIpcSavePayload({ defaultName: '/etc/passwd' }).valid, false);
  assert.equal(validateIpcSavePayload(null).valid, false);
});

test('buildDiagnosticsBundle summarizes project and logs', () => {
  const diag = buildDiagnosticsBundle({
    scenes: [{ id: '1', audioBase64: 'AAA' }, { id: '2' }] as unknown as SceneItem[],
    recentLogs: ['init', 'done'],
  });
  assert.equal(diag.sceneCount, 2);
  assert.equal(diag.voicedCount, 1);
  assert.equal(diag.recentLogs.length, 2);
});

test('packPortableProjectBundle and unpackPortableProjectBundle round-trip cleanly', () => {
  const raw = packPortableProjectBundle('IPL Case Study', 'Script text', [
    { id: 's1', narration: 'Line 1', duration: 4 },
  ] as unknown as SceneItem[]);
  const unpacked = unpackPortableProjectBundle(raw);
  assert.equal(unpacked.format, 'framescript-portable-v1');
  assert.equal(unpacked.title, 'IPL Case Study');
  assert.equal(unpacked.scenes.length, 1);
});
