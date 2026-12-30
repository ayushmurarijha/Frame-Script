import test from 'node:test';
import assert from 'node:assert/strict';
import {
  optimizeDescriptionTopTwoLines,
  buildStrategicPinnedComment,
  auditCohesiveChannelBranding,
  reframeToSecondPersonYou,
  buildBulletOutlineScript,
} from './book02YoutubeSecretsBatch6.ts';

test('Book 2 Batch 6 (Learnings 26-30): desc top-2, pinned comment, branding audit, you-reframe, and bullet outline work', () => {
  const desc = optimizeDescriptionTopTwoLines(
    '',
    'Why IPL valuations climbed despite TV rating pressure.',
    'https://youtube.com/watch?v=example',
  );
  assert.equal(desc.optimized, true);

  const pin = buildStrategicPinnedComment({ mode: 'debate', questionOrAngle: 'media rights vs stadium gates' });
  assert.equal(pin.mode, 'debate');

  const brand = auditCohesiveChannelBranding([
    { font: 'Inter', accentHex: '#F59E0B', vibe: 'documentary' },
    { font: 'Inter', accentHex: '#F59E0B', vibe: 'documentary' },
  ]);
  assert.equal(brand.consistent, true);

  const reframe = reframeToSecondPersonYou('Hey guys, what do you guys think about this?');
  assert.equal(reframe.replacementsCount, 2);
  assert.ok(!reframe.rewrittenText.toLowerCase().includes('hey guys'));

  const bullets = buildBulletOutlineScript('IPL media rights hit record highs. Viewers shifted to mobile apps.');
  assert.equal(bullets.length, 2);
});
