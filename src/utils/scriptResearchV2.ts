import type { SceneItem } from '../types/video';
import { splitSentences } from './sentences.ts';

export interface UncitedClaim {
  sentenceIndex: number;
  sentence: string;
  matchedFigures: string[];
}

export interface SpokenClarityReport {
  score: number; // 0..100 (higher = more conversational)
  gradeLabel: 'Conversational' | 'Clear Explainer' | 'Dense / Textbook';
  avgWordsPerSentence: number;
  longSentenceCount: number;
  tip: string;
}

export interface HookVariant {
  id: 'question' | 'stat' | 'cold-open';
  label: string;
  text: string;
  estimatedSec: number;
}

export interface JargonMatch {
  term: string;
  hinglishExplanation: string;
  replacementHint: string;
}

export interface TargetPacingReport {
  targetMinutes: number;
  targetWords: number;
  actualWords: number;
  deltaWords: number; // positive = over target, negative = under target
  status: 'On Target' | 'Too Long' | 'Too Short';
  acts: Array<{ actLabel: string; actualWords: number; targetWords: number; deltaWords: number }>;
}

export interface SeriesFramingTemplate {
  id: string;
  name: string;
  intro: string;
  outro: string;
}

export interface StressMarkerSync {
  cleanedScript: string;
  markers: Array<{ raw: string; key: string; phonetic: string }>;
  pronunciationPatch: Record<string, string>;
}

export interface ScriptDiffItem {
  sceneIndex: number;
  sceneId: string;
  status: 'unchanged' | 'modified' | 'new';
  previousText: string;
  currentText: string;
  needsRevoice: boolean;
}

// 1. Fact-Check Claim Highlighter
const CLAIM_FIGURE_RE =
  /(?:[$₹€£]\s?\d[\d,.]*(?:\s?(?:billion|million|crore|lakh|k|m|b))?|\b\d+(?:\.\d+)?%|\b(?:19|20)\d{2}\b|\b\d[\d,.]*\s?(?:billion|million|crore|lakh|thousand)\b)/gi;
const CITATION_HINT_RE =
  /(?:\[source[:\s][^\]]+\]|\(source[:\s][^)]+\)|\baccording to\b|\breport(?:ed)? by\b|\bdata from\b|\bper\s+[A-Z][a-z]+|\bSEC\b|\bRBI\b|\bSEBI\b|\bBloomberg\b|\bReuters\b|\bMint\b|\bET\b)/i;

export function findUncitedFactClaims(script: string): UncitedClaim[] {
  const sentences = splitSentences(script || '');
  const uncited: UncitedClaim[] = [];
  sentences.forEach((sentence, idx) => {
    const matches = sentence.match(CLAIM_FIGURE_RE);
    if (!matches || matches.length === 0) return;
    if (CITATION_HINT_RE.test(sentence)) return;
    uncited.push({
      sentenceIndex: idx,
      sentence: sentence.trim(),
      matchedFigures: Array.from(new Set(matches.map((m) => m.trim()))),
    });
  });
  return uncited;
}

// 2. Reading-Grade / Spoken Clarity Meter
export function computeSpokenClarityScore(script: string): SpokenClarityReport {
  const sentences = splitSentences(script || '');
  if (sentences.length === 0) {
    return {
      score: 100,
      gradeLabel: 'Conversational',
      avgWordsPerSentence: 0,
      longSentenceCount: 0,
      tip: 'Paste a script to measure spoken clarity.',
    };
  }
  const wordCounts = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  const avg = Number((totalWords / sentences.length).toFixed(1));
  const longSentenceCount = wordCounts.filter((w) => w >= 24).length;

  // Penalize overly long sentences & heavy multi-syllable words
  const allWords = (script || '').split(/\s+/).filter(Boolean);
  const complexWords = allWords.filter((w) => w.replace(/[^a-zA-Z]/g, '').length >= 11).length;
  const complexRatio = complexWords / Math.max(1, allWords.length);

  let score = 96;
  if (avg > 18) score -= (avg - 18) * 2.4;
  score -= longSentenceCount * 3.5;
  score -= complexRatio * 90;
  score = Math.max(15, Math.min(100, Math.round(score)));

  const gradeLabel: SpokenClarityReport['gradeLabel'] =
    score >= 78 ? 'Conversational' : score >= 58 ? 'Clear Explainer' : 'Dense / Textbook';
  const tip =
    gradeLabel === 'Conversational'
      ? 'Great spoken rhythm — easy to narrate in one breath.'
      : gradeLabel === 'Clear Explainer'
        ? `Trim ${longSentenceCount} long sentence(s) under 18 words for punchier delivery.`
        : 'Sounds dense like an article. Break long sentences into short Hinglish/English beats.';

  return { score, gradeLabel, avgWordsPerSentence: avg, longSentenceCount, tip };
}

// 3. Hook A/B Variant Generator
export function generateHookAbVariants(title: string, script: string): HookVariant[] {
  const cleanTitle = (title || 'this story').trim();
  const figures = (script || '').match(CLAIM_FIGURE_RE) || [];
  const topFig = figures[0] || 'billions';
  const firstSentence = splitSentences(script || '')[0] || `Most people completely missed what really happened with ${cleanTitle}.`;

  return [
    {
      id: 'question',
      label: 'A · Curiosity Question',
      text: `Have you ever wondered how ${cleanTitle} pulled off something everyone called impossible — with ${topFig} on the line? Let's break down the real strategy in 60 seconds.`,
      estimatedSec: 12,
    },
    {
      id: 'stat',
      label: 'B · Shocking Stat Lead',
      text: `${topFig}. That's the number nobody talks about when they look at ${cleanTitle}. And once you see why, the entire business model makes instant sense.`,
      estimatedSec: 11,
    },
    {
      id: 'cold-open',
      label: 'C · Cold Open Story',
      text: `${firstSentence} What happened next changed the entire industry — and here is the exact turning point.`,
      estimatedSec: 13,
    },
  ];
}

// 4. Sponsor / Ad-Read Slot Inserter
export function createSponsorSlotScene(
  brandName: string,
  durationSec: 30 | 60,
  makeId: () => string,
): SceneItem {
  const brand = (brandName || 'Our Sponsor').trim();
  const narration =
    durationSec === 30
      ? `Quick pause — today's breakdown is supported by ${brand}. If you want to save hours every week, check out the link in the description and use our code for an exclusive discount. Now let's get right back to the story.`
      : `Before we jump into the final twist, a quick word from today's partner, ${brand}. Whether you're building a business or leveling up your daily workflow, ${brand} gives you the tools to move faster without the usual friction. Tap the link in the description or pinned comment to try it free today. Now, back to the breakdown.`;

  return {
    id: makeId(),
    narration,
    subtitleText: `Sponsored by ${brand} — link in description.`,
    visualType: 'stat-card',
    celebrityName: '',
    brollQuery: `${brand} modern workspace`,
    photoCaption: `Partner · ${brand}`,
    selectedPhotoUrl: '',
    photoCandidates: [],
    stickman: {
      action: 'pointing',
      prop: 'megaphone',
      speechBubble: `Try ${brand}`,
      secondCharacter: false,
      mood: 'happy',
      label: 'SPONSOR',
    },
    cameraMotion: 'zoom-in',
    bgTheme: 'studio-dark',
    cinematicMood: 'teal-amber',
    calloutStat: `PARTNER: ${brand.toUpperCase()}`,
    transition: 'film-dissolve',
    duration: durationSec,
    audioStatus: 'idle',
    isSponsorSlot: true,
    excludeFromChapters: true,
  };
}

// 5. Markdown / Notion Script Importer
export function importMarkdownScript(markdown: string): {
  title: string | null;
  normalizedScript: string;
  chapterCount: number;
  quoteCount: number;
  bulletCount: number;
} {
  const lines = (markdown || '').split(/\r?\n/);
  let title: string | null = null;
  let chapterCount = 0;
  let quoteCount = 0;
  let bulletCount = 0;
  const out: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      out.push('');
      continue;
    }
    if (line.startsWith('# ') && !title) {
      title = line.slice(2).trim();
      continue;
    }
    if (/^#{2,3}\s+/.test(line)) {
      chapterCount++;
      const heading = line.replace(/^#{2,3}\s+/, '').trim();
      out.push(`[CHAPTER: ${heading}]`);
      continue;
    }
    if (line.startsWith('> ')) {
      quoteCount++;
      const quote = line.replace(/^>\s*/, '').trim();
      out.push(`"${quote}"`);
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      bulletCount++;
      const item = line.replace(/^[-*+]\s+/, '').trim();
      out.push(item.endsWith('.') ? item : `${item}.`);
      continue;
    }
    // Strip markdown bold/italic/links cleanly
    const clean = line
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~]/g, '');
    out.push(clean);
  }

  return {
    title,
    normalizedScript: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    chapterCount,
    quoteCount,
    bulletCount,
  };
}

// 6. Jargon Simplifier Pass
const BUSINESS_JARGON_DICT: Array<{ term: string; re: RegExp; hinglish: string }> = [
  { term: 'EBITDA', re: /\bEBITDA\b/i, hinglish: 'core operating profit (tax aur interest se pehle ka asli munafa)' },
  { term: 'YoY', re: /\bYoY\b/, hinglish: 'pichle saal ke muqable (year-over-year)' },
  { term: 'CAC', re: /\bCAC\b/, hinglish: 'ek naya customer laane ka kharcha' },
  { term: 'LTV', re: /\bLTV\b/, hinglish: 'ek customer se lifetime mein hone wali kamai' },
  { term: 'CAGR', re: /\bCAGR\b/i, hinglish: 'har saal ki average compound growth rate' },
  { term: 'IPO', re: /\bIPO\b/, hinglish: 'company ka pehli baar stock market mein share bechna' },
  { term: 'ARR', re: /\bARR\b/, hinglish: 'har saal ki pakki subscription kamai' },
  { term: 'GMV', re: /\bGMV\b/, hinglish: 'platform par bika total maal (commission se pehle)' },
  { term: 'P/E Ratio', re: /\bP\/E\b/i, hinglish: 'share price aur company ke profit ka ratio' },
  { term: 'Unit Economics', re: /\bunit economics\b/i, hinglish: 'har ek order par company ko profit hota hai ya loss' },
];

export function detectBusinessJargon(script: string): JargonMatch[] {
  const found: JargonMatch[] = [];
  for (const item of BUSINESS_JARGON_DICT) {
    if (item.re.test(script || '')) {
      found.push({
        term: item.term,
        hinglishExplanation: item.hinglish,
        replacementHint: `${item.term} — yani ${item.hinglish}`,
      });
    }
  }
  return found;
}

// 7. Target-Length Auto-Pacer
export function computeTargetRuntimePacing(
  script: string,
  targetMinutes: number,
  wpm = 145,
): TargetPacingReport {
  const safeMin = Math.max(0.5, targetMinutes || 5);
  const targetWords = Math.round(safeMin * wpm);
  const words = (script || '').trim().split(/\s+/).filter(Boolean);
  const actualWords = words.length;
  const deltaWords = actualWords - targetWords;
  const tolerance = Math.max(25, Math.round(targetWords * 0.08));
  const status: TargetPacingReport['status'] =
    Math.abs(deltaWords) <= tolerance ? 'On Target' : deltaWords > 0 ? 'Too Long' : 'Too Short';

  // Split into 3 acts (Hook 15%, Body 70%, Payoff 15%)
  const actWeights = [
    { label: 'Act 1 · Hook', weight: 0.15 },
    { label: 'Act 2 · Core Breakdown', weight: 0.7 },
    { label: 'Act 3 · Payoff & CTA', weight: 0.15 },
  ];
  const sentences = splitSentences(script || '');
  const acts = actWeights.map((aw, idx) => {
    const start = Math.floor((idx * sentences.length) / 3);
    const end = Math.floor(((idx + 1) * sentences.length) / 3);
    const actActual = sentences
      .slice(start, end)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
    const actTarget = Math.round(targetWords * aw.weight);
    return {
      actLabel: aw.label,
      actualWords: actActual,
      targetWords: actTarget,
      deltaWords: actActual - actTarget,
    };
  });

  return { targetMinutes: safeMin, targetWords, actualWords, deltaWords, status, acts };
}

// 8. Recurring Series Intro/Outro Memory
export const SERIES_TEMPLATES_STORAGE_KEY = 'framescript_series_templates_v1';

export const DEFAULT_SERIES_TEMPLATES: SeriesFramingTemplate[] = [
  {
    id: 'business-case-study',
    name: 'Business Case Study',
    intro: 'Doston, aaj hum decode karne wale hain ek aisi business strategy jisne poore market ke rules badal diye.',
    outro: 'Agar aapko yeh case study pasand aayi, toh channel ko subscribe karein aur comment mein batayein agla breakdown kis company par chahiye.',
  },
  {
    id: 'tech-explainer',
    name: 'Tech Explainer',
    intro: 'What looks like magic on the surface is actually a brilliant engineering trade-off. Let us look under the hood.',
    outro: 'Subscribe for weekly deep dives into how modern tech actually works behind the scenes.',
  },
  {
    id: 'sports-economics',
    name: 'Sports & IPL Economics',
    intro: 'Stadium ke andar jo game chalta hai, usse bhi bada game boardroom mein khela jata hai.',
    outro: 'Aise hi sports business breakdowns ke liye video ko like karein aur next episode ke liye subscribe karein.',
  },
];

export function loadSeriesTemplates(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SeriesFramingTemplate[] {
  if (!storage) return DEFAULT_SERIES_TEMPLATES;
  try {
    const raw = storage.getItem(SERIES_TEMPLATES_STORAGE_KEY);
    if (!raw) return DEFAULT_SERIES_TEMPLATES;
    const parsed = JSON.parse(raw) as SeriesFramingTemplate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SERIES_TEMPLATES;
  } catch {
    return DEFAULT_SERIES_TEMPLATES;
  }
}

export function applySeriesFraming(script: string, template: SeriesFramingTemplate): string {
  const body = (script || '').trim();
  const hasIntro = body.toLowerCase().startsWith(template.intro.slice(0, 24).toLowerCase());
  const hasOutro = body.toLowerCase().endsWith(template.outro.slice(-24).toLowerCase());
  return [hasIntro ? '' : template.intro, body, hasOutro ? '' : template.outro].filter(Boolean).join('\n\n');
}

// 9. Pronunciation Stress Marker Support: [[RE-liance]] or [[Jee-oh]]
const STRESS_MARKER_RE = /\[\[([^\]]+)\]\]/g;

export function extractStressMarkers(script: string): StressMarkerSync {
  const markers: StressMarkerSync['markers'] = [];
  const pronunciationPatch: Record<string, string> = {};

  const cleanedScript = (script || '').replace(STRESS_MARKER_RE, (raw, inner: string) => {
    const phonetic = inner.trim();
    const key = phonetic.replace(/-/g, '');
    if (key && phonetic) {
      markers.push({ raw, key, phonetic });
      pronunciationPatch[key] = phonetic;
    }
    return key || phonetic;
  });

  return { cleanedScript, markers, pronunciationPatch };
}

// 10. Script Diff Viewer (Current Script vs. Storyboarded Scenes)
export function computeScriptDiffAgainstScenes(script: string, scenes: SceneItem[]): ScriptDiffItem[] {
  if (scenes.length === 0) return [];
  const currentSentences = splitSentences(script || '');
  const items: ScriptDiffItem[] = [];
  const maxLen = Math.max(scenes.length, currentSentences.length);

  for (let i = 0; i < Math.min(maxLen, scenes.length); i++) {
    const prev = (scenes[i].narration || '').trim();
    const cur = (currentSentences[i] || '').trim();
    const normPrev = prev.toLowerCase().replace(/\s+/g, ' ');
    const normCur = cur.toLowerCase().replace(/\s+/g, ' ');
    const changed = Boolean(cur) && normPrev !== normCur;
    items.push({
      sceneIndex: i,
      sceneId: scenes[i].id,
      status: changed ? 'modified' : 'unchanged',
      previousText: prev,
      currentText: cur || prev,
      needsRevoice: changed,
    });
  }
  return items;
}
