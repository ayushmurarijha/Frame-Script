import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSidechainDuckingControls,
  buildSidechainFilterString,
  evaluateLoudnessReadout,
  buildDeClickAndDeEsserChain,
  computeJlCutOverlap,
  resolveTtsProviderFallback,
} from './ttsAudioBatch10.ts';

test('Batch 10 (46-50): ducking sliders, -14 LUFS meter, de-clicker, J/L-cut handles, and offline TTS fallback work', () => {
  const duck = normalizeSidechainDuckingControls({ duckingDb: -30, recoveryMs: 420 });
  assert.equal(duck.duckingDb, -22);
  assert.ok(buildSidechainFilterString(duck).includes('release=420'));

  assert.equal(evaluateLoudnessReadout(-14.2, -1.2).status, 'broadcast-ready');
  assert.equal(evaluateLoudnessReadout(-14.0, -0.3).status, 'peak-warning');
  assert.equal(evaluateLoudnessReadout(-19.0, -2.0).status, 'too-quiet');

  const clean = buildDeClickAndDeEsserChain({ enabled: true, deEsserStrength: 0.6, edgeFadeMs: 20 });
  assert.ok(clean.filterChain.includes('adeclick'));
  assert.ok(clean.filterChain.includes('deesser=i=0.6'));

  const jl = computeJlCutOverlap({ clipStartSec: 10, clipDurationSec: 5, jCutLeadSec: 0.5, lCutTrailSec: 0.4 });
  assert.equal(jl.audioStartSec, 9.5);
  assert.equal(jl.audioEndSec, 15.4);
  assert.equal(jl.inDocumentaryRange, true);

  const fallback = resolveTtsProviderFallback({
    cloudQuotaExhausted: true,
    offlineFallbackEnabled: false,
    preferredLocalEngine: 'piper',
  });
  assert.equal(fallback.activeProvider, 'offline');
  assert.equal(fallback.engine, 'piper');
});
