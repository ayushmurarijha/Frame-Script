import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSessionTimeChain,
  stripTraditionalOutro,
  buildNextVideoQuestionBridge,
  createVideoCycleTracker,
  advanceVideoCycleStage,
  auditMobileThumbnailNoise,
} from './book01YoutubeFormulaBatch2.ts';

test('Book 1 Batch 2 (Learnings 6-10): session time, outro stripper, next-video bridge, 4-stage cycle, and mobile thumb audit work', () => {
  const session = evaluateSessionTimeChain({
    avgViewDurationSec: 240,
    endScreenClickRatePct: 15,
    nextVideoAvgViewDurationSec: 300,
  });
  assert.equal(session.expectedSessionSec, 285);
  assert.equal(session.tier, 'binge-engine');

  const outro = stripTraditionalOutro('Aur yahi asli reason tha. Thanks for watching, like share and subscribe!');
  assert.equal(outro.hadTraditionalOutro, true);
  assert.equal(outro.cleanedOutro, 'Aur yahi asli reason tha.');

  const bridge = buildNextVideoQuestionBridge({
    currentTopic: 'IPL valuation',
    nextVideoTitle: 'JioStar Merger',
    nextVideoCoreQuestion: 'kya JioStar monopoly 2028 auction ko badal degi',
  });
  assert.equal(bridge.hasQuestionMark, true);
  assert.ok(bridge.bridgeText.includes('JioStar Merger'));

  const t0 = createVideoCycleTracker('IPL Paradox');
  assert.equal(advanceVideoCycleStage(t0, false).advanced, false);
  const t1 = advanceVideoCycleStage(t0, true);
  assert.equal(t1.advanced, true);
  assert.equal(t1.tracker.currentStage, 'packaging');

  const noisy = auditMobileThumbnailNoise({
    elementCount: 6,
    minSourceFontPx: 40,
    sourceCanvasWidthPx: 1280,
    mobileDisplayWidthPx: 320,
  });
  assert.equal(noisy.mobileReadable, false);
  assert.equal(noisy.scaledFontPx, 10);
  assert.equal(noisy.warnings.length, 2);
});
