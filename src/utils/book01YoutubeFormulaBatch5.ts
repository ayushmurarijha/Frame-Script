export interface PackagingSwapRecommendation {
  shouldSwap: boolean;
  reason: string;
  priority: 'high' | 'medium' | 'none';
}

export interface TitleDraftCandidate {
  id: number;
  angle: 'curiosity' | 'paradox' | 'number' | 'contrarian' | 'question' | 'stakes';
  title: string;
  charLength: number;
}

export interface FrontLoadedKeywordAudit {
  passed: boolean;
  frontWindow: string;
  matchedKeywords: string[];
  mobileTruncated: boolean;
  recommendation: string;
}

export type EmotionalTriggerType = 'curiosity' | 'awe' | 'surprise' | 'fomo' | 'humor';

export interface EmotionalTriggerScore {
  score: number; // 0..100
  detectedTriggers: EmotionalTriggerType[];
  isDry: boolean;
}

export interface RepeatableFormatSummary {
  formatKey: string;
  count: number;
  avgCtrPct: number;
  isRepeatable: boolean;
}

const TRIGGER_PATTERNS: Record<EmotionalTriggerType, RegExp> = {
  curiosity: /\b(secret|hidden|why|how|kyun|kaise|revelation|truth|inside)\b/i,
  awe: /\b(billion|trillion|empire|monumental|largest|historic|record|insane)\b/i,
  surprise: /\b(paradox|shocking|twist|unexpected|wait|plot|backfired|irony)\b/i,
  fomo: /\b(before|deadline|missing|leaving|last chance|2026|2028|now)\b/i,
  humor: /\b(meme|roast|awkward|oops|funny|comedy|joke)\b/i,
};

// 21. Swap weak packaging after launch if retention is high but CTR is low
export function recommendPackagingSwap(input: {
  ctrPct: number;
  avgPctViewed: number;
  hoursSincePublish: number;
  ctrBenchmarkPct?: number;
  retentionBenchmarkPct?: number;
}): PackagingSwapRecommendation {
  const ctrBench = input.ctrBenchmarkPct ?? 4.0;
  const retBench = input.retentionBenchmarkPct ?? 42;

  if (input.hoursSincePublish < 6) {
    return {
      shouldSwap: false,
      reason: 'Too early to judge — allow initial core-viewer testing pool to stabilize.',
      priority: 'none',
    };
  }
  if (input.ctrPct < ctrBench && input.avgPctViewed >= retBench) {
    return {
      shouldSwap: true,
      reason: `High retention (${input.avgPctViewed.toFixed(0)}%) with low CTR (${input.ctrPct.toFixed(1)}%) — swap title/thumbnail immediately.`,
      priority: 'high',
    };
  }
  if (input.ctrPct < ctrBench * 0.85) {
    return {
      shouldSwap: true,
      reason: `CTR (${input.ctrPct.toFixed(1)}%) trails benchmark — test a sharper curiosity angle.`,
      priority: 'medium',
    };
  }
  return {
    shouldSwap: false,
    reason: 'Packaging performance is on track; keep monitoring.',
    priority: 'none',
  };
}

// 22. Write 10-20 title drafts per video
export function generateTitleDrafts(input: {
  topic: string;
  metric?: string;
  targetCount?: number;
}): TitleDraftCandidate[] {
  const topic = (input.topic || 'Case Study').trim();
  const metric = (input.metric || '$20.6B').trim();
  const count = Math.min(20, Math.max(10, input.targetCount ?? 15));

  const templates: Array<{ angle: TitleDraftCandidate['angle']; make: () => string }> = [
    { angle: 'paradox', make: () => `${topic}: Loss Ke Baad Bhi ${metric} Kyun?` },
    { angle: 'number', make: () => `The ${metric} ${topic} Machine Explained` },
    { angle: 'curiosity', make: () => `What Nobody Tells You About ${topic}` },
    { angle: 'contrarian', make: () => `Why ${topic} Is Not What You Think` },
    { angle: 'question', make: () => `Can ${topic} Survive Its Own ${metric} Hype?` },
    { angle: 'stakes', make: () => `How ${topic} Risks ${metric} Before 2028` },
    { angle: 'paradox', make: () => `${metric} Inside ${topic} — Zero Fluff Breakdown` },
    { angle: 'number', make: () => `3 Hidden Levers Behind ${topic} (${metric})` },
    { angle: 'curiosity', make: () => `The Quiet Shift Reshaping ${topic}` },
    { angle: 'contrarian', make: () => `Stop Reading ${topic} Headlines — Watch This` },
    { angle: 'question', make: () => `Is ${topic} Actually Worth ${metric}?` },
    { angle: 'stakes', make: () => `Before You Bet on ${topic}, Check ${metric}` },
    { angle: 'paradox', make: () => `Smaller Crowds, Bigger Checks: ${topic}` },
    { angle: 'number', make: () => `${topic}: ${metric} In Plain Hinglish` },
    { angle: 'curiosity', make: () => `Inside the ${topic} Money Loop` },
    { angle: 'contrarian', make: () => `Why Everyone Misread ${topic}` },
    { angle: 'question', make: () => `Who Really Keeps ${topic}'s ${metric}?` },
    { angle: 'stakes', make: () => `The ${topic} Trap Catching Investors` },
    { angle: 'paradox', make: () => `How ${topic} Prints Cash Without Profits` },
    { angle: 'number', make: () => `${metric} Reality Check: ${topic}` },
  ];

  return templates.slice(0, count).map((tpl, idx) => {
    const title = tpl.make().trim();
    return {
      id: idx + 1,
      angle: tpl.angle,
      title,
      charLength: title.length,
    };
  });
}

// 23. Front-load key words in titles so mobile truncation doesn't hide the hook
export function auditFrontLoadedKeywords(
  title: string,
  keywords: string[],
  mobileCutoffChars = 35,
): FrontLoadedKeywordAudit {
  const cleanTitle = (title || '').trim();
  const frontWindow = cleanTitle.slice(0, mobileCutoffChars);
  const frontLower = frontWindow.toLowerCase();
  const cleanKw = Array.from(new Set((keywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean)));
  const matchedKeywords = cleanKw.filter((k) => frontLower.includes(k));
  const mobileTruncated = cleanTitle.length > 50;
  const passed = cleanKw.length === 0 ? cleanTitle.length <= 60 : matchedKeywords.length >= 1;

  return {
    passed,
    frontWindow,
    matchedKeywords,
    mobileTruncated,
    recommendation: passed
      ? 'Key hook/entity is front-loaded for mobile feeds.'
      : `Move a core keyword (${cleanKw.slice(0, 2).join(', ')}) into the first ${mobileCutoffChars} characters.`,
  };
}

// 24. Leverage emotional triggers over dry facts
export function scoreTitleEmotionalTriggers(title: string): EmotionalTriggerScore {
  const text = (title || '').trim();
  const detectedTriggers: EmotionalTriggerType[] = [];
  (Object.keys(TRIGGER_PATTERNS) as EmotionalTriggerType[]).forEach((key) => {
    if (TRIGGER_PATTERNS[key].test(text)) {
      detectedTriggers.push(key);
    }
  });
  const hasNumber = /[$₹€£]?\d/.test(text);
  const score = Math.min(100, detectedTriggers.length * 30 + (hasNumber ? 15 : 0));
  return {
    score,
    detectedTriggers,
    isDry: detectedTriggers.length === 0,
  };
}

// 25. Build repeatable video formats that train viewers to click automatically
export function detectRepeatableFormats(
  uploads: Array<{ formatKey: string; ctrPct: number }>,
  minOccurrences = 3,
): RepeatableFormatSummary[] {
  const grouped = new Map<string, number[]>();
  for (const u of uploads || []) {
    const key = (u.formatKey || 'general').trim().toLowerCase();
    const arr = grouped.get(key) || [];
    arr.push(u.ctrPct);
    grouped.set(key, arr);
  }

  return Array.from(grouped.entries())
    .map(([formatKey, ctrs]) => {
      const avgCtrPct = Number((ctrs.reduce((a, b) => a + b, 0) / ctrs.length).toFixed(2));
      return {
        formatKey,
        count: ctrs.length,
        avgCtrPct,
        isRepeatable: ctrs.length >= minOccurrences && avgCtrPct >= 4.0,
      };
    })
    .sort((a, b) => b.count - a.count || b.avgCtrPct - a.avgCtrPct);
}
