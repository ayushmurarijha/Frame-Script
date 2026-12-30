export interface LoglineIronyReport {
  wordCount: number;
  hasIronyContrast: boolean;
  hasStakes: boolean;
  score: number; // 0..100
  recommendation: string;
}

export type SaveTheCatGenre =
  | 'golden-fleece'
  | 'dude-with-a-problem'
  | 'whydunit'
  | 'institutionalized'
  | 'monster-in-the-house'
  | 'rites-of-passage';

export interface GenreClassification {
  genre: SaveTheCatGenre;
  corePromise: string;
}

export interface OpeningFinalMirrorReport {
  hasContrast: boolean;
  mirrorScore: number; // 0..100
  recommendation: string;
}

export interface SaveTheCatBeatReport {
  present: boolean;
  inOpeningWindow: boolean;
  valid: boolean;
  recommendation: string;
}

export interface CatalystTimingReport {
  positionPct: number;
  onBeat: boolean;
  recommendation: string;
}

const IRONY_RE = /\b(yet|but|despite|while|even though|paradox|secretly|crash|explode|hoard|lost|won)\b/i;
const STAKES_RE = /([$₹€£]\s?\d|\b\d+%|\bbillion\b|\bmillion\b|\bcrore\b|\brisk\b|\bsurvive\b|\bcollapse\b|\bfuture\b)/i;

// 1. Craft a killer 1-sentence Logline with irony, mental picture, and clear stakes
export function scoreLoglineIrony(logline: string): LoglineIronyReport {
  const clean = (logline || '').trim();
  const wordCount = clean ? clean.split(/\s+/).length : 0;
  const hasIronyContrast = IRONY_RE.test(clean);
  const hasStakes = STAKES_RE.test(clean);
  const concise = wordCount >= 10 && wordCount <= 35;

  const score = (hasIronyContrast ? 40 : 0) + (hasStakes ? 35 : 0) + (concise ? 25 : wordCount > 0 ? 10 : 0);
  return {
    wordCount,
    hasIronyContrast,
    hasStakes,
    score,
    recommendation:
      score >= 80
        ? 'Sharp logline with clear irony and stakes.'
        : 'Tighten to 10–35 words with an explicit paradox/irony and concrete stakes.',
  };
}

// 2. Classify the premise into a Save the Cat! genre template to lock audience expectations
export function classifySaveTheCatGenre(premise: string): GenreClassification {
  const text = (premise || '').toLowerCase();
  if (/\b(mystery|secret|why|hidden|hoard|investigation|clue|fraud|scam)\b/.test(text)) {
    return { genre: 'whydunit', corePromise: 'Uncover the hidden truth behind a puzzling move or event.' };
  }
  if (/\b(company|empire|cartel|board|regulator|institution|bcci|monopoly|wall street)\b/.test(text)) {
    return { genre: 'institutionalized', corePromise: 'Expose the internal incentives and tensions of a powerful group.' };
  }
  if (/\b(crash|crisis|collapse|bubble|threat|disaster|debt|bankrupt)\b/.test(text)) {
    return { genre: 'monster-in-the-house', corePromise: 'Show a looming systemic threat inside a closed arena and its cost.' };
  }
  if (/\b(journey|quest|build|road to|expansion|mission|auction|race)\b/.test(text)) {
    return { genre: 'golden-fleece', corePromise: 'Track a milestone-by-milestone quest toward a high-stakes prize.' };
  }
  if (/\b(transition|retire|succession|passing|pivot|reinvent)\b/.test(text)) {
    return { genre: 'rites-of-passage', corePromise: 'Follow an unavoidable transition into a new era.' };
  }
  return { genre: 'dude-with-a-problem', corePromise: 'Watch an ordinary or cornered subject face an extraordinary crisis.' };
}

// 3. Pair the Opening Image and Final Image as a clear before-and-after mirror
export function auditOpeningFinalImageMirror(input: {
  openingImage: string;
  finalImage: string;
  showsTransformation: boolean;
}): OpeningFinalMirrorReport {
  const open = (input.openingImage || '').trim().toLowerCase();
  const close = (input.finalImage || '').trim().toLowerCase();
  const bothDefined = open.length >= 6 && close.length >= 6;
  const distinct = bothDefined && open !== close;
  const hasContrast = distinct && input.showsTransformation;
  const mirrorScore = (bothDefined ? 30 : 0) + (distinct ? 30 : 0) + (input.showsTransformation ? 40 : 0);

  return {
    hasContrast,
    mirrorScore,
    recommendation: hasContrast
      ? 'Opening and Final Images form a crisp before-and-after bookend.'
      : 'Make the Final Image visually echo and contrast the Opening Image to prove change.',
  };
}

// 4. Plant an early "Save the Cat" empathy beat so the audience invests in the subject
export function checkSaveTheCatBeat(input: {
  hasEmpathyBeat: boolean;
  beatSceneIndex: number;
  totalScenes: number;
}): SaveTheCatBeatReport {
  const total = Math.max(1, input.totalScenes);
  const ratio = input.beatSceneIndex / total;
  const inOpeningWindow = ratio >= 0 && ratio <= 0.18;
  const valid = input.hasEmpathyBeat && inOpeningWindow;

  return {
    present: input.hasEmpathyBeat,
    inOpeningWindow,
    valid,
    recommendation: valid
      ? 'Early empathy beat hooks audience investment right away.'
      : 'Add a quick relatable human moment within the first 15–18% of the video.',
  };
}

// 5. Land the Catalyst (inciting disruption) right around the ~10% mark
export function validateCatalystTiming(
  catalystSceneIndex: number,
  totalScenes: number,
): CatalystTimingReport {
  const total = Math.max(1, totalScenes);
  const positionPct = Math.round((Math.max(0, catalystSceneIndex) / total) * 100);
  const onBeat = positionPct >= 5 && positionPct <= 18;

  return {
    positionPct,
    onBeat,
    recommendation: onBeat
      ? `Catalyst hits at ${positionPct}% — right on Blake Snyder's ~10% target.`
      : `Catalyst lands at ${positionPct}% — shift it into the 5%–18% window so setup doesn't drag.`,
  };
}
