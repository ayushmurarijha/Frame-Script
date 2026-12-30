export interface ClaritySceneLike {
  id: string;
  narration?: string;
  hasOnScreenSourceChip?: boolean;
  sourceLabel?: string;
  sourceUrl?: string;
  claimType?: 'fact' | 'estimate' | 'opinion';
}

export interface MultiNumberAlert {
  sceneIndex: number;
  sceneId: string;
  figures: string[];
  suggestion: string;
}

export interface VerbalSourceTrimResult {
  sceneId: string;
  hasRedundantVerbalSource: boolean;
  matchedPhrases: string[];
  trimmedNarration: string;
}

export interface OpinionBadgeSpec {
  visible: boolean;
  label: string;
  bgHex: string;
  textHex: string;
  borderHex: string;
  position: 'bottom-left' | 'top-right';
}

export interface CurrencyNormalizeResult {
  normalizedScript: string;
  replacementsCount: number;
}

export interface SourceVaultCompilation {
  entries: Array<{ sceneIndex: number; label: string; url: string }>;
  youtubeDescriptionBlock: string;
}

const FIGURE_RE =
  /(?:[$₹€£]\s*\d[\d,.]*(?:\s*(?:trillion|billion|million|crore|lakh|cr|b|m)\b)?|\b\d[\d,.]*\s*%|\b\d[\d,.]*\s*(?:percent|crore|lakh|billion|million|trillion)\b)/gi;

const VERBAL_SOURCE_RE =
  /(?:\b(?:according\s+to|as\s+per|reported\s+by)\s+[A-Z][A-Za-z0-9&.\s]{1,24}[,:\s]*|\b[A-Z][A-Za-z0-9&.\s]{1,22}\s+ke\s+(?:mutabik|anusar|hisaab\s+se)[,:\s]*)/gi;

// 31. One-Number-Per-Scene Alert
export function detectMultiNumberScenes(scenes: ClaritySceneLike[]): MultiNumberAlert[] {
  const alerts: MultiNumberAlert[] = [];
  scenes.forEach((sc, idx) => {
    const matches = (sc.narration || '').match(FIGURE_RE) || [];
    const unique = Array.from(new Set(matches.map((m) => m.trim())));
    if (unique.length >= 2) {
      alerts.push({
        sceneIndex: idx,
        sceneId: sc.id,
        figures: unique,
        suggestion: `Scene ${idx + 1} has ${unique.length} competing figures (${unique.join(', ')}). Split into separate scenes.`,
      });
    }
  });
  return alerts;
}

// 32. Redundant Verbal Source Trimmer
export function detectAndTrimRedundantVerbalSources(scene: ClaritySceneLike): VerbalSourceTrimResult {
  const raw = (scene.narration || '').trim();
  const chipEnabled = Boolean(scene.hasOnScreenSourceChip || (scene.sourceLabel || '').trim());
  if (!chipEnabled || !raw) {
    return { sceneId: scene.id, hasRedundantVerbalSource: false, matchedPhrases: [], trimmedNarration: raw };
  }
  const matchedPhrases = (raw.match(VERBAL_SOURCE_RE) || []).map((m) => m.trim());
  if (matchedPhrases.length === 0) {
    return { sceneId: scene.id, hasRedundantVerbalSource: false, matchedPhrases: [], trimmedNarration: raw };
  }
  const cleaned = raw.replace(VERBAL_SOURCE_RE, '').replace(/\s{2,}/g, ' ').trim();
  const trimmedNarration = cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : raw;
  return {
    sceneId: scene.id,
    hasRedundantVerbalSource: true,
    matchedPhrases,
    trimmedNarration,
  };
}

// 33. "Meri Raay / Opinion" Visual Badge
export function buildOpinionVisualBadge(
  claimType: ClaritySceneLike['claimType'],
  customLabel = 'MERI RAAY · OPINION',
): OpinionBadgeSpec {
  const visible = claimType === 'opinion';
  return {
    visible,
    label: customLabel.trim() || 'MERI RAAY · OPINION',
    bgHex: '#4C1D95',
    textHex: '#F5F3FF',
    borderHex: '#A78BFA',
    position: 'bottom-left',
  };
}

// 34. Currency & Unit Consistency Normalizer
export function normalizeCurrencyAndUnits(script: string): CurrencyNormalizeResult {
  let replacementsCount = 0;
  let out = script || '';

  out = out.replace(/\b(?:Rs\.?|INR)\s*(\d[\d,.]*)\s*(?:crores?|cr\.?)\b/gi, (_, num: string) => {
    replacementsCount++;
    return `₹${num} Cr`;
  });
  out = out.replace(/(?:\bUSD\s*|\$)\s*(\d[\d,.]*)\s*(?:billions?|bn)\b/gi, (_, num: string) => {
    replacementsCount++;
    return `$${num}B`;
  });
  out = out.replace(/\b(\d[\d,.]*)\s*percent\b/gi, (_, num: string) => {
    replacementsCount++;
    return `${num}%`;
  });

  return { normalizedScript: out, replacementsCount };
}

// 35. Per-Scene Source URL Vault
export function compileSceneSourceUrlVault(scenes: ClaritySceneLike[]): SourceVaultCompilation {
  const seenUrls = new Set<string>();
  const entries: SourceVaultCompilation['entries'] = [];

  scenes.forEach((sc, idx) => {
    const url = (sc.sourceUrl || '').trim();
    if (!/^https?:\/\/\S+$/i.test(url)) return;
    if (seenUrls.has(url)) return;
    seenUrls.add(url);
    entries.push({
      sceneIndex: idx,
      label: (sc.sourceLabel || `Scene ${idx + 1} Source`).trim(),
      url,
    });
  });

  const youtubeDescriptionBlock =
    entries.length === 0
      ? ''
      : ['Sources:', ...entries.map((e) => `- ${e.label}: ${e.url}`)].join('\n');

  return { entries, youtubeDescriptionBlock };
}
