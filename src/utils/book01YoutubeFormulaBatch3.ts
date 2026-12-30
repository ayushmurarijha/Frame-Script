export interface ThreeElementThumbAudit {
  passed: boolean;
  totalElements: number;
  warnings: string[];
}

export interface TitleThumbComplementResult {
  complementary: boolean;
  repeatedTokens: string[];
  overlapPct: number;
  message: string;
}

export interface CuriosityPayoffAudit {
  hasCuriosityGap: boolean;
  promisePaidOff: boolean;
  matchedPayoffTerms: string[];
  verdict: 'curiosity-gap-delivered' | 'clickbait-risk' | 'weak-curiosity';
}

export interface ViewerAvatarInput {
  name?: string;
  ageRange?: string;
  fears?: string[];
  ambitions?: string[];
  vocabulary?: string[];
  favoriteChannels?: string[];
}

export interface ViewerAvatarProfile {
  name: string;
  ageRange: string;
  fears: string[];
  ambitions: string[];
  vocabulary: string[];
  favoriteChannels: string[];
  completenessPct: number;
  isComplete: boolean;
}

export interface TrafficMixEvaluation {
  browseSuggestedPct: number;
  searchPct: number;
  scaleTier: 'high-scale' | 'balanced' | 'search-heavy';
  recommendation: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'why', 'how', 'what', 'when',
  'your', 'into', 'over', 'after', 'about', 'will', 'have', 'been', 'are',
  'hai', 'hain', 'kaise', 'kyun', 'kya', 'mein', 'par', 'aur', 'bhi', 'se', 'ko', 'ka', 'ki', 'ke',
]);

const CURIOSITY_GAP_RE = /(?:\?|\b(?:why|how|secret|hidden|paradox|truth|mistake|kyun|kaise|phir\s+bhi|baad\s+bhi)\b|[$₹€£]\s*\d)/i;

// 11. Use the 3-element thumbnail limit
export function auditThreeElementThumbnailLimit(input: {
  focalSubjectCount: number;
  contrastRatio: number;
  textWordCount: number;
  extraOverlayCount?: number;
}): ThreeElementThumbAudit {
  const warnings: string[] = [];
  const textSlot = input.textWordCount > 0 ? 1 : 0;
  const totalElements = Math.max(0, input.focalSubjectCount) + textSlot + Math.max(0, input.extraOverlayCount ?? 0);

  if (input.focalSubjectCount !== 1) {
    warnings.push(`Use exactly 1 focal subject (found ${input.focalSubjectCount}).`);
  }
  if (input.contrastRatio < 4.5) {
    warnings.push(`Contrast ratio ${input.contrastRatio.toFixed(1)} is below 4.5 — separate subject from background.`);
  }
  if (input.textWordCount > 3) {
    warnings.push(`Thumbnail has ${input.textWordCount} words — keep to 0–3 bold words.`);
  }
  if (totalElements > 3) {
    warnings.push(`Total elements (${totalElements}) exceed the 3-element thumbnail limit.`);
  }

  return { passed: warnings.length === 0, totalElements, warnings };
}

// 12. Complement, never repeat, the title in thumbnail text
export function checkTitleThumbnailComplementarity(
  title: string,
  thumbnailText: string,
): TitleThumbComplementResult {
  const tokenize = (s: string) =>
    Array.from(
      new Set(
        (s || '')
          .toLowerCase()
          .replace(/[^a-z0-9$₹%.\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !STOPWORDS.has(w)),
      ),
    );

  const titleTokens = new Set(tokenize(title));
  const thumbTokens = tokenize(thumbnailText);
  if (thumbTokens.length === 0) {
    return {
      complementary: true,
      repeatedTokens: [],
      overlapPct: 0,
      message: 'Zero-text thumbnail complements the title cleanly.',
    };
  }

  const repeatedTokens = thumbTokens.filter((t) => titleTokens.has(t));
  const overlapPct = Math.round((repeatedTokens.length / thumbTokens.length) * 100);
  const complementary = repeatedTokens.length === 0;

  return {
    complementary,
    repeatedTokens,
    overlapPct,
    message: complementary
      ? 'Thumbnail text complements the title without repetition.'
      : `Avoid repeating title tokens in thumbnail: ${repeatedTokens.join(', ')}.`,
  };
}

// 13. Create a curiosity gap, not clickbait — always pay off the promise
export function auditCuriosityGapVsClickbait(input: {
  title: string;
  promiseKeywords: string[];
  scriptBodyAndEnding: string;
}): CuriosityPayoffAudit {
  const hasCuriosityGap = CURIOSITY_GAP_RE.test(input.title || '');
  const bodyLower = (input.scriptBodyAndEnding || '').toLowerCase();
  const cleanKeywords = Array.from(
    new Set((input.promiseKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean)),
  );
  const matchedPayoffTerms = cleanKeywords.filter((kw) => bodyLower.includes(kw));
  const promisePaidOff =
    cleanKeywords.length === 0 ? bodyLower.trim().length > 20 : matchedPayoffTerms.length >= Math.ceil(cleanKeywords.length * 0.5);

  let verdict: CuriosityPayoffAudit['verdict'] = 'curiosity-gap-delivered';
  if (!promisePaidOff) {
    verdict = 'clickbait-risk';
  } else if (!hasCuriosityGap) {
    verdict = 'weak-curiosity';
  }

  return { hasCuriosityGap, promisePaidOff, matchedPayoffTerms, verdict };
}

// 14. Build a detailed viewer avatar
export function buildViewerAvatarProfile(input: ViewerAvatarInput): ViewerAvatarProfile {
  const cleanList = (arr?: string[]) =>
    Array.from(new Set((arr || []).map((x) => x.trim()).filter(Boolean)));

  const name = (input.name || 'Core Viewer').trim();
  const ageRange = (input.ageRange || '').trim();
  const fears = cleanList(input.fears);
  const ambitions = cleanList(input.ambitions);
  const vocabulary = cleanList(input.vocabulary);
  const favoriteChannels = cleanList(input.favoriteChannels);

  const checks = [
    ageRange.length > 0,
    fears.length > 0,
    ambitions.length > 0,
    vocabulary.length > 0,
    favoriteChannels.length > 0,
  ];
  const completenessPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  return {
    name,
    ageRange,
    fears,
    ambitions,
    vocabulary,
    favoriteChannels,
    completenessPct,
    isComplete: completenessPct === 100,
  };
}

// 15. Prioritize Browse and Suggested traffic
export function evaluateBrowseSuggestedTrafficMix(input: {
  browsePct: number;
  suggestedPct: number;
  searchPct: number;
}): TrafficMixEvaluation {
  const browseSuggestedPct = Number(
    Math.min(100, Math.max(0, input.browsePct) + Math.max(0, input.suggestedPct)).toFixed(1),
  );
  const searchPct = Number(Math.max(0, input.searchPct).toFixed(1));

  let scaleTier: TrafficMixEvaluation['scaleTier'] = 'balanced';
  let recommendation = 'Healthy mix — keep testing broader curiosity packaging to expand Browse.';
  if (browseSuggestedPct >= 65) {
    scaleTier = 'high-scale';
    recommendation = 'Strong Browse + Suggested dominance — this format has high breakout scale.';
  } else if (searchPct > browseSuggestedPct) {
    scaleTier = 'search-heavy';
    recommendation = 'Traffic is Search-heavy — shift titles/thumbnails toward curiosity hooks for Browse/Suggested scale.';
  }

  return { browseSuggestedPct, searchPct, scaleTier, recommendation };
}
