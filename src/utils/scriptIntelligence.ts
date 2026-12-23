import type { SceneItem, StoryboardTonePreset } from '../types/video';
import { parseUniversalScript } from './scriptParser.ts';

export interface BeatAct {
  act: number;
  label: string;
  title: string;
  summary: string;
  wordCount: number;
}

export interface UnverifiedClaim {
  lineNumber: number;
  claim: string;
  snippet: string;
  reason: string;
}

export interface SceneDiffItem {
  sceneId: string;
  sceneIndex: number;
  oldText: string;
  newText: string;
}

export interface RetentionBlock {
  blockIndex: number;
  timeRange: string;
  wordCount: number;
  riskScore: number; // 0 (low risk) to 100 (high drop-off risk)
  level: 'low' | 'medium' | 'high';
  reasons: string[];
  suggestion: string;
}

export interface HinglishNormResult {
  text: string;
  replacements: Array<{ from: string; to: string; count: number }>;
}

export interface CallbackLoop {
  hookLine: string;
  keywords: string[];
  paidOff: boolean;
  payoffSnippet?: string;
}

export interface JargonHit {
  word: string;
  replacement: string;
  count: number;
}

export interface ReadingLevelReport {
  avgWordsPerSentence: number;
  longSentenceCount: number;
  level: 'Punchy Spoken' | 'Balanced' | 'Dense / Academic';
  jargonHits: JargonHit[];
  simplifiedScript: string;
}

export const STORYBOARD_TONE_PRESETS: Array<{
  id: StoryboardTonePreset;
  name: string;
  description: string;
  promptGuidance: string;
}> = [
  {
    id: 'documentary',
    name: 'Documentary',
    description: 'Investigative pacing, archival visuals, measured reveals',
    promptGuidance:
      'TONE PRESET — DOCUMENTARY: Favor investigative framing, archival/editorial photography, grounded stat cards, and deliberate visual reveals that build credibility.',
  },
  {
    id: 'fast-explainer',
    name: 'Fast-Paced Explainer',
    description: 'Snappy 3–5s cuts, kinetic motion, high pattern-interrupt rate',
    promptGuidance:
      'TONE PRESET — FAST-PACED EXPLAINER: Keep scenes punchy (3–5s), alternate templates aggressively, spotlight key numbers/words, and avoid static visual stretches.',
  },
  {
    id: 'finance-breakdown',
    name: 'Finance Breakdown',
    description: 'Numbers-first charts, corporate entities, valuation & margin comparisons',
    promptGuidance:
      'TONE PRESET — FINANCE BREAKDOWN: Prioritize growth-curve, versus-clash, and bold stat-card layouts for financial metrics; pair corporate narratives with real company/founder visuals.',
  },
  {
    id: 'sports-drama',
    name: 'Sports Drama',
    description: 'High-stakes rivalry framing, stadium energy, countdowns & hero portraits',
    promptGuidance:
      'TONE PRESET — SPORTS DRAMA: Emphasize stadium atmosphere, versus-clash rivalries, hero portraits, dramatic pauses, and high-contrast momentum shifts.',
  },
];

// 1. Beat-Sheet Outline Mode (5–7 acts)
const ACT_LABELS_5 = ['Hook & Stakes', 'Setup & Context', 'Rising Tension', 'Turning Point', 'Payoff & Takeaway'];
const ACT_LABELS_6 = ['Hook & Stakes', 'Setup & Context', 'Escalation', 'Midpoint Shift', 'Climax & Data Reveal', 'Payoff & Takeaway'];
const ACT_LABELS_7 = ['Cold Open Hook', 'World & Context', 'Inciting Bet', 'Escalation', 'Crisis / Twist', 'Climax Reveal', 'Resolution & Takeaway'];

export function generateBeatSheet(script: string, title = ''): BeatAct[] {
  const parsed = parseUniversalScript(script || '');
  const spoken = (parsed.spokenScript || script || '').trim();
  if (!spoken) return [];

  const rawUnits = spoken
    .split(/\n{2,}|(?<=[.!?।])\s+/)
    .map((u) => u.trim())
    .filter((u) => u.length > 0);

  const totalWords = spoken.split(/\s+/).filter(Boolean).length;
  const targetActs = totalWords < 180 ? 5 : totalWords < 450 ? 6 : 7;
  const labels = targetActs === 5 ? ACT_LABELS_5 : targetActs === 6 ? ACT_LABELS_6 : ACT_LABELS_7;

  const actCount = Math.min(targetActs, Math.max(1, rawUnits.length));
  const acts: BeatAct[] = [];

  for (let i = 0; i < actCount; i++) {
    const start = Math.floor((i * rawUnits.length) / actCount);
    const end = Math.floor(((i + 1) * rawUnits.length) / actCount);
    const slice = rawUnits.slice(start, end);
    if (slice.length === 0) continue;
    const joined = slice.join(' ');
    const words = joined.split(/\s+/).filter(Boolean);
    const firstSentence = slice[0].replace(/\s+/g, ' ').trim();
    const shortTitle =
      i === 0 && title.trim()
        ? title.trim().slice(0, 48)
        : firstSentence.split(/\s+/).slice(0, 7).join(' ').replace(/[.,;:!?]+$/, '');

    acts.push({
      act: i + 1,
      label: labels[i] || `Act ${i + 1}`,
      title: shortTitle || `Beat ${i + 1}`,
      summary: joined.length > 150 ? `${joined.slice(0, 147).trim()}...` : joined,
      wordCount: words.length,
    });
  }
  return acts;
}

// 2. Claim & Fact-Check Highlighter
const CLAIM_STAT_RE =
  /(?:[$₹€£]\s*\d[\d,.]*(?:\s*(?:billion|million|trillion|crore|lakh|thousand|B|M|K|Cr))?|\b\d[\d,.]*\s*(?:%|percent|crore|lakh|billion|million|trillion)\b|\b(?:19\d{2}|20[0-3]\d)\b)/i;
const SOURCE_ATTRIBUTION_RE =
  /\b(?:source|according to|reported by|report|data from|study|survey|estimated|per\s+[A-Z]|as per|filing|annual report|bloomberg|reuters|forbes|bcci|sebi|rbi|fssai|mpa)\b/i;

export function extractUnverifiedClaims(script: string): UnverifiedClaim[] {
  const lines = (script || '').split('\n');
  const results: UnverifiedClaim[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line || /^"[^"]*"$/.test(line) || /^'''/.test(line)) return;
    const match = CLAIM_STAT_RE.exec(line);
    if (!match) return;

    const context = `${line} ${lines[idx + 1] || ''} ${lines[idx - 1] || ''}`;
    if (SOURCE_ATTRIBUTION_RE.test(context)) return;

    results.push({
      lineNumber: idx + 1,
      claim: match[0].trim(),
      snippet: line.length > 96 ? `${line.slice(0, 93)}...` : line,
      reason: 'Statistic or date without a nearby "Source:" or attribution.',
    });
  });

  return results;
}

// 3. Script-to-Scene Diff Sync
function tokenSet(text: string): Set<string> {
  return new Set(
    (text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function computeScriptSceneDiff(script: string, scenes: SceneItem[]): SceneDiffItem[] {
  if (!scenes || scenes.length === 0) return [];
  const parsed = parseUniversalScript(script || '');
  const spoken = (parsed.spokenScript || script || '').trim();
  if (!spoken) return [];

  const units = spoken
    .split(/\n+|(?<=[.!?।])\s+/)
    .map((u) => u.replace(/^['"]+|['"]+$/g, '').trim())
    .filter((u) => u.length > 2);

  if (units.length === 0) return [];

  const diffs: SceneDiffItem[] = [];
  const usedUnitIdx = new Set<number>();

  scenes.forEach((scene, sIdx) => {
    const oldText = (scene.narration || '').trim();
    if (!oldText) return;

    const oldTokens = tokenSet(oldText);
    let bestIdx = -1;
    let bestScore = 0;

    const approxIdx = Math.round((sIdx / Math.max(1, scenes.length - 1)) * Math.max(0, units.length - 1));
    const start = Math.max(0, approxIdx - 3);
    const end = Math.min(units.length - 1, approxIdx + 3);

    for (let u = start; u <= end; u++) {
      if (usedUnitIdx.has(u)) continue;
      const score = jaccard(oldTokens, tokenSet(units[u]));
      if (score > bestScore) {
        bestScore = score;
        bestIdx = u;
      }
    }

    if (bestIdx >= 0 && bestScore >= 0.35 && bestScore < 0.995) {
      const candidate = units[bestIdx];
      if (candidate.toLowerCase() !== oldText.toLowerCase()) {
        usedUnitIdx.add(bestIdx);
        diffs.push({
          sceneId: scene.id,
          sceneIndex: sIdx,
          oldText,
          newText: candidate,
        });
      }
    } else if (bestIdx >= 0 && bestScore >= 0.995) {
      usedUnitIdx.add(bestIdx);
    }
  });

  return diffs;
}

// 4. Retention Drop-Off Predictor (30-second blocks)
const JARGON_WORDS_SET = new Set([
  'utilize', 'paradigm', 'synergy', 'subsequently', 'facilitate', 'aforementioned',
  'leverage', 'predominantly', 'commence', 'endeavor', 'ubiquitous', 'notwithstanding',
  'consequently', 'demonstrate', 'methodology', 'proliferation', 'exponentially',
  'unprecedented', 'infrastructure', 'monetization', 'amortization', 'conglomerate',
]);

export function predictRetentionDropOffs(script: string): RetentionBlock[] {
  const raw = (script || '').trim();
  if (!raw) return [];

  const words = raw.split(/\s+/).filter(Boolean);
  const wordsPerBlock = 75;
  const blocks: RetentionBlock[] = [];

  for (let start = 0; start < words.length; start += wordsPerBlock) {
    const sliceWords = words.slice(start, start + wordsPerBlock);
    if (sliceWords.length < 15 && blocks.length > 0) break;
    const chunk = sliceWords.join(' ');
    const blockIndex = blocks.length;
    const startSec = blockIndex * 30;
    const endSec = startSec + 30;
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    let risk = 15;
    const reasons: string[] = [];

    const hasQuestion = /\?|\b(?:kyun|kaise|kya|why|how|what if)\b/i.test(chunk);
    const hasNumber = /\d/.test(chunk);
    const hasVisualCue = /"[^"]{3,}"|'''[^']+'''|\[[^\]]+\]/.test(chunk);
    const sentences = chunk.split(/[.!?।]+/).map((s) => s.trim()).filter(Boolean);
    const avgLen = sentences.length > 0 ? sliceWords.length / sentences.length : sliceWords.length;

    let jargonCount = 0;
    for (const w of sliceWords) {
      const clean = w.toLowerCase().replace(/[^a-z]/g, '');
      if (JARGON_WORDS_SET.has(clean)) jargonCount++;
    }

    if (!hasVisualCue && !hasNumber) {
      risk += 28;
      reasons.push('No visual cue or data anchor (talking-head fatigue risk)');
    }
    if (!hasQuestion) {
      risk += 16;
      reasons.push('No curiosity question or pattern interrupt');
    }
    if (avgLen > 22) {
      risk += 20;
      reasons.push(`Long average sentence (${Math.round(avgLen)} words)`);
    }
    if (jargonCount >= 2) {
      risk += 20;
      reasons.push(`Dense jargon (${jargonCount} heavy terms)`);
    }

    risk = Math.min(100, risk);
    const level: RetentionBlock['level'] = risk >= 65 ? 'high' : risk >= 40 ? 'medium' : 'low';
    const suggestion =
      level === 'high'
        ? 'Add a visual reset ("..."), stat callout, or direct question to re-hook viewers.'
        : level === 'medium'
          ? 'Break up long sentences or drop a quick rhetorical question here.'
          : 'Strong pacing and visual/data hooks.';

    blocks.push({
      blockIndex,
      timeRange: `${fmt(startSec)}–${fmt(endSec)}`,
      wordCount: sliceWords.length,
      riskScore: risk,
      level,
      reasons,
      suggestion,
    });
  }

  return blocks;
}

// 5. Bilingual Hinglish Grammar Normalizer
const HINGLISH_MAP: Record<string, string> = {
  kyuki: 'kyunki',
  kyunki: 'kyunki',
  kyoki: 'kyunki',
  bohot: 'bahut',
  boht: 'bahut',
  bht: 'bahut',
  nhi: 'nahi',
  nahin: 'nahi',
  lekn: 'lekin',
  srf: 'sirf',
  mtlb: 'matlab',
  jyada: 'zyada',
  jada: 'zyada',
  smjh: 'samajh',
  samjh: 'samajh',
  fir: 'phir',
  abi: 'abhi',
  blkl: 'bilkul',
  bilkl: 'bilkul',
  dunya: 'duniya',
  pessa: 'paisa',
  kyaa: 'kya',
  haai: 'hai',
  krte: 'karte',
  krna: 'karna',
  rha: 'raha',
  rhi: 'rahi',
  rhe: 'rahe',
};

function preserveCase(original: string, target: string): string {
  if (original === original.toUpperCase()) return target.toUpperCase();
  if (original[0] === original[0].toUpperCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

export function normalizeHinglish(text: string): HinglishNormResult {
  const counts = new Map<string, { from: string; to: string; count: number }>();
  const normalized = (text || '').replace(/\b([A-Za-z]+)\b/g, (match) => {
    const lower = match.toLowerCase();
    const mapped = HINGLISH_MAP[lower];
    if (!mapped || mapped === lower) return match;
    const key = `${lower}->${mapped}`;
    const prev = counts.get(key);
    counts.set(key, { from: lower, to: mapped, count: (prev?.count || 0) + 1 });
    return preserveCase(match, mapped);
  });

  return {
    text: normalized,
    replacements: Array.from(counts.values()),
  };
}

// 6. Automatic B-Roll Query Expansion (Specific -> Broad -> Metaphorical)
const METAPHOR_RULES: Array<{ re: RegExp; query: string }> = [
  { re: /\b(?:billion|million|crore|revenue|valuation|profit|loss|money|paisa|market|stock|ipo|invest)\b/i, query: 'stock market trading screen finance chart' },
  { re: /\b(?:cricket|ipl|stadium|match|trophy|bcci|team|player|auction)\b/i, query: 'cricket stadium night floodlights crowd' },
  { re: /\b(?:ban|court|law|regulator|cci|sebi|government|policy|fine|monopoly)\b/i, query: 'courthouse gavel legal document justice' },
  { re: /\b(?:factory|supply|distribution|retail|shop|kirana|store|warehouse|delivery)\b/i, query: 'modern warehouse logistics distribution center' },
  { re: /\b(?:telecom|internet|data|jio|digital|app|streaming|ott|smartphone|mobile)\b/i, query: 'smartphone screen digital network city lights' },
  { re: /\b(?:energy|oil|refinery|solar|green|power|coal|industrial)\b/i, query: 'industrial refinery solar power plant aerial' },
  { re: /\b(?:war|battle|rival|compete|clash|risk|bet|empire|strategy)\b/i, query: 'chess board strategy dramatic lighting' },
];

export function expandBrollQueries(
  primaryQuery: string,
  fallbackQuery = '',
  narration = '',
): string[] {
  const out: string[] = [];
  const pushUnique = (q: string) => {
    const clean = (q || '').replace(/\s+/g, ' ').trim();
    if (clean.length > 2 && !out.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      out.push(clean);
    }
  };

  pushUnique(primaryQuery);
  pushUnique(fallbackQuery);
  const words = (primaryQuery || '').trim().split(/\s+/).filter((w) => w.length > 2);
  if (words.length >= 3) {
    pushUnique(words.slice(0, 2).join(' '));
  }

  const combined = `${primaryQuery} ${narration}`;
  for (const rule of METAPHOR_RULES) {
    if (rule.re.test(combined)) {
      pushUnique(rule.query);
      break;
    }
  }

  return out.slice(0, 3);
}

// 7. Entity Co-Reference Resolver
const PRONOUN_ENTITY_RE =
  /\b(?:he|him|his|she|her|they|them|their|the company|this company|the brand|this brand|the league|the founder|the billionaire|unhone|unka|unki|ye company)\b/i;

const ENTITY_STOPWORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'When', 'Where', 'Why', 'How', 'What', 'Who',
  'But', 'And', 'Because', 'However', 'Meanwhile', 'Today', 'Now', 'Then', 'Here', 'There',
  'In', 'On', 'At', 'For', 'From', 'With', 'Without', 'After', 'Before', 'During', 'While',
  'Lekin', 'Kyunki', 'Jab', 'Tab', 'Aaj', 'Phir', 'Aur', 'Par', 'Kya', 'Kaise', 'Kyun',
  'India', 'Indian', 'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December',
]);

export function extractNamedEntities(text: string): string[] {
  const entities: string[] = [];
  const re = /\b(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}|[A-Z]{2,6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || '')) !== null) {
    const candidate = m[0].trim();
    const firstWord = candidate.split(/\s+/)[0];
    if (ENTITY_STOPWORDS.has(candidate) || ENTITY_STOPWORDS.has(firstWord)) continue;
    if (!entities.includes(candidate)) entities.push(candidate);
  }
  return entities;
}

export function resolveEntityCoreferenceInQuery(
  query: string,
  narration: string,
  lastEntity: string,
): { resolvedQuery: string; nextEntity: string } {
  const foundInNarration = extractNamedEntities(narration);
  const foundInQuery = extractNamedEntities(query);
  const activeEntity = foundInNarration[0] || foundInQuery[0] || lastEntity;

  let resolvedQuery = (query || '').trim();
  if (lastEntity && PRONOUN_ENTITY_RE.test(resolvedQuery)) {
    resolvedQuery = resolvedQuery.replace(PRONOUN_ENTITY_RE, lastEntity).replace(/\s+/g, ' ').trim();
  } else if (
    lastEntity &&
    foundInQuery.length === 0 &&
    foundInNarration.length === 0 &&
    PRONOUN_ENTITY_RE.test(narration) &&
    resolvedQuery.length > 0 &&
    !resolvedQuery.toLowerCase().includes(lastEntity.toLowerCase())
  ) {
    resolvedQuery = `${lastEntity} ${resolvedQuery}`.trim();
  }

  return { resolvedQuery, nextEntity: activeEntity };
}

// 8. Callback & Foreshadowing Tracker
const LOOP_CUE_RE =
  /\?|\b(?:secret|twist|reason|why|how|wait|truth|mistake|bet|risk|mystery|kyun|kaise|raaz|asli wajah|aage|par)\b/i;

const LOOP_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'were', 'been', 'will',
  'what', 'when', 'where', 'which', 'their', 'about', 'into', 'they', 'them', 'your',
  'kaise', 'kyun', 'kya', 'hai', 'hain', 'tha', 'thi', 'aur', 'par', 'mein', 'se', 'ko',
  'ka', 'ki', 'ke', 'ek', 'ye', 'wo', 'toh', 'bhi', 'nahi', 'lekin', 'kyunki',
]);

export function analyzeCallbacks(script: string): CallbackLoop[] {
  const parsed = parseUniversalScript(script || '');
  const spoken = (parsed.spokenScript || script || '').trim();
  if (!spoken) return [];

  const sentences = spoken
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  if (sentences.length < 4) return [];

  const hookEnd = Math.max(2, Math.ceil(sentences.length * 0.25));
  const payoffStart = Math.max(hookEnd, Math.floor(sentences.length * 0.55));
  const hookSentences = sentences.slice(0, hookEnd);
  const payoffSentences = sentences.slice(payoffStart);

  const loops: CallbackLoop[] = [];
  for (const line of hookSentences) {
    if (!LOOP_CUE_RE.test(line)) continue;
    const keywords = Array.from(
      new Set(
        line
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !LOOP_STOPWORDS.has(w)),
      ),
    ).slice(0, 5);
    if (keywords.length === 0) continue;

    let matchedPayoff: string | undefined;
    for (const ps of payoffSentences) {
      const lower = ps.toLowerCase();
      const hits = keywords.filter((kw) => lower.includes(kw));
      if (hits.length >= Math.min(2, keywords.length)) {
        matchedPayoff = ps.length > 90 ? `${ps.slice(0, 87)}...` : ps;
        break;
      }
    }

    loops.push({
      hookLine: line.length > 96 ? `${line.slice(0, 93)}...` : line,
      keywords,
      paidOff: Boolean(matchedPayoff),
      payoffSnippet: matchedPayoff,
    });
  }

  return loops.slice(0, 5);
}

// 9. Reading-Level & Jargon Meter + Spoken Rewrite
const JARGON_REPLACEMENTS: Record<string, string> = {
  utilize: 'use',
  utilized: 'used',
  utilizing: 'using',
  facilitate: 'help',
  subsequently: 'then',
  predominantly: 'mostly',
  commence: 'start',
  endeavor: 'try',
  leverage: 'use',
  paradigm: 'model',
  ubiquitous: 'everywhere',
  consequently: 'so',
  demonstrate: 'show',
  demonstrates: 'shows',
  implement: 'build',
  unprecedented: 'record-breaking',
  exponentially: 'rapidly',
  methodology: 'method',
  aforementioned: 'that',
  notwithstanding: 'despite',
  proliferation: 'rapid spread',
  synergy: 'combined edge',
};

export function analyzeReadingLevelAndJargon(script: string): ReadingLevelReport {
  const parsed = parseUniversalScript(script || '');
  const spoken = (parsed.spokenScript || script || '').trim();
  const sentences = spoken
    .split(/[.!?।]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const totalWords = spoken.split(/\s+/).filter(Boolean).length;
  const avgWordsPerSentence =
    sentences.length > 0 ? Math.round((totalWords / sentences.length) * 10) / 10 : 0;
  const longSentenceCount = sentences.filter((s) => s.split(/\s+/).filter(Boolean).length > 26).length;

  const hitCounts = new Map<string, JargonHit>();
  const simplifiedScript = (script || '').replace(/\b([A-Za-z]+)\b/g, (match) => {
    const lower = match.toLowerCase();
    const rep = JARGON_REPLACEMENTS[lower];
    if (!rep) return match;
    const prev = hitCounts.get(lower);
    hitCounts.set(lower, { word: lower, replacement: rep, count: (prev?.count || 0) + 1 });
    return preserveCase(match, rep);
  });

  const jargonHits = Array.from(hitCounts.values());
  const level: ReadingLevelReport['level'] =
    avgWordsPerSentence > 22 || jargonHits.length >= 3 || longSentenceCount >= 3
      ? 'Dense / Academic'
      : avgWordsPerSentence > 15 || jargonHits.length >= 1
        ? 'Balanced'
        : 'Punchy Spoken';

  return {
    avgWordsPerSentence,
    longSentenceCount,
    level,
    jargonHits,
    simplifiedScript,
  };
}
