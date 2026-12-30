import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditMoralArgumentDebate,
  auditSymbolWebResonance,
  auditArenaBoundaryClarity,
  scoreDriveAndAttackEscalation,
  validateApparentDefeatPivot,
} from './book05AnatomyOfStoryBatch3.ts';

test('Book 5 Batch 3 (Learnings 11-15): moral argument, symbol web, arena boundary, drive/attack, and apparent defeat work', () => {
  const moral = auditMoralArgumentDebate({
    protagonistMoralStance: 'Protect long-term solvency over hype',
    opponentMoralStance: 'Maximize short-term growth at any cost',
    testedByRealChoice: true,
  });
  assert.equal(moral.strongArgument, true);
  assert.equal(moral.score, 100);

  const symbols = auditSymbolWebResonance([
    { symbol: 'Empty stadium', tiesToTheme: true, evolvesAcrossArc: true },
    { symbol: 'Random skyscraper', tiesToTheme: false, evolvesAcrossArc: false },
  ]);
  assert.deepEqual(symbols.resonantSymbols, ['Empty stadium']);
  assert.deepEqual(symbols.weakSymbols, ['Random skyscraper']);
  assert.equal(symbols.resonancePct, 50);

  const arena = auditArenaBoundaryClarity({
    arenaName: '2023–2028 IPL Media Rights Cycle',
    hasClearTimeOrScopeLimit: true,
    preventsSprawl: true,
  });
  assert.equal(arena.bounded, true);
  assert.equal(arena.score, 100);

  const drive = scoreDriveAndAttackEscalation([
    { moveBy: 'protagonist', escalatesStakes: true },
    { moveBy: 'opponent', escalatesStakes: true },
    { moveBy: 'protagonist', escalatesStakes: true },
  ]);
  assert.equal(drive.contested, true);
  assert.equal(drive.escalationPct, 100);

  const defeat = validateApparentDefeatPivot({
    defeatSceneIndex: 7,
    totalScenes: 10,
    forcesNewStrategy: true,
  });
  assert.equal(defeat.valid, true);
  assert.equal(defeat.positionPct, 70);
});
