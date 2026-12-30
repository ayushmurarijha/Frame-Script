export interface RepetitionValidationResult {
  hasRepetition: boolean;
  repeatedNumbers: string[];
  repeatedKeywords: string[];
  severity: 'ok' | 'error';
  message: string;
}

export interface MobileTitleMeterResult {
  length: number;
  limit: number;
  status: 'green' | 'yellow' | 'red';
  mobilePreview: string;
  overflowChars: number;
}

export interface FaceFirstCheckResult {
  passed: boolean;
  severity: 'ok' | 'warning';
  message: string;
}

export interface ThumbnailWordGuardResult {
  wordCount: number;
  maxRecommended: number;
  passed: boolean;
  severity: 'ok' | 'warning';
  message: string;
}

export interface FaceCutoutEnhancePreset {
  id: 'documentary-punch' | 'high-contrast-amber' | 'clean-editorial';
  cssFilter: string;
  rimLightColor: string;
  rimLightBlurPx: number;
  edgeFeatherPx: number;
  vignetteStrength: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'how', 'why', 'what',
  'kya', 'kyun', 'kaise', 'mein', 'par', 'bhi', 'hai', 'hain', 'aur', 'ka', 'ki', 'ke',
]);

function extractNormalizedNumbers(text: string): string[] {
  const matches = text.match(/\d+(?:[.,]\d+)?/g) || [];
  return Array.from(new Set(matches.map((m) => m.replace(/,/g, ''))));
}

function extractSignificantWords(text: string): string[] {
  const words = (text.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOPWORDS.has(w));
  return Array.from(new Set(words));
}

// 11. Title-Thumbnail Zero-Repetition Validator
export function validateTitleThumbnailRepetition(
  title: string,
  thumbnailText: string,
): RepetitionValidationResult {
  const tNums = extractNormalizedNumbers(title);
  const thNums = new Set(extractNormalizedNumbers(thumbnailText));
  const repeatedNumbers = tNums.filter((n) => thNums.has(n));

  const tWords = extractSignificantWords(title);
  const thWords = new Set(extractSignificantWords(thumbnailText));
  const repeatedKeywords = tWords.filter((w) => thWords.has(w));

  const hasRepetition = repeatedNumbers.length > 0 || repeatedKeywords.length > 0;
  return {
    hasRepetition,
    repeatedNumbers,
    repeatedKeywords,
    severity: hasRepetition ? 'error' : 'ok',
    message: hasRepetition
      ? `Repetition detected (${[...repeatedNumbers, ...repeatedKeywords].join(', ')}). Keep Title and Thumbnail complementary.`
      : 'Zero repetition between Title and Thumbnail.',
  };
}

// 12. 50-Character Mobile Hinglish Title Meter
export function evaluateMobileTitleLength(title: string, limit = 50): MobileTitleMeterResult {
  const trimmed = (title || '').trim();
  const length = trimmed.length;
  const status: MobileTitleMeterResult['status'] =
    length <= Math.max(1, limit - 5) ? 'green' : length <= limit ? 'yellow' : 'red';
  const overflowChars = Math.max(0, length - limit);
  const mobilePreview = length > limit ? `${trimmed.slice(0, limit - 1)}…` : trimmed;
  return { length, limit, status, mobilePreview, overflowChars };
}

// 13. Face-First Thumbnail Checker
export function checkFaceFirstThumbnail(input: {
  hasRecognizableFace: boolean;
  isChartOrVectorOnly?: boolean;
}): FaceFirstCheckResult {
  if (!input.hasRecognizableFace || input.isChartOrVectorOnly) {
    return {
      passed: false,
      severity: 'warning',
      message: 'No recognizable human face detected. Face-first thumbnails typically outperform chart-only thumbnails in Browse.',
    };
  }
  return {
    passed: true,
    severity: 'ok',
    message: 'Recognizable human face confirmed.',
  };
}

// 14. 1-2 Bold Words Thumbnail Guard
export function checkThumbnailWordCount(thumbnailText: string, maxRecommended = 2): ThumbnailWordGuardResult {
  const tokens = (thumbnailText || '').trim().split(/\s+/).filter(Boolean);
  const wordCount = tokens.length;
  const passed = wordCount <= maxRecommended;
  return {
    wordCount,
    maxRecommended,
    passed,
    severity: passed ? 'ok' : 'warning',
    message: passed
      ? `Clean thumbnail text (${wordCount}/${maxRecommended} words).`
      : `Thumbnail text has ${wordCount} words. Trim to 1-${maxRecommended} bold words for mobile clarity.`,
  };
}

// 15. Auto Face-Cutout & High-Contrast Enhancer
export function buildFaceCutoutEnhancePreset(
  preset: FaceCutoutEnhancePreset['id'] = 'documentary-punch',
): FaceCutoutEnhancePreset {
  if (preset === 'high-contrast-amber') {
    return {
      id: preset,
      cssFilter: 'contrast(1.22) brightness(1.04) saturate(1.12)',
      rimLightColor: '#F59E0B',
      rimLightBlurPx: 18,
      edgeFeatherPx: 2,
      vignetteStrength: 0.45,
    };
  }
  if (preset === 'clean-editorial') {
    return {
      id: preset,
      cssFilter: 'contrast(1.12) brightness(1.02) saturate(1.05)',
      rimLightColor: '#E2E8F0',
      rimLightBlurPx: 12,
      edgeFeatherPx: 1.5,
      vignetteStrength: 0.25,
    };
  }
  return {
    id: 'documentary-punch',
    cssFilter: 'contrast(1.18) brightness(1.03) saturate(1.08)',
    rimLightColor: '#FBBF24',
    rimLightBlurPx: 16,
    edgeFeatherPx: 2,
    vignetteStrength: 0.38,
  };
}
