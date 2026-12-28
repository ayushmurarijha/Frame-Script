import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESUME_MAX_AGE_MS,
  clearResumeRecord,
  computeSceneHashes,
  fingerprintGlobals,
  fnv1a,
  loadResumeRecord,
  saveResumeRecord,
} from './renderResume.ts';

const globals = {
  width: 1920,
  height: 1080,
  fps: 24,
  quality: 'balanced',
  subtitles: { font: 'Inter' },
  narrator: { enabled: false },
  audioSettings: { voiceVolume: 1 },
  voiceDurations: [3.2, 4.1],
  musicSeconds: 20,
};
const scenes = [
  { id: 'a', narration: 'One', duration: 3, photoCandidates: [{ x: 1 }], audioStatus: 'idle' },
  { id: 'b', narration: 'Two', duration: 4 },
  { id: 'c', narration: 'Three', duration: 2 },
];

test('hash is stable and ignores editor-only fields', () => {
  const g = fingerprintGlobals(globals);
  const base = computeSceneHashes(scenes, g);
  const noisy = computeSceneHashes(
    scenes.map((s) => ({ ...s, id: 'other-' + s.id, audioStatus: 'ready', photoCandidates: [] })),
    g,
  );
  assert.deepEqual(base, noisy);
  assert.equal(new Set(base).size, 3);
});

test('editing one scene invalidates it and its neighbours only', () => {
  const g = fingerprintGlobals(globals);
  const before = computeSceneHashes(scenes, g);
  const after = computeSceneHashes(scenes.map((s, i) => (i === 1 ? { ...s, narration: 'Two edited' } : s)), g);
  assert.notEqual(before[0], after[0]); // cross-fade neighbour
  assert.notEqual(before[1], after[1]);
  assert.notEqual(before[2], after[2]);
  const far = [...scenes, { id: 'd', narration: 'Four', duration: 2 }, { id: 'e', narration: 'Five', duration: 2 }];
  const farEdited = far.map((s, i) => (i === 4 ? { ...s, narration: 'Five edited' } : s));
  const bFar = computeSceneHashes(far, g);
  const aFar = computeSceneHashes(farEdited, g);
  assert.equal(bFar[0], aFar[0]);
  assert.equal(bFar[1], aFar[1]);
  assert.equal(bFar[2], aFar[2]);
});

test('global render settings invalidate every scene', () => {
  const a = computeSceneHashes(scenes, fingerprintGlobals(globals));
  const b = computeSceneHashes(scenes, fingerprintGlobals({ ...globals, fps: 30 }));
  const c = computeSceneHashes(scenes, fingerprintGlobals({ ...globals, voiceDurations: [3.2, 4.2] }));
  a.forEach((h, i) => {
    assert.notEqual(h, b[i]);
    assert.notEqual(h, c[i]);
  });
});

test('fnv1a is deterministic', () => {
  assert.equal(fnv1a('hello'), fnv1a('hello'));
  assert.notEqual(fnv1a('hello'), fnv1a('hellp'));
  assert.equal(fnv1a('x').length, 16);
});

test('resume record round-trips and expires', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  saveResumeRecord({ jobId: 'job_abc12345', projectFingerprint: 'fp', savedAt: 1000 }, storage);
  assert.equal(loadResumeRecord(2000, storage)?.jobId, 'job_abc12345');
  assert.equal(loadResumeRecord(1000 + RESUME_MAX_AGE_MS + 1, storage), null);
  clearResumeRecord(storage);
  assert.equal(loadResumeRecord(2000, storage), null);
});
