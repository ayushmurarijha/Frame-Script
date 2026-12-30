import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditChannelBannerValue,
  buildChannelTrailerOutline,
  orderHomepagePlaylists,
  addIdeaBankEntry,
  filterIdeaBankByStatus,
  evaluateSustainableCadence,
} from './book02YoutubeSecretsBatch4.ts';

test('Book 2 Batch 4 (Learnings 16-20): banner audit, trailer outline, playlist order, idea bank, and cadence work', () => {
  const banner = auditChannelBannerValue('Hinglish business case studies — new video every Friday');
  assert.equal(banner.score, 100);

  const trailer = buildChannelTrailerOutline({
    channelName: 'FrameScript Lab',
    promise: 'valuations move against headlines',
    starterVideoTitle: 'IPL $20.6B Paradox',
  });
  assert.ok(trailer.estimatedSec <= trailer.targetMaxSec);

  const ordered = orderHomepagePlaylists([
    { id: 'p3', title: 'Archive', role: 'deep-dive', videoCount: 20 },
    { id: 'p1', title: 'Start Here', role: 'start-here', videoCount: 3 },
  ]);
  assert.equal(ordered[0].id, 'p1');

  const bank = addIdeaBankEntry([], { id: 'i1', prompt: 'Why did 13F filings drop?', source: 'comment' });
  assert.equal(filterIdeaBankByStatus(bank, 'raw').length, 1);

  const cadence = evaluateSustainableCadence(4, false);
  assert.equal(cadence.burnoutRisk, 'low');
});
