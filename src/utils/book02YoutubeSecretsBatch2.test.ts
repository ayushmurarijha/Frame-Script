import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAudioFirstQuality,
  classifySearchIntentFormat,
  recommendVocalEnergyPunch,
  buildPunchIntro,
  planBatchProductionSchedule,
} from './book02YoutubeSecretsBatch2.ts';

test('Book 2 Batch 2 (Learnings 6-10): audio gate, search intent, vocal punch, punch intro, and batch schedule work', () => {
  const audio = evaluateAudioFirstQuality({ snrDb: 28, peakDb: -3, hasEchoOrRoomNoise: false });
  assert.equal(audio.passesAudioGate, true);

  const intent = classifySearchIntentFormat('How to value IPL franchises');
  assert.equal(intent.intent, 'how-to');
  assert.equal(intent.isSearchDriven, true);

  const punch = recommendVocalEnergyPunch(true, 'normal');
  assert.equal(punch.recommendedBoostPct, 25);

  const intro = buildPunchIntro({
    hook: 'IPL ratings fell 18.8%.',
    promise: 'Here is why valuations still hit $20.6B.',
    firstStep: 'Look at the media-rights auction.',
  });
  assert.ok(intro.fullIntro.includes('media-rights'));

  const schedule = planBatchProductionSchedule(1);
  assert.equal(schedule.length, 4);
  assert.equal(schedule[3].phase, 'editing');
});
