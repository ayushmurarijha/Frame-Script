import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeZoomedCardWidthPx,
  deleteSceneWithRippleMode,
  filterUnlockedSceneIds,
  cloneStyledScene,
  pushAutosaveSnapshot,
  loadAutosaveSnapshots,
  isDroppedAudioFile,
  KEYBOARD_SHORTCUTS,
  WORKSPACE_ACCENT_THEMES,
} from './timelineUxV2.ts';
import type { SceneItem } from '../types/video';

test('timeline zoom clamps 50%-300%', () => {
  assert.equal(computeZoomedCardWidthPx(50, 200), 100);
  assert.equal(computeZoomedCardWidthPx(300, 200), 600);
  assert.equal(computeZoomedCardWidthPx(999, 200), 600);
});

test('ripple delete removes scene while non-ripple leaves music beat gap, and locked scenes are protected', () => {
  const scenes = [
    { id: '1', narration: 'A', duration: 3, locked: true },
    { id: '2', narration: 'B', duration: 3, locked: false },
  ] as unknown as SceneItem[];

  // Locked scene cannot be deleted
  assert.equal(deleteSceneWithRippleMode(scenes, '1', true, () => 'g').length, 2);

  // Ripple delete removes scene 2
  assert.equal(deleteSceneWithRippleMode(scenes, '2', true, () => 'g').length, 1);

  // Non-ripple delete replaces scene 2 with a music beat gap
  const nonRipple = deleteSceneWithRippleMode(scenes, '2', false, () => 'gap-1');
  assert.equal(nonRipple.length, 2);
  assert.equal(nonRipple[1].id, 'gap-1');
  assert.equal(nonRipple[1].narration, '');

  const unlocked = filterUnlockedSceneIds(scenes, new Set(['1', '2']));
  assert.deepEqual(Array.from(unlocked), ['2']);
});

test('cloneStyledScene, autosave history cap (10), audio file detection, shortcuts & themes work', () => {
  const cloned = cloneStyledScene(
    { id: 's1', locked: true, stickman: { action: 'explaining' }, photoCandidates: ['a'] } as unknown as SceneItem,
    's2',
  );
  assert.equal(cloned.id, 's2');
  assert.equal(cloned.locked, false);

  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  for (let i = 0; i < 12; i++) {
    pushAutosaveSnapshot({ title: `V${i}`, sceneCount: 1, script: 'hi', scenes: [] }, mockStorage);
  }
  assert.equal(loadAutosaveSnapshots(mockStorage).length, 10);

  assert.equal(isDroppedAudioFile({ type: 'audio/mpeg', name: 'vo.mp3' }), true);
  assert.equal(isDroppedAudioFile({ type: '', name: 'take1.wav' }), true);
  assert.equal(isDroppedAudioFile({ type: 'image/png', name: 'pic.png' }), false);
  assert.ok(KEYBOARD_SHORTCUTS.length >= 6);
  assert.ok(WORKSPACE_ACCENT_THEMES.emerald.hex.startsWith('#'));
});
