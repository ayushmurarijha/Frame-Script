import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSubscriberPoolHealth,
  matchVideoLengthToStoryWeight,
  compareDraftToCompetitorThumbnails,
  auditFocalSeparation,
  validateSingleVariableChange,
  recordSingleVariableExperiment,
} from './book01YoutubeFormulaBatch9.ts';

test('Book 1 Batch 9 (Learnings 41-45): sub health, story weight, competitor thumb, focal separation, and single-variable log work', () => {
  const pool = evaluateSubscriberPoolHealth(120, 10_000);
  assert.equal(pool.hasDeadSubDrag, true);

  const weight = matchVideoLengthToStoryWeight(1450, 1200);
  assert.equal(weight.verdict, 'padded-risk');

  const cmp = compareDraftToCompetitorThumbnails(
    { contrastRatio: 9.5, focalClarityPct: 92, wordCount: 2 },
    [{ contrastRatio: 4.5, focalClarityPct: 70, wordCount: 4 }],
  );
  assert.equal(cmp.status, 'ahead');

  const sep = auditFocalSeparation({
    hasExpressiveFace: true,
    subjectBrightnessPct: 82,
    backgroundBrightnessPct: 35,
    edgeRimContrastPct: 60,
  });
  assert.equal(sep.separated, true);

  assert.equal(validateSingleVariableChange(['thumbnail', 'title']).valid, false);
  const log = recordSingleVariableExperiment([], {
    id: 'exp-1',
    variable: 'thumbnail',
    fromValue: 'chart-only',
    toValue: 'kohli-20.6b',
  });
  assert.equal(log.length, 1);
});
