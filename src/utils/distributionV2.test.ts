import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYouTubeDraftPayload,
  validateYouTubeChapters,
  validateAndPruneSeoTags,
  computeReelsCoverCropGuides,
  computeEndScreenDimAlpha,
  renderDescriptionTemplate,
  DEFAULT_DESCRIPTION_TEMPLATE,
  convertScriptToNewsletterMarkdown,
  buildPodcastMp3FfmpegArgs,
  LAUNCH_DAY_CHECKLIST,
} from './distributionV2.ts';
import type { SceneItem } from '../types/video';

test('validateYouTubeChapters enforces 00:00 start, >=3 chapters, and >=10s gaps', () => {
  const good = validateYouTubeChapters('00:00 Intro\n00:25 Strategy\n01:10 Payoff');
  assert.equal(good.valid, true);
  assert.equal(good.chapterCount, 3);

  const bad = validateYouTubeChapters('00:05 Late Start\n00:10 Too Short');
  assert.equal(bad.valid, false);
  assert.ok(bad.issues.length >= 2);
});

test('validateAndPruneSeoTags enforces 500-char limit and YouTube draft payload defaults unlisted', () => {
  const longTags = Array.from({ length: 40 }, (_, i) => `business-case-study-tag-${i}`);
  const res = validateAndPruneSeoTags(longTags, 120);
  assert.equal(res.overLimit, true);
  assert.ok(res.prunedTags.join(', ').length <= 120);
  assert.ok(res.droppedCount > 0);

  const payload = buildYouTubeDraftPayload({ title: 'IPL Business', description: 'Breakdown', tags: ['ipl', 'business'] });
  assert.equal(payload.status.privacyStatus, 'unlisted');
  assert.equal(payload.snippet.tags.length, 2);
});

test('Reels crop guides, end-screen dim, description template, newsletter, podcast args & checklist work', () => {
  const guides = computeReelsCoverCropGuides(1080, 1920);
  assert.equal(guides.square1x1.w, 1080);
  assert.equal(guides.portrait4x5.w, 1080);

  assert.equal(computeEndScreenDimAlpha(10, 60), 0);
  assert.ok(computeEndScreenDimAlpha(52, 60) > 0.2);

  const desc = renderDescriptionTemplate(DEFAULT_DESCRIPTION_TEMPLATE, {
    title: 'Jio Strategy',
    chapters: '00:00 Intro',
    credits: 'Reuters',
    socialLinks: '@ayush',
  });
  assert.ok(desc.includes('Jio Strategy') && desc.includes('Reuters'));

  const md = convertScriptToNewsletterMarkdown('Jio', [
    { id: '1', narration: 'Jio disrupted telecom.', photoCaption: 'The Launch', calloutStat: '₹0 Voice' },
  ] as unknown as SceneItem[]);
  assert.ok(md.includes('# Jio') && md.includes('## Key Takeaways'));

  const mp3Args = buildPodcastMp3FfmpegArgs({ inputAudioPath: 'in.wav', outputMp3Path: 'ep1.mp3', title: 'EP 1' });
  assert.ok(mp3Args.includes('libmp3lame') && mp3Args.includes('128k'));
  assert.ok(LAUNCH_DAY_CHECKLIST.length >= 6);
});
