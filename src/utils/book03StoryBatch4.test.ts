import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProtagonistDesire,
  auditAntagonisticForces,
  scoreCrisisDilemma,
  linkSetupsAndPayoffs,
  detectSubtextLayer,
} from './book03StoryBatch4.ts';

test('Book 3 Batch 4 (Learnings 16-20): desire, antagonism, crisis dilemma, setup/payoff, and subtext work', () => {
  const desire = evaluateProtagonistDesire({
    protagonist: 'BCCI',
    consciousGoal: 'Lock in a $6B media rights cycle',
    deeperNeed: 'Protect long-term viewer trust',
  });
  assert.equal(desire.clearDesire, true);
  assert.equal(desire.hasInnerNeedTension, true);
  assert.ok(desire.clarityScore >= 80);

  const ant = auditAntagonisticForces({
    protagonistPower: 8,
    antagonistPower: 8,
    forceLayers: ['personal', 'extra-personal'],
  });
  assert.equal(ant.verdict, 'worthy-opposition');
  assert.equal(ant.layerCount, 2);

  const crisis = scoreCrisisDilemma({
    optionA: 'Take short-term ad cash',
    optionB: 'Protect viewer trust',
    dilemmaType: 'irreconcilable-goods',
  });
  assert.equal(crisis.isTrueCrisis, true);
  assert.ok(crisis.tensionScore >= 90);

  const payoffs = linkSetupsAndPayoffs(
    [
      { id: 'p1', keyword: 'debt', sceneIndex: 0 },
      { id: 'p2', keyword: 'merger', sceneIndex: 1 },
    ],
    [
      'Hidden debt grew silently.',
      'Merger talks started in Mumbai.',
      'That debt forced a fire sale.',
    ],
  );
  assert.deepEqual(payoffs.resolvedIds, ['p1']);
  assert.deepEqual(payoffs.danglingIds, ['p2']);
  assert.equal(payoffs.payoffRatePct, 50);

  const subtext = detectSubtextLayer({
    surfaceLine: 'We remain fully committed to our broadcast partners.',
    hiddenIntent: 'They are quietly preparing to cut exclusivity.',
  });
  assert.equal(subtext.hasSubtext, true);
  assert.equal(subtext.onTheNose, false);
});
