import type { SceneItem } from '../types/video';
import { parseUniversalScript } from './scriptParser.ts';

export interface ExtractedShortClip {
  id: string;
  label: string;
  startSceneIndex: number;
  endSceneIndex: number;
  durationSec: number;
  score: number;
  hookSnippet: string;
  sceneIds: string[];
}

export interface TitleCtrScore {
  title: string;
  length: number;
  score: number; // 0..100
  mobilePreview: string;
  verdict: 'Strong' | 'Good' | 'Needs Punch';
  notes: string[];
}

export interface CommunityPoll {
  question: string;
  options: string[];
}

export interface RepurposedSocialPack {
  xThread: string[];
  linkedInCarousel: Array<{ slide: number; heading: string; body: string }>;
}

const HOOK_POWER_RE =
  /\?|\b(?:billion|million|crore|lakh|secret|mistake|bet|risk|truth|ban|crash|win|lost|why|how|never|actually|kyun|kaise|raaz|sach|ghata|paisa)\b/i;

/**
 * 1. Multi-Short Auto-Extractor:
 * Identifies up to 3 standalone 30-50s high-retention clips from a long-form storyboard.
 */
export function extractTopShortClips(scenes: SceneItem[], maxClips = 3): ExtractedShortClip[] {
  if (scenes.length === 0) return [];
  const candidates: ExtractedShortClip[] = [];

  for (let start = 0; start < scenes.length; start++) {
    let accDur = 0;
    let end = start;
    const ids: string[] = [];
    let score = 40;

    while (end < scenes.length && accDur < 45) {
      const sc = scenes[end];
      const d = Math.max(0.5, sc.duration || 3);
      if (accDur + d > 54 && accDur >= 28) break;
      accDur += d;
      ids.push(sc.id);
      const text = sc.narration || '';
      if (end === start && HOOK_POWER_RE.test(text)) score += 25;
      if (/\d/.test(text)) score += 6;
      if (sc.calloutStat) score += 8;
      if (sc.visualType === 'celebrity' || sc.visualType === 'cinematic') score += 4;
      end++;
    }

    if (accDur >= 25 || (start === 0 && accDur >= 10)) {
      const hookText = (scenes[start].narration || '').trim();
      candidates.push({
        id: `short_${start}_${end - 1}`,
        label: `Clip ${candidates.length + 1} (Scenes ${start + 1}–${end})`,
        startSceneIndex: start,
        endSceneIndex: end - 1,
        durationSec: Number(accDur.toFixed(1)),
        score: Math.min(100, score),
        hookSnippet: hookText.length > 90 ? `${hookText.slice(0, 87)}...` : hookText,
        sceneIds: ids,
      });
    }
  }

  // Pick top non-overlapping clips by score
  const sorted = candidates.sort((a, b) => b.score - a.score);
  const picked: ExtractedShortClip[] = [];
  for (const c of sorted) {
    const overlaps = picked.some(
      (p) => !(c.endSceneIndex < p.startSceneIndex || c.startSceneIndex > p.endSceneIndex),
    );
    if (!overlaps) {
      picked.push({ ...c, label: `Short #${picked.length + 1} (Scenes ${c.startSceneIndex + 1}–${c.endSceneIndex + 1})` });
      if (picked.length >= maxClips) break;
    }
  }
  return picked;
}

/**
 * 3. Pinned Comment Generator:
 * Generates 3 engagement-driving pinned comment questions tied to the video's main debate.
 */
export function generatePinnedComments(title: string, script: string): string[] {
  const cleanTitle = (title || 'this story').trim();
  const hasMoney = /[$₹€£]|\b(?:billion|million|crore|lakh|valuation|revenue)\b/i.test(script);
  return [
    `What's your honest take on ${cleanTitle} — smart long-term strategy or unnecessary risk? Drop your view below 👇`,
    hasMoney
      ? `If you were in charge with that kind of capital on the line, would you have made the same bet? Yes or No — tell me why!`
      : `Which part of ${cleanTitle} surprised you the most? Let me know the timestamp!`,
    `What business or case study should we break down next? Most-liked comment gets picked for next week's video.`,
  ];
}

/**
 * 5. Community Post / Poll Generator:
 * Turns the video's core tension into a YouTube Community poll for upload day.
 */
export function generateCommunityPoll(title: string, script: string): CommunityPoll {
  const cleanTitle = (title || 'this move').trim();
  const hasRival = /\b(?:vs|versus|rival|compete|war|clash)\b/i.test(`${title} ${script}`);
  return {
    question: `New video dropping on ${cleanTitle}! Before you watch — what do you think was the real deciding factor?`,
    options: hasRival
      ? ['Bold timing & scale', 'Competitors miscalculated', 'Distribution & pricing edge', 'Pure luck / market shift']
      : ['Calculated genius', 'High-stakes gamble that paid off', 'Right place, right time', 'Still too early to call'],
  };
}

/**
 * 7. Title CTR Analyzer:
 * Scores generated YouTube titles on character length (<60 chars), curiosity gap, and mobile truncation.
 */
export function analyzeTitleCtr(title: string): TitleCtrScore {
  const clean = (title || '').trim();
  const len = clean.length;
  let score = 55;
  const notes: string[] = [];

  if (len === 0) {
    return { title: '', length: 0, score: 0, mobilePreview: '', verdict: 'Needs Punch', notes: ['Title is empty.'] };
  }

  if (len <= 58) {
    score += 20;
    notes.push('Fits cleanly on mobile without truncation (<60 chars).');
  } else if (len <= 70) {
    score += 8;
    notes.push('Slightly long — last few words may truncate on small mobile screens.');
  } else {
    score -= 15;
    notes.push(`Too long (${len} chars) — trim under 60 chars to protect mobile CTR.`);
  }

  if (/\d/.test(clean)) {
    score += 12;
    notes.push('Includes a concrete number/figure (boosts credibility & CTR).');
  } else {
    notes.push('Consider adding a concrete figure ($, ₹, %, or year).');
  }

  if (/\?|\b(?:how|why|secret|bet|risk|truth|built|destroyed|changed|untold|inside|real)\b/i.test(clean)) {
    score += 13;
    notes.push('Strong curiosity gap / narrative hook.');
  } else {
    notes.push('Add a curiosity hook (e.g., "How...", "Why...", "The $X Bet...").');
  }

  score = Math.max(0, Math.min(100, score));
  const verdict: TitleCtrScore['verdict'] = score >= 80 ? 'Strong' : score >= 62 ? 'Good' : 'Needs Punch';
  const mobilePreview = len > 56 ? `${clean.slice(0, 53).trim()}...` : clean;

  return { title: clean, length: len, score, mobilePreview, verdict, notes };
}

/**
 * 8. Automatic Attribution Credits Block:
 * Collects photographer/Wikimedia/Pexels/Unsplash credits for every used photo.
 */
export function buildAttributionCreditsBlock(scenes: SceneItem[]): string {
  const credits = new Set<string>();
  for (const sc of scenes) {
    if (!sc.selectedPhotoUrl) continue;
    const matched = (sc.photoCandidates || []).find(
      (c) => c.proxyUrl === sc.selectedPhotoUrl || c.url === sc.selectedPhotoUrl,
    );
    if (matched && matched.credit && matched.credit.trim()) {
      const label = matched.title
        ? `${matched.title.slice(0, 48)} — ${matched.credit.trim()}`
        : matched.credit.trim();
      credits.add(label);
    }
  }
  if (credits.size === 0) return '';
  return `Visual Credits & Attributions:\n${Array.from(credits)
    .map((c) => `- ${c}`)
    .join('\n')}`;
}

/**
 * 9. LinkedIn / X Thread Repurposer:
 * Converts the finished script into a 6-post X thread and a LinkedIn carousel outline.
 */
export function repurposeScriptToSocial(title: string, script: string): RepurposedSocialPack {
  const parsed = parseUniversalScript(script || '');
  const spoken = (parsed.spokenScript || script || '').trim();
  const sentences = spoken
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);

  const chunkSize = Math.max(1, Math.ceil(sentences.length / 5));
  const chunks: string[] = [];
  for (let i = 0; i < sentences.length && chunks.length < 5; i += chunkSize) {
    chunks.push(sentences.slice(i, i + chunkSize).join(' '));
  }

  const xThread: string[] = [
    `1/6 ${title || 'A breakdown worth reading'} 🧵👇\n\n${(chunks[0] || '').slice(0, 200)}`,
    ...chunks.slice(1, 5).map((ch, idx) => `${idx + 2}/6 ${ch.slice(0, 255)}`),
    `6/6 Full breakdown is live on YouTube now.\n\nBookmark this thread & reply with your take!`,
  ];

  const linkedInCarousel = [
    { slide: 1, heading: title || 'Case Study Breakdown', body: 'Swipe through the key numbers & turning points →' },
    ...chunks.slice(0, 4).map((ch, idx) => ({
      slide: idx + 2,
      heading: `Key Insight #${idx + 1}`,
      body: ch.slice(0, 180),
    })),
    { slide: Math.min(6, chunks.length + 2), heading: 'The Takeaway', body: 'Watch the full video breakdown and share your thoughts in the comments.' },
  ];

  return { xThread: xThread.slice(0, 6), linkedInCarousel };
}

/**
 * 10. Custom Outro / CTA Template Scene (localStorage reusable 8-second scene)
 */
export const OUTRO_TEMPLATE_STORAGE_KEY = 'framescript_outro_template_v1';

export function getDefaultOutroScene(makeId: () => string): SceneItem {
  return {
    id: makeId(),
    narration: 'If you enjoyed this breakdown, watch this next video on screen — and subscribe for more deep dives every week.',
    subtitleText: 'Watch this next breakdown — subscribe for more deep dives every week.',
    visualType: 'stat-card',
    celebrityName: '',
    brollQuery: 'modern studio dark background',
    photoCaption: 'Watch Next',
    selectedPhotoUrl: '',
    photoCandidates: [],
    stickman: {
      action: 'pointing',
      prop: 'none',
      speechBubble: 'Watch this next!',
      secondCharacter: false,
      mood: 'excited',
      label: 'UP NEXT',
    },
    cameraMotion: 'zoom-in',
    bgTheme: 'cinema-noir',
    cinematicMood: 'golden-epic',
    calloutStat: 'WATCH NEXT →',
    transition: 'film-dissolve',
    duration: 8.0,
    audioStatus: 'idle',
  };
}

export function loadSavedOutroTemplate(
  makeId: () => string,
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SceneItem {
  if (!storage) return getDefaultOutroScene(makeId);
  try {
    const raw = storage.getItem(OUTRO_TEMPLATE_STORAGE_KEY);
    if (!raw) return getDefaultOutroScene(makeId);
    const parsed = JSON.parse(raw) as SceneItem;
    if (parsed && typeof parsed.narration === 'string') {
      return { ...parsed, id: makeId(), audioStatus: 'idle', audioBase64: undefined };
    }
  } catch {
    // ignore
  }
  return getDefaultOutroScene(makeId);
}

export function saveOutroTemplate(
  scene: SceneItem,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): void {
  try {
    storage?.setItem(
      OUTRO_TEMPLATE_STORAGE_KEY,
      JSON.stringify({ ...scene, audioBase64: undefined, audioStatus: 'idle' }),
    );
  } catch {
    // ignore
  }
}

/**
 * 4. Dependency-free uncompressed ZIP archive builder for A/B Thumbnail Pack Exporter.
 * Packs multiple named Uint8Array files (e.g. 3 JPG thumbnails) into a single valid .zip Blob.
 */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createStoreZipBytes(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // store (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}
