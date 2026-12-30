export interface AudienceMindsetResult {
  rewrittenText: string;
  replacementsCount: number;
  isAudienceFirst: boolean;
}

export interface ViewerPullFitResult {
  overlapScore: number; // 0..100
  matchedTopics: string[];
  verdict: 'strong-pull' | 'moderate-pull' | 'weak-pull';
  recommendation: string;
}

export interface PackageGateInput {
  workingTitle?: string;
  thumbnailConcept?: string;
  corePromise?: string;
}

export interface PackageGateResult {
  unlockedForProduction: boolean;
  missingFields: Array<'workingTitle' | 'thumbnailConcept' | 'corePromise'>;
  message: string;
}

export interface CtrAvdDiagnosis {
  ctrPct: number;
  avdPct: number;
  bottleneck: 'scale-ready' | 'packaging-ctr' | 'retention-avd' | 'both';
  action: string;
}

export interface ClickConfirmation5sResult {
  confirmed: boolean;
  matchedTerms: string[];
  openingSnippet: string;
  message: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'why', 'how', 'what', 'when',
  'your', 'into', 'over', 'after', 'about', 'will', 'have', 'been', 'are',
  'hai', 'hain', 'kaise', 'kyun', 'kya', 'mein', 'par', 'aur', 'bhi', 'se', 'ko', 'ka', 'ki', 'ke',
]);

// 1. Replace "algorithm" with "audience"
export function rewriteAlgorithmToAudienceMindset(text: string): AudienceMindsetResult {
  let replacementsCount = 0;
  const rewrittenText = (text || '').replace(
    /\b(?:the\s+)?(?:youtube\s+)?(?:algorithm|algo)\b/gi,
    () => {
      replacementsCount++;
      return 'the audience';
    },
  );
  return {
    rewrittenText: rewrittenText.replace(/\s{2,}/g, ' ').trim(),
    replacementsCount,
    isAudienceFirst: replacementsCount === 0,
  };
}

// 2. YouTube pulls videos based on watch history
export function scoreViewerPullFit(
  conceptKeywords: string[],
  viewerWatchHistoryTopics: string[],
): ViewerPullFitResult {
  const conceptSet = Array.from(
    new Set((conceptKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean)),
  );
  const historySet = new Set(
    (viewerWatchHistoryTopics || []).map((t) => t.trim().toLowerCase()).filter(Boolean),
  );

  if (conceptSet.length === 0 || historySet.size === 0) {
    return {
      overlapScore: 0,
      matchedTopics: [],
      verdict: 'weak-pull',
      recommendation: 'Add concrete viewer watch-history topics to validate audience pull.',
    };
  }

  const matchedTopics = conceptSet.filter((k) => historySet.has(k));
  const overlapScore = Math.round((matchedTopics.length / conceptSet.length) * 100);
  const verdict: ViewerPullFitResult['verdict'] =
    overlapScore >= 60 ? 'strong-pull' : overlapScore >= 30 ? 'moderate-pull' : 'weak-pull';

  const recommendation =
    verdict === 'strong-pull'
      ? 'Strong watch-history alignment — YouTube can reliably pull this for your target viewers.'
      : verdict === 'moderate-pull'
        ? 'Moderate alignment — bridge the hook to a familiar topic your viewers already watch.'
        : 'Weak watch-history overlap — reframe the angle around proven viewer interests before producing.';

  return { overlapScore, matchedTopics, verdict, recommendation };
}

// 3. Package before you produce
export function evaluatePackageBeforeProduceGate(input: PackageGateInput): PackageGateResult {
  const missingFields: PackageGateResult['missingFields'] = [];
  if (!(input.workingTitle || '').trim() || (input.workingTitle || '').trim().length < 5) {
    missingFields.push('workingTitle');
  }
  if (!(input.thumbnailConcept || '').trim() || (input.thumbnailConcept || '').trim().length < 3) {
    missingFields.push('thumbnailConcept');
  }
  if (!(input.corePromise || '').trim() || (input.corePromise || '').trim().length < 8) {
    missingFields.push('corePromise');
  }

  const unlockedForProduction = missingFields.length === 0;
  return {
    unlockedForProduction,
    missingFields,
    message: unlockedForProduction
      ? 'Packaging locked — ready to script and produce.'
      : `Lock packaging before producing. Missing: ${missingFields.join(', ')}.`,
  };
}

// 4. Master the two core levers: CTR + AVD
export function diagnoseCtrAvdLevers(input: {
  ctrPct: number;
  avdPct: number;
  ctrTargetPct?: number;
  avdTargetPct?: number;
}): CtrAvdDiagnosis {
  const ctrTarget = input.ctrTargetPct ?? 4.5;
  const avdTarget = input.avdTargetPct ?? 40;
  const ctrOk = input.ctrPct >= ctrTarget;
  const avdOk = input.avdPct >= avdTarget;

  let bottleneck: CtrAvdDiagnosis['bottleneck'] = 'scale-ready';
  let action = 'Both CTR and AVD are healthy — double down on this format and topic.';

  if (!ctrOk && !avdOk) {
    bottleneck = 'both';
    action = 'Fix packaging (title/thumbnail) first, then tighten the first 30s hook and pacing.';
  } else if (!ctrOk && avdOk) {
    bottleneck = 'packaging-ctr';
    action = 'Retention is strong — swap the title/thumbnail to unlock wider Browse distribution.';
  } else if (ctrOk && !avdOk) {
    bottleneck = 'retention-avd';
    action = 'Clicks are strong — inspect early drop-offs and tighten story pacing/stakes.';
  }

  return {
    ctrPct: Number(input.ctrPct.toFixed(2)),
    avdPct: Number(input.avdPct.toFixed(1)),
    bottleneck,
    action,
  };
}

// 5. Confirm the click in the first 5 seconds
export function verifyFirst5SecondsClickConfirmation(input: {
  title: string;
  thumbnailText?: string;
  openingNarration: string;
  wordsPerSec?: number;
}): ClickConfirmation5sResult {
  const wps = Math.max(1.5, input.wordsPerSec ?? 2.6);
  const maxWords5s = Math.ceil(wps * 5);
  const openingWords = (input.openingNarration || '').trim().split(/\s+/).filter(Boolean);
  const openingSnippet = openingWords.slice(0, maxWords5s).join(' ');
  const openingLower = openingSnippet.toLowerCase();

  const packagingTokens = `${input.title || ''} ${input.thumbnailText || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9$₹%.\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

  const uniquePackaging = Array.from(new Set(packagingTokens));
  const matchedTerms = uniquePackaging.filter((term) => openingLower.includes(term));
  const confirmed = matchedTerms.length >= 1;

  return {
    confirmed,
    matchedTerms,
    openingSnippet,
    message: confirmed
      ? `Click confirmed in first 5s (matched: ${matchedTerms.slice(0, 3).join(', ')}).`
      : 'First 5 seconds do not echo the title/thumbnail promise — confirm the click immediately.',
  };
}
