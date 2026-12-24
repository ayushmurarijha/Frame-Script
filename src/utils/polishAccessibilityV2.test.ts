import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChartPalette,
  formatCanvasResolutionBadge,
  formatUndoRedoToast,
  QUICK_START_TEMPLATES,
  getExportMilestoneAnnouncement,
  resetStudioLocalStorage,
  STUDIO_CHANGELOG,
} from './polishAccessibilityV2.ts';

test('colorblind palettes, resolution badge, and undo/redo toast formatting work', () => {
  const okabe = getChartPalette('okabe-ito');
  assert.equal(okabe.length, 6);
  assert.equal(okabe[0], '#E69F00');

  assert.equal(formatCanvasResolutionBadge('16:9', '1080p'), '1920×1080');
  assert.equal(formatCanvasResolutionBadge('9:16', '1080p'), '608×1080');
  assert.equal(formatCanvasResolutionBadge('16:9', '2160p'), '3840×2160');

  assert.equal(formatUndoRedoToast('undo', 'Split Scene 4'), 'Undid: Split Scene 4');
  assert.equal(formatUndoRedoToast('redo', 'Delete Scene 2'), 'Redid: Delete Scene 2');
});

test('quick-start templates, export milestones, reset safeguard, and changelog work', () => {
  assert.equal(QUICK_START_TEMPLATES.length, 3);
  assert.equal(getExportMilestoneAnnouncement(10), null);
  assert.equal(getExportMilestoneAnnouncement(50), 'Export 50 percent complete.');
  assert.equal(getExportMilestoneAnnouncement(100, true), 'Export complete. Your MP4 video is ready.');

  const store = new Map<string, string>([
    ['framescript_ui_mode', 'pro'],
    ['framescript_accent_theme_v1', 'emerald'],
    ['other_app_key', 'keep'],
  ]);
  const mockStorage = {
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const removed = resetStudioLocalStorage(mockStorage);
  assert.equal(removed, 2);
  assert.equal(store.has('other_app_key'), true);

  assert.ok(STUDIO_CHANGELOG.length >= 4);
  assert.equal(STUDIO_CHANGELOG[0].version, 'v31');
});
