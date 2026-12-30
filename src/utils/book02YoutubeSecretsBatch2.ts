export interface AudioFirstQualityResult {
  passesAudioGate: boolean;
  score: number; // 0..100
  warnings: string[];
}

export type SearchIntentType = 'how-to' | 'best-of' | 'review' | 'comparison' | 'non-search';

export interface SearchIntentClassification {
  intent: SearchIntentType;
  isSearchDriven: boolean;
  suggestedStructure: string;
}

export interface VocalEnergyPunchAdvice {
  recommendedBoostPct: number;
  pacingNote: string;
}

export interface PunchIntroResult {
  hook: string;
  promise: string;
  diveInLine: string;
  fullIntro: string;
  estimatedSec: number;
}

export interface BatchProductionDay {
  day: number;
  phase: 'ideation' | 'scripting' | 'filming' | 'editing';
  deliverable: string;
}

// 6. Invest in audio before cameras
export function evaluateAudioFirstQuality(input: {
  snrDb: number;
  peakDb: number;
  hasEchoOrRoomNoise: boolean;
}): AudioFirstQualityResult {
  const warnings: string[] = [];
  if (input.snrDb < 20) warnings.push(`Signal-to-noise ratio (${input.snrDb}dB) is low — move mic closer.`);
  if (input.peakDb > -1) warnings.push(`Audio peaks at ${input.peakDb}dB — risk of clipping.`);
  if (input.hasEchoOrRoomNoise) warnings.push('Room echo/noise detected — apply light noise reduction.');

  const score = Math.max(
    0,
    Math.min(100, Math.round(input.snrDb * 2.2 + (input.hasEchoOrRoomNoise ? -20 : 25) + (input.peakDb <= -1 ? 15 : -25))),
  );
  return { passesAudioGate: warnings.length === 0, score, warnings };
}

// 7. Use search-based videos ("How to," "Best," "Review") for early traction
export function classifySearchIntentFormat(titleOrQuery: string): SearchIntentClassification {
  const q = (titleOrQuery || '').trim().toLowerCase();
  if (/\b(how\s+to|kaise\s+karein|tutorial|step\s+by\s+step)\b/.test(q)) {
    return { intent: 'how-to', isSearchDriven: true, suggestedStructure: 'Outcome -> Prerequisites -> Numbered Steps -> Pitfalls' };
  }
  if (/\b(best|top\s+\d+|list)\b/.test(q)) {
    return { intent: 'best-of', isSearchDriven: true, suggestedStructure: 'Criteria -> Ranked Picks -> Who Should Buy Which' };
  }
  if (/\b(review|honest\s+take|worth\s+it)\b/.test(q)) {
    return { intent: 'review', isSearchDriven: true, suggestedStructure: 'Verdict First -> Pros -> Cons -> Alternatives' };
  }
  if (/\b(vs\.?|versus|compare|comparison)\b/.test(q)) {
    return { intent: 'comparison', isSearchDriven: true, suggestedStructure: 'Side-by-Side Table -> Use Cases -> Final Pick' };
  }
  return { intent: 'non-search', isSearchDriven: false, suggestedStructure: 'Curiosity Paradox -> Escalating Beats -> Payoff' };
}

// 8. Punch up on-camera energy by 20-30%
export function recommendVocalEnergyPunch(isTalkingHead: boolean, currentEnergyLevel: 'flat' | 'normal' | 'high'): VocalEnergyPunchAdvice {
  if (!isTalkingHead) {
    return { recommendedBoostPct: 0, pacingNote: 'Voiceover/B-roll mode — keep calm documentary cadence.' };
  }
  const recommendedBoostPct = currentEnergyLevel === 'flat' ? 30 : currentEnergyLevel === 'normal' ? 25 : 10;
  return {
    recommendedBoostPct,
    pacingNote: `Boost delivery energy by ~${recommendedBoostPct}% to offset lens flattening.`,
  };
}

// 9. Use the "Punch" intro method: fast hook, state the promise, dive straight in
export function buildPunchIntro(input: {
  hook: string;
  promise: string;
  firstStep: string;
}): PunchIntroResult {
  const hook = (input.hook || '').trim();
  const promise = (input.promise || '').trim();
  const diveInLine = (input.firstStep || '').trim();
  const fullIntro = [hook, promise, diveInLine].filter(Boolean).join(' ');
  const words = fullIntro.split(/\s+/).filter(Boolean).length;
  return {
    hook,
    promise,
    diveInLine,
    fullIntro,
    estimatedSec: Number((words / 2.7).toFixed(1)),
  };
}

// 10. Batch production tasks into separate days
export function planBatchProductionSchedule(startDay = 1): BatchProductionDay[] {
  const d = Math.max(1, Math.floor(startDay));
  return [
    { day: d, phase: 'ideation', deliverable: 'Viewer avatar check, outlier scan, 15 title drafts' },
    { day: d + 1, phase: 'scripting', deliverable: 'Punch intro, beat sheet, claim/source tags' },
    { day: d + 2, phase: 'filming', deliverable: 'Audio-first voiceover & B-roll capture' },
    { day: d + 3, phase: 'editing', deliverable: 'Timeline assembly, charts, QA gate, export' },
  ];
}
