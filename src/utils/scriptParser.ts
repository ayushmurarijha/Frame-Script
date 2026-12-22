import type { AspectRatio } from '../types/video';
import { parseQuoteMarkupIfPresent, type QuoteSfxCue } from './quoteMarkup.ts';

export interface ParsedScriptResult {
  spokenScript: string;
  visualCues: string[];
  isScreenplay: boolean;
  strippedCueCount: number;
  /** True when the script used 'narration' / "visual hint" / '''sound effect''' quote markup. */
  isQuoteMarkup?: boolean;
  narrationLineCount?: number;
  sfxCues?: QuoteSfxCue[];
  /** Narration-word position of each visual cue (same order as visualCues), quote markup only. */
  visualCueAnchors?: number[];
}

export const MAX_RECOMMENDED_VIDEO_MINUTES = 30;

export interface ScriptMetrics {
  rawWordCount: number;
  spokenWordCount: number;
  estimatedDurationSec: number;
  projectedScenes: number;
  projectedChapters: number;
  isScreenplay: boolean;
  visualCues: string[];
  strippedCueCount: number;
  isQuoteMarkup: boolean;
  narrationLineCount: number;
  sfxCount: number;
}

const SLUGLINE_RE = /^(?:INT\.|EXT\.|INT\.\/EXT\.|I\/E\b|SCENE\s+\d+\b|ACT\s+[IVX0-9]+\b|PART\s+\d+\b)/i;
const TRANSITION_RE =
  /^(?:FADE\s+(?:IN|OUT|TO\s+BLACK|TO\s+WHITE)|CUT\s+TO|DISSOLVE\s+TO|SMASH\s+CUT\s+TO|MATCH\s+CUT\s+TO|WIPE\s+TO|TITLE\s+CARD|SUPER|END\s+OF\s+(?:SCENE|SCRIPT)|THE\s+END)[\s:.\-]*$/i;
const TIMESTAMP_ONLY_RE =
  /^(?:\[|\()?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*(?:\]|\))?[:.\-\s]*$/i;
const LEADING_TIMESTAMP_RE =
  /^(?:\[|\()?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—]\s*\d{1,2}:\d{2}(?::\d{2})?)?(?:\]|\))?\s*[:\-–—|]*\s*/;

const VISUAL_DIRECTION_LABEL_RE =
  /^(?:visual(?:\s+(?:cue|cues|description|descriptions|direction|note|notes|prompt|scene|s))?|scene\s+(?:visual|description|direction|note|setup)|b[\s\-]?roll(?:\s+(?:cue|shot|clip|footage))?|shot(?:\s+\d+)?(?:\s+description)?|camera(?:\s+(?:angle|move|movement|direction|shot))?|on[\s\-]?screen(?:\s+(?:text|visual|graphic|caption|title))?|screen\s+(?:text|direction|visual)|lower[\s\-]?third|footage|video\s+(?:clip|cue|prompt|description)|clip|photo(?:\s+query)?|image(?:\s+prompt)?|illustration|graphic|overlay|animation|motion(?:\s+graphic)?|stickman(?:\s+action)?|stage\s+direction|action|setting|location|background|backdrop|transition|sfx|sound(?:\s+effect|\s+effects|\s+cue)?|audio\s+cue|music|bgm|background\s+music|director(?:'s)?\s+note|editor(?:'s)?\s+note|notes?|ai\s+prompt|prompt|title|hook\s+label|chapter(?:\s+\d+)?)\s*(?::|\s+[-–—]\s+)\s*(.*)$/i;

const SPOKEN_ROLE_LABEL_RE =
  /^(?:narrator|narration|voice[\s\-]?over|vo|v\.?o\.?|audio|spoken(?:\s+line|\s+script)?|script|dialogue|host|speaker|anchor|presenter|storyteller|line)\s*(?:\((?:V\.O\.|O\.S\.|CONT'D|VO|OS|VOICEOVER)\))?\s*:\s*(.*)$/i;

const CHARACTER_HEADER_RE =
  /^([A-Z][A-Z0-9 .'\-]{1,32})(?:\s*\((?:V\.O\.|O\.S\.|CONT'D|VO|OS|SUBTITLE|NARRATION)\))?\s*:?\s*$/;

const INLINE_SPEAKER_RE =
  /^([A-Z][A-Za-z0-9 .'\-]{1,28})\s*(?:\((?:V\.O\.|O\.S\.|CONT'D|VO|OS)\))?\s*:\s+(.+)$/;

const VISUAL_IMPERATIVE_LINE_RE =
  /^(?:(?:fade\s+(?:in|out|to)|cut\s+to|dissolve\s+to|smash\s+cut|match\s+cut|wipe\s+to)\b|(?:camera|drone|lens)\s+(?:pans?|zooms?|cuts?|tilts?|tracks?|follows?|moves?|pulls?|pushes?|focuses?|opens?|closes?|lingers?|sweeps?|circles?)\b|(?:extreme\s+)?close[\s\-]?up\s+(?:of|on)\b|(?:wide|medium|long|establishing|aerial|drone|overhead|slow[\s\-]?motion|timelapse|time[\s\-]?lapse|tracking|opening|cinematic)\s+(?:shot|view|angle|pan|footage|clip|scene|frame)\s+(?:of|on|over|from)\b|(?:we\s+see|shows?|showing|display(?:s|ing)?)\s+(?:a|an|the|us|stock|b[\s\-]?roll|footage|image|photo|chart|graph|map|clip|montage|stickman|text\s+on\s+screen)\b|(?:montage|b[\s\-]?roll)\s+(?:of|showing)\b|on[\s\-]?screen\s+(?:text|graphic|caption|title)\s*(?:reads?|shows?|:))/i;

const INLINE_PAREN_CUE_RE =
  /\(([^)]*(?:\b(?:beat|pause|V\.O\.|O\.S\.|CONT'D|VO|OS|smiling|whispering|laughing|sighing|dramatic|SFX|VISUAL|VISUALS|B[\s\-]?ROLL|CAMERA|CUT\s+TO|FADE|ZOOM|PAN|SHOW|SHOWS|SHOWING|ON\s+SCREEN|STICKMAN|ANIMATION|OVERLAY|GRAPHIC|CHART|FOOTAGE|IMAGE|PHOTO|MUSIC|BGM|SOUND)\b|\d{1,2}:\d{2})[^)]*)\)/gi;

function stripMarkdownWrappers(raw: string): string {
  return raw
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s+/, '')
    .replace(/^(?:[-*+•]|\d+[.)])\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,:;!?])/g, '$1$2')
    .trim();
}

function stripWrappingQuotes(text: string): string {
  const t = text.trim();
  if (
    t.length >= 2 &&
    ((t.startsWith('"') && t.endsWith('"')) ||
      (t.startsWith('“') && t.endsWith('”')) ||
      (t.startsWith("'") && t.endsWith("'")))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

/**
 * Strips inline visual cues / stage directions from a single candidate spoken clause.
 * Returns cleaned spoken text and any extracted visual cues.
 */
function processCandidateLine(
  rawSegment: string,
  visualCues: string[],
): { spoken: string; cueCountDelta: number; screenplaySignalDelta: number } {
  let cueCountDelta = 0;
  let screenplaySignalDelta = 0;

  let line = stripMarkdownWrappers(rawSegment);
  if (!line || /^[-–—=_*]{3,}$/.test(line)) {
    return { spoken: '', cueCountDelta: 0, screenplaySignalDelta: 0 };
  }

  // Standalone timestamp line e.g. "0:00 - 0:08" or "[00:15]"
  if (TIMESTAMP_ONLY_RE.test(line)) {
    return { spoken: '', cueCountDelta: 1, screenplaySignalDelta: 1 };
  }

  // Leading timestamp before content e.g. "[0:00 - 0:05] Visual: Rocket launches"
  if (LEADING_TIMESTAMP_RE.test(line)) {
    const strippedTs = line.replace(LEADING_TIMESTAMP_RE, '').trim();
    if (strippedTs && strippedTs !== line) {
      line = stripMarkdownWrappers(strippedTs);
      cueCountDelta++;
      screenplaySignalDelta++;
    }
  }

  // Pure bracketed direction e.g. [FADE IN], [Visual: Tokyo skyline], [SFX: boom]
  if (/^\[[^\]]+\]$/.test(line)) {
    const inner = line.slice(1, -1).trim();
    if (inner) visualCues.push(inner);
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 1 };
  }

  // Pure parenthetical direction e.g. (Shows cricket stadium at dusk), (beat)
  if (/^\([^)]+\)$/.test(line)) {
    const inner = line.slice(1, -1).trim();
    if (inner) visualCues.push(inner);
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 1 };
  }

  // Screenplay slugline e.g. "EXT. JAMNAGAR REFINERY - SUNSET", "Scene 1: The Comeback"
  if (SLUGLINE_RE.test(line)) {
    visualCues.push(line);
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 2 };
  }

  // Screenplay camera transition e.g. "FADE TO BLACK.", "CUT TO:"
  if (TRANSITION_RE.test(line)) {
    visualCues.push(line.replace(/[:.]+$/, ''));
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 2 };
  }

  // Markdown / Script table header row e.g. "Scene | Visual | Audio"
  if (
    /^(?:time|timestamp|scene)\b/i.test(line) &&
    /\b(?:visual|b-?roll|footage)\b/i.test(line) &&
    /\b(?:audio|narration|voiceover|script)\b/i.test(line)
  ) {
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 2 };
  }

  // If a single line contains both a Visual cue and a Spoken label (e.g. "Visual: Rocket. Narration: Liftoff!")
  const splitCombinedMatch = line.match(
    /^((?:visual(?:\s+(?:cue|description|direction|note|prompt|s))?|b[\s\-]?roll|shot|camera|on[\s\-]?screen|action|setting)\s*(?::|\s+[-–—]\s+)[\s\S]+?)\s+((?:narrator|narration|voice[\s\-]?over|vo|v\.?o\.?|audio|spoken|dialogue|host|speaker)\s*(?:\([^)]+\))?\s*:\s*[\s\S]+)$/i,
  );
  if (splitCombinedMatch) {
    const visPart = processCandidateLine(splitCombinedMatch[1], visualCues);
    const spkPart = processCandidateLine(splitCombinedMatch[2], visualCues);
    return {
      spoken: spkPart.spoken,
      cueCountDelta: cueCountDelta + visPart.cueCountDelta + spkPart.cueCountDelta,
      screenplaySignalDelta:
        screenplaySignalDelta + visPart.screenplaySignalDelta + spkPart.screenplaySignalDelta,
    };
  }

  // Explicit Visual / Production Label lines (strip ENTIRE segment from spoken narration!)
  const visualMatch = line.match(VISUAL_DIRECTION_LABEL_RE);
  if (visualMatch) {
    const cueBody = visualMatch[1].trim();
    if (cueBody) visualCues.push(cueBody);
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 2 };
  }

  // Explicit Spoken / Role Label (e.g. "Voiceover: ...", "Narrator (V.O.): ...", "Audio: ...")
  const spokenMatch = line.match(SPOKEN_ROLE_LABEL_RE);
  if (spokenMatch) {
    line = stripWrappingQuotes(spokenMatch[1].trim());
    cueCountDelta++;
    screenplaySignalDelta++;
    if (!line) {
      return { spoken: '', cueCountDelta, screenplaySignalDelta };
    }
  } else {
    // Inline uppercase or screenplay character prefix e.g. "VIRAT (V.O.): Nobody believed us."
    const inlineMatch = line.match(INLINE_SPEAKER_RE);
    if (inlineMatch) {
      const speaker = inlineMatch[1].trim();
      if (speaker === speaker.toUpperCase()) {
        line = stripWrappingQuotes(inlineMatch[2].trim());
        cueCountDelta++;
        screenplaySignalDelta++;
      }
    }
  }

  // Stage/camera imperative line (e.g. "Wide shot of the stadium.", "Shows stickman holding rocket.")
  if (VISUAL_IMPERATIVE_LINE_RE.test(line)) {
    visualCues.push(line);
    return { spoken: '', cueCountDelta: cueCountDelta + 1, screenplaySignalDelta: screenplaySignalDelta + 2 };
  }

  // Extract inline [bracketed] cues within spoken line
  line = line.replace(/\[([^\]]+)\]/g, (_m, cue: string) => {
    if (cue.trim()) visualCues.push(cue.trim());
    cueCountDelta++;
    screenplaySignalDelta++;
    return ' ';
  });

  // Extract inline parenthetical visual/audio cues e.g. (Show Mumbai skyline), (beat), (0:05)
  line = line.replace(INLINE_PAREN_CUE_RE, (_m, cue: string) => {
    if (cue.trim()) visualCues.push(cue.trim());
    cueCountDelta++;
    screenplaySignalDelta++;
    return ' ';
  });

  line = line.replace(/\s+/g, ' ').trim();
  if (!line || /^[,.;:!?\-–—]+$/.test(line)) {
    return { spoken: '', cueCountDelta, screenplaySignalDelta };
  }

  return { spoken: line, cueCountDelta, screenplaySignalDelta };
}

/**
 * Sanitizes an individual scene narration / subtitle string so no leftover
 * Visual:/B-Roll:/[SFX]/(Cut to ...) stage directions can leak into voiceover or captions.
 */
export function sanitizeSpokenLine(raw: string): string {
  const dummyCues: string[] = [];
  const parts = (raw || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((ln) => processCandidateLine(ln, dummyCues).spoken)
    .filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Universal Script & Screenplay Parser:
 * Accepts plain paragraphs, multi-column Visual|Audio scripts, or formatted screenplays and strips
 * visual descriptions & stage directions (Visual:, B-Roll:, Camera:, On Screen:, Scene 1:, EXT./INT.,
 * NARRATOR (V.O.), FADE TO BLACK, [SFX], parenthetical visual cues) from spoken audio while
 * extracting them into visualCues for scene generation.
 */
export function parseUniversalScript(
  rawScript: string,
  options: { quoteMarkup?: boolean } = {},
): ParsedScriptResult {
  const normalized = (rawScript || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { spokenScript: '', visualCues: [], isScreenplay: false, strippedCueCount: 0 };
  }

  if (options.quoteMarkup !== false) {
    const qm = parseQuoteMarkupIfPresent(normalized);
    if (qm) {
      return {
        spokenScript: qm.spokenScript,
        visualCues: qm.visualCues,
        isScreenplay: false,
        strippedCueCount: qm.visualCues.length + qm.sfxCues.length,
        isQuoteMarkup: true,
        narrationLineCount: qm.narrationLines.length,
        sfxCues: qm.sfxCues,
        visualCueAnchors: qm.visualCueAnchors,
      };
    }
  }

  const lines = normalized.split('\n');
  const spokenLines: string[] = [];
  const visualCues: string[] = [];
  let strippedCueCount = 0;
  let screenplaySignals = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) {
      if (spokenLines.length > 0 && spokenLines[spokenLines.length - 1] !== '') {
        spokenLines.push('');
      }
      continue;
    }

    // Check pipe-delimited multi-column row e.g. "| 0:00 | Visual: Rocket | Audio: Liftoff! |"
    if (rawLine.includes('|')) {
      const cells = rawLine
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      const isTableDivider = cells.length > 0 && cells.every((c) => /^[:\-=]+$/.test(c));
      if (isTableDivider) {
        strippedCueCount++;
        screenplaySignals++;
        continue;
      }
      if (cells.length >= 2) {
        const cellSpoken: string[] = [];
        for (const cell of cells) {
          const res = processCandidateLine(cell, visualCues);
          strippedCueCount += res.cueCountDelta;
          screenplaySignals += res.screenplaySignalDelta;
          if (res.spoken) cellSpoken.push(res.spoken);
        }
        const joined = cellSpoken.join(' ').trim();
        if (joined) spokenLines.push(joined);
        continue;
      }
    }

    const cleanForHeader = stripMarkdownWrappers(rawLine);
    const nextLine = (lines[i + 1] || '').trim();

    // Standalone character header line e.g. "NARRATOR (V.O.)" or "VISUAL:" (empty body) before next line
    if (/^(?:visual|b[\s\-]?roll|camera|shot|on[\s\-]?screen|sfx|music)\s*:?$/i.test(cleanForHeader)) {
      strippedCueCount++;
      screenplaySignals += 2;
      continue;
    }
    if (
      CHARACTER_HEADER_RE.test(cleanForHeader) &&
      cleanForHeader === cleanForHeader.toUpperCase() &&
      cleanForHeader.split(/\s+/).length <= 5 &&
      nextLine.length > 0
    ) {
      visualCues.push(`Speaker: ${cleanForHeader.replace(/:$/, '')}`);
      strippedCueCount++;
      screenplaySignals++;
      continue;
    }

    const processed = processCandidateLine(rawLine, visualCues);
    strippedCueCount += processed.cueCountDelta;
    screenplaySignals += processed.screenplaySignalDelta;

    if (processed.spoken) {
      spokenLines.push(processed.spoken);
    }
  }

  const spokenScript = spokenLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const dedupedCues = Array.from(new Set(visualCues.filter((c) => c.length >= 2))).slice(0, 200);

  return {
    spokenScript,
    visualCues: dedupedCues,
    isScreenplay: screenplaySignals >= 2,
    strippedCueCount,
  };
}

/**
 * Computes real-time word count, spoken duration, and projected scene count.
 * Vertical 9:16 cuts faster (~13 words/scene) than horizontal 16:9 (~20 words/scene).
 */
export function estimateScriptMetrics(
  rawScript: string,
  aspectRatio: AspectRatio,
): ScriptMetrics {
  const trimmed = (rawScript || '').trim();
  const rawWordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const parsed = parseUniversalScript(trimmed);
  const spokenWordCount = parsed.spokenScript
    ? parsed.spokenScript.split(/\s+/).filter(Boolean).length
    : 0;

  const wps = aspectRatio === '9:16' ? 2.75 : 2.55;
  const estimatedDurationSec = spokenWordCount > 0 ? Math.max(2, Math.round(spokenWordCount / wps)) : 0;

  const wordsPerScene = aspectRatio === '9:16' ? 13 : 20;
  const projectedScenes =
    spokenWordCount === 0 ? 0 : Math.max(1, Math.ceil(spokenWordCount / wordsPerScene));
  const projectedChapters = spokenWordCount > 320 ? Math.ceil(spokenWordCount / 320) : spokenWordCount > 0 ? 1 : 0;

  return {
    rawWordCount,
    spokenWordCount,
    estimatedDurationSec,
    projectedScenes,
    projectedChapters,
    isScreenplay: parsed.isScreenplay,
    visualCues: parsed.visualCues,
    strippedCueCount: parsed.strippedCueCount,
    isQuoteMarkup: !!parsed.isQuoteMarkup,
    narrationLineCount: parsed.narrationLineCount ?? 0,
    sfxCount: parsed.sfxCues?.length ?? 0,
  };
}
