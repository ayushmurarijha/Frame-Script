import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTopShortClips,
  generatePinnedComments,
  generateCommunityPoll,
  analyzeTitleCtr,
  buildAttributionCreditsBlock,
  repurposeScriptToSocial,
  createStoreZipBytes,
} from './distributionTools.ts';
import type { SceneItem } from '../types/video';

const mk = (id: string, narration: string, duration = 12): SceneItem =>
  ({
    id,
    narration,
    subtitleText: narration,
    duration,
    visualType: 'cinematic',
    selectedPhotoUrl: `https://example.com/${id}.jpg`,
    photoCandidates: [{ url: `https://example.com/${id}.jpg`, proxyUrl: `https://example.com/${id}.jpg`, title: `Photo ${id}`, credit: `Pexels · Author ${id}` }],
  }) as unknown as SceneItem;

test('extractTopShortClips extracts non-overlapping 30-50s clips', () => {
  const scenes = Array.from({ length: 12 }, (_, i) => mk(`s${i}`, `Why did this $30 billion bet work in step ${i}?`, 12));
  const clips = extractTopShortClips(scenes, 3);
  assert.equal(clips.length, 3);
  assert.ok(clips[0].durationSec >= 25 && clips[0].durationSec <= 54);
});

test('analyzeTitleCtr scores length, numbers, and curiosity gap', () => {
  const strong = analyzeTitleCtr('The $30B Bet That Built Ambani Empire');
  assert.equal(strong.verdict, 'Strong');
  assert.ok(strong.score >= 80);

  const tooLong = analyzeTitleCtr('A very long descriptive title about corporate finance that goes well over seventy characters without a hook');
  assert.ok(tooLong.score < strong.score);
});

test('pinned comments, community poll, attribution credits, and social repurposer work', () => {
  const comments = generatePinnedComments('IPL Valuation', 'The $20B league.');
  assert.equal(comments.length, 3);

  const poll = generateCommunityPoll('Jio vs Airtel', 'Telecom clash');
  assert.equal(poll.options.length, 4);

  const credits = buildAttributionCreditsBlock([mk('1', 'Test')]);
  assert.ok(credits.includes('Pexels · Author 1'));

  const social = repurposeScriptToSocial('Maggi Comeback', 'First line here. Second line here. Third line here. Fourth line here.');
  assert.ok(social.xThread.length >= 2);
  assert.ok(social.linkedInCarousel.length >= 2);
});

test('createStoreZipBytes produces a valid PKZIP archive header', () => {
  const bytes = createStoreZipBytes([
    { name: 'a.txt', data: new Uint8Array([65, 66, 67]) },
    { name: 'b.txt', data: new Uint8Array([68, 69]) },
  ]);
  assert.equal(bytes[0], 0x50); // 'P'
  assert.equal(bytes[1], 0x4b); // 'K'
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
});
