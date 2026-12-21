import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildProjectFile,
  loadStoredScenes,
  parseProjectFile,
  projectFileName,
  saveStoredScenes,
  SCENES_STORAGE_KEY,
} from './projectStorage.ts';

const scene = (over: Record<string, unknown> = {}): any => ({
  id: 's1', narration: 'Hello world', subtitleText: 'Hello world', visualType: 'stickman',
  celebrityName: '', photoCaption: '', selectedPhotoUrl: '', photoCandidates: [],
  stickman: { action: 'explaining', prop: 'none', speechBubble: '', secondCharacter: false, mood: 'happy', label: '' },
  cameraMotion: 'static', bgTheme: 'studio-dark', duration: 4.2, audioStatus: 'ready', audioBase64: 'AAAA', ...over,
});
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

describe('scene autosave', () => {
  it('round-trips scenes without audio and resets audio status', () => {
    const st = memory();
    assert.equal(saveStoredScenes([scene()], st), true);
    assert.ok(!st.m.get(SCENES_STORAGE_KEY)!.includes('AAAA'));
    const [back] = loadStoredScenes(st);
    assert.equal(back.narration, 'Hello world');
    assert.equal(back.duration, 4.2);
    assert.equal(back.audioStatus, 'idle');
    assert.equal(back.audioBase64, undefined);
  });
  it('drops huge inline images and clears storage for empty storyboards', () => {
    const st = memory();
    saveStoredScenes([scene({ selectedPhotoUrl: 'data:image/png;base64,' + 'A'.repeat(300_000) })], st);
    assert.equal(loadStoredScenes(st)[0].selectedPhotoUrl, '');
    saveStoredScenes([], st);
    assert.equal(st.getItem(SCENES_STORAGE_KEY), null);
  });
  it('ignores corrupt storage', () => {
    const st = memory(); st.setItem(SCENES_STORAGE_KEY, '{oops');
    assert.deepEqual(loadStoredScenes(st), []);
    st.setItem(SCENES_STORAGE_KEY, JSON.stringify([{ nope: 1 }, scene()]));
    assert.equal(loadStoredScenes(st).length, 1);
  });
});

describe('project files', () => {
  it('builds and parses a project', () => {
    const file = buildProjectFile({ title: 'My Film', script: 'abc', scenes: [scene()] });
    const parsed = parseProjectFile(JSON.stringify(file));
    assert.equal(parsed.title, 'My Film');
    assert.equal(parsed.scenes.length, 1);
  });
  it('rejects bad files with readable errors', () => {
    assert.throws(() => parseProjectFile('nope'), /not valid JSON/);
    assert.throws(() => parseProjectFile('{"app":"other"}'), /not a FrameScript/);
    assert.throws(() => parseProjectFile('{"app":"framescript-studio","version":99}'), /newer version/);
  });
  it('makes safe file names', () => {
    assert.equal(projectFileName('A/B: "Test"?'), 'AB-Test.framescript.json');
    assert.equal(projectFileName('   '), 'framescript-project.framescript.json');
  });
});
