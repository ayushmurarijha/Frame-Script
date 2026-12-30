export type ClaimStatusTag = 'verified' | 'estimate' | 'opinion';

export interface Batch8SceneLike {
  id: string;
  narration?: string;
  duration?: number;
  claimType?: 'fact' | 'estimate' | 'opinion' | 'verified';
  sourceUrl?: string;
  sourceLabel?: string;
}

export interface TaggedClaimScene {
  sceneIndex: number;
  sceneId: string;
  status: ClaimStatusTag;
}

export interface HeavySentenceFinding {
  sceneIndex: number;
  sceneId: string;
  wordCount: number;
  sentence: string;
}

export interface DocumentaryActBlock {
  key: 'hook' | 'act1' | 'act2' | 'act3' | 'closing';
  title: string;
  collapsed: boolean;
  sceneIds: string[];
  startSec: number;
  endSec: number;
}

export interface DescriptionChapter {
  timeSec: number;
  title: string;
}

const ESTIMATE_RE = /\b(around|approx(?:imately)?|roughly|estimated|estimate|karib|lagbhag|andaza)\b/i;
const OPINION_RE = /\b(meri\s+raay|in\s+my\s+opinion|i\s+think|mujhe\s+lagta\s+hai|personally)\b/i;

// 36. Claim Status Tags
export function assignClaimStatusTags(scenes: Batch8SceneLike[]): {
  items: TaggedClaimScene[];
  counts: Record<ClaimStatusTag, number>;
} {
  const counts: Record<ClaimStatusTag, number> = { verified: 0, estimate: 0, opinion: 0 };
  const items: TaggedClaimScene[] = scenes.map((sc, idx) => {
    let status: ClaimStatusTag = 'estimate';
    if (sc.claimType === 'opinion' || OPINION_RE.test(sc.narration || '')) {
      status = 'opinion';
    } else if (sc.claimType === 'verified' || sc.claimType === 'fact' || Boolean((sc.sourceUrl || '').trim())) {
      status = 'verified';
    } else if (ESTIMATE_RE.test(sc.narration || '')) {
      status = 'estimate';
    }
    counts[status]++;
    return { sceneIndex: idx, sceneId: sc.id, status };
  });
  return { items, counts };
}

// 37. Hinglish Sentence-Length Scorer (22+ words)
export function scoreHinglishSentenceLengths(
  scenes: Batch8SceneLike[],
  maxWords = 22,
): HeavySentenceFinding[] {
  const findings: HeavySentenceFinding[] = [];
  scenes.forEach((sc, idx) => {
    const sentences = (sc.narration || '')
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sentence of sentences) {
      const wordCount = sentence.split(/\s+/).filter(Boolean).length;
      if (wordCount >= maxWords) {
        findings.push({ sceneIndex: idx, sceneId: sc.id, wordCount, sentence });
      }
    }
  });
  return findings;
}

// 38. 3-Act Documentary Structure View
export function buildThreeActDocumentaryStructure(scenes: Batch8SceneLike[]): DocumentaryActBlock[] {
  if (scenes.length === 0) return [];
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  for (const sc of scenes) {
    const d = Math.max(0.5, Number(sc.duration || 4));
    starts.push(cursor);
    cursor += d;
    ends.push(cursor);
  }

  const n = scenes.length;
  const hookEnd = Math.min(n, Math.max(1, Math.round(n * 0.15)));
  const closingStart = Math.max(hookEnd, n - Math.max(1, Math.round(n * 0.12)));
  const bodyCount = Math.max(0, closingStart - hookEnd);
  const actSize = Math.max(1, Math.ceil(bodyCount / 3));

  const slices: Array<{ key: DocumentaryActBlock['key']; title: string; from: number; to: number }> = [
    { key: 'hook', title: 'Hook (0:00 Paradox)', from: 0, to: hookEnd },
    { key: 'act1', title: 'Act 1 · Core Answer 1', from: hookEnd, to: Math.min(closingStart, hookEnd + actSize) },
    { key: 'act2', title: 'Act 2 · Core Answer 2', from: Math.min(closingStart, hookEnd + actSize), to: Math.min(closingStart, hookEnd + actSize * 2) },
    { key: 'act3', title: 'Act 3 · Core Answer 3', from: Math.min(closingStart, hookEnd + actSize * 2), to: closingStart },
    { key: 'closing', title: 'Closing Question & Bridge', from: closingStart, to: n },
  ];

  return slices
    .filter((s) => s.to > s.from)
    .map((s) => ({
      key: s.key,
      title: s.title,
      collapsed: false,
      sceneIds: scenes.slice(s.from, s.to).map((sc) => sc.id),
      startSec: Number(starts[s.from].toFixed(1)),
      endSec: Number(ends[s.to - 1].toFixed(1)),
    }));
}

// 39. Debate-Triggering Pinned Comment Generator
export function generateDebatePinnedComments(topic: string, paradoxSummary: string): string[] {
  const cleanTopic = (topic || 'is business model').trim();
  const cleanParadox = (paradoxSummary || 'high valuation vs real profits').trim();
  return [
    `Aapka kya maanna hai — ${cleanTopic} mein ${cleanParadox} long-term sustainable hai ya short-term hype? Apna view neeche share karein.`,
    `Agar aap ${cleanTopic} ke investor hote, toh aaj growth par bet karte ya cash-flow safety par?`,
    `Is breakdown mein kaunsa data point aapko sabse zyada surprising laga?`,
  ];
}

// 40. Auto-Formatted YouTube Description Builder
function fmtTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function buildFormattedYouTubeDescription(input: {
  summary: string;
  chapters: DescriptionChapter[];
  sources: Array<{ label: string; url: string }>;
  disclaimer?: string;
}): string {
  const chapterLines = (input.chapters.length > 0 ? input.chapters : [{ timeSec: 0, title: 'Intro' }])
    .map((c, i) => `${fmtTimestamp(i === 0 ? 0 : c.timeSec)} ${c.title.trim()}`)
    .join('\n');

  const sourceLines =
    input.sources.length > 0
      ? `\n\nSources:\n${input.sources.map((s) => `- ${s.label}: ${s.url}`).join('\n')}`
      : '';

  const disclaimer = (
    input.disclaimer ||
    'Disclaimer: This video is strictly for educational and informational purposes only and does not constitute financial or investment advice.'
  ).trim();

  return `${(input.summary || '').trim()}\n\nChapters:\n${chapterLines}${sourceLines}\n\n${disclaimer}`.trim();
}
