import test from 'node:test';
import assert from 'node:assert/strict';
import { buildYouTubeVideoMetadata } from './youtubeUpload.ts';

test('metadata is always a private draft by default and never "made for kids"', () => {
  const m = buildYouTubeVideoMetadata({ title: 'Ambani ka <b>Empire</b>', description: 'desc' });
  assert.equal(m.status.privacyStatus, 'private');
  assert.equal(m.status.selfDeclaredMadeForKids, false);
  assert.equal(m.snippet.title, 'Ambani ka bEmpire/b');
  assert.equal(m.snippet.categoryId, '27');
});

test('unlisted is honoured, anything else stays private', () => {
  assert.equal(buildYouTubeVideoMetadata({ title: 't', description: '', privacy: 'unlisted' }).status.privacyStatus, 'unlisted');
  assert.equal(buildYouTubeVideoMetadata({ title: 't', description: '', privacy: 'public' as never }).status.privacyStatus, 'private');
});

test('title, description and tags obey YouTube limits', () => {
  const m = buildYouTubeVideoMetadata({
    title: 'x'.repeat(300),
    description: 'नमस्ते '.repeat(2000),
    tags: ['IPL', 'ipl', 'reliance jio', '#bad,tag', ...Array.from({ length: 200 }, (_, i) => `tag number ${i}`)],
  });
  assert.equal(m.snippet.title.length, 100);
  assert.ok(new TextEncoder().encode(m.snippet.description).length <= 4900);
  assert.equal(m.snippet.tags.filter((t) => t.toLowerCase() === 'ipl').length, 1);
  assert.ok(m.snippet.tags.join('').length < 500);
  assert.ok(!m.snippet.tags.some((t) => /[#,]/.test(t)));
});

test('empty title falls back', () => {
  assert.equal(buildYouTubeVideoMetadata({ title: '   ', description: '' }).snippet.title, 'Untitled video');
});
