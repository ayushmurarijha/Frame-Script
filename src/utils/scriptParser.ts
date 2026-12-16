import type { AspectRatio } from '../types/video';

export interface ParsedScriptResult {
  spokenScript: string;
  visualCues: string[];
  isScreenplay: boolean;
  strippedCueCount: number;
}

export interface ScriptMetrics {
  rawWordCount: number;
  spokenWordCount: number;
  estimatedDurationSec: number;
  projectedScenes: number;
  projectedChapters: number;
  isScreenplay: boolean;
  visualCues: string[];
  strippedCueCount: number;
}

const SLUGLINE_RE = /^(?:INT\.|EXT\.|INT\.\/EXT\.|I\/E\b|SCENE\s+\d+|ACT\s+[IVX0-9]+)/i;
const TRANSITION_RE =
  /^(?:FADE\s+(?:IN|OUT|TO\s+BLACK)|CUT\s+TO|DISSOLVE\s+TO|SMASH\s+CUT\s+TO|MATCH\s+CUT\s+TO|WIPE\s+TO|TITLE\s+CARD|SUPER|ON\s+SCREEN)[\s:.\-]*$/i;
const CHARACTER_HEADER_RE =
  /^([A-Z][A-Z0-9 .'\-]{1,32})(?:\s*\((?:V\.O\.|O\.S\.|CONT'D|VO|OS|SUBTITLE|NARRATION)\))?\s*:?\s*$/;
const INLINE_SPEAKER_RE =
  /^([A-Z][A-Za-z0-9 .'\-]{1,28})\s*(?:\((?:V\.O\.|O\.S\.|CONT'D|VO|OS)\))?\s*:\s+(.+)$/;

/**
 * Universal Script & Screenplay Parser:
 * Accepts plain paragraphs or formatted screenplays and strips stage directions
 * (EXT., INT., NARRATOR (V.O.), FADE TO BLACK, [SFX], parentheticals) from spoken
 * audio while extracting them into visualCues for scene generation.
 */
export function parseUniversalScript(rawScript: string): ParsedScriptResult {
  const normalized = (rawScript || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { spokenScript: '', visualCues: [], isScreenplay: false, strippedCueCount: 0 };
  }

  const lines = normalized.split('\n');
  const spokenLines: string[] = [];
  const visualCues: string[] = [];
  let strippedCueCount = 0;
  let screenplaySignals = 0;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) {
      if (spokenLines.length > 0 && spokenLines[spokenLines.length - 1] !== '') {
        spokenLines.push('');
      }
      continue;
    }

    // Strip markdown heading hashes & bold markers
    line = line.replace(/^#{1,6}\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/__(.*?)__/g, '$1');

    // Pure bracketed direction line e.g. [FADE IN], [SFX: dramatic boom], [B-ROLL: Tokyo]
    if (/^\[[^\]]+\]$/.test(line)) {
      const inner = line.slice(1, -1).trim();
      if (inner) visualCues.push(inner);
      strippedCueCount++;
      screenplaySignals++;
      continue;
    }

    // Pure parenthetical acting beat e.g. (beat), (whispering), (looking at camera)
    if (/^\([^)]+\)$/.test(line)) {
      const inner = line.slice(1, -1).trim();
      if (inner) visualCues.push(inner);
      strippedCueCount++;
      screenplaySignals++;
      continue;
    }

    // Screenplay slugline e.g. "EXT. JAMNAGAR REFINERY - SUNSET"
    if (SLUGLINE_RE.test(line)) {
      visualCues.push(line);
      strippedCueCount++;
      screenplaySignals += 2;
      continue;
    }

    // Screenplay camera transition e.g. "FADE TO BLACK.", "CUT TO:"
    if (TRANSITION_RE.test(line)) {
      visualCues.push(line.replace(/[:.]+$/, ''));
      strippedCueCount++;
      screenplaySignals += 2;
      continue;
    }

    // Standalone character header line e.g. "NARRATOR (V.O.)" followed by dialogue on next line
    const nextLine = (lines[i + 1] || '').trim();
    if (
      CHARACTER_HEADER_RE.test(line) &&
      line === line.toUpperCase() &&
      line.split(/\s+/).length <= 5 &&
      nextLine.length > 0
    ) {
      visualCues.push(`Speaker: ${line.replace(/:$/, '')}`);
      strippedCueCount++;
      screenplaySignals++;
      continue;
    }

    // Inline speaker prefix e.g. "NARRATOR (V.O.): In 1996, everything changed."
    const inlineMatch = line.match(INLINE_SPEAKER_RE);
    if (inlineMatch) {
      const speaker = inlineMatch[1].trim();
      if (speaker === speaker.toUpperCase() || /narrator|host|voiceover|speaker/i.test(speaker)) {
        line = inlineMatch[2].trim();
        strippedCueCount++;
        screenplaySignals++;
      }
    }

    // Extract inline [bracketed] or (parenthetical) cues within spoken line
    line = line.replace(/\[([^\]]+)\]/g, (_m, cue: string) => {
      if (cue.trim()) visualCues.push(cue.trim());
      strippedCueCount++;
      screenplaySignals++;
      return ' ';
    });

    line = line.replace(/\((?:beat|pause|V\.O\.|O\.S\.|CONT'D|smiling|whispering|laughing|dramatic|SFX[^)]*|VISUAL[^)]*)\)/gi, (m) => {
      visualCues.push(m.slice(1, -1).trim());
      strippedCueCount++;
      screenplaySignals++;
      return ' ';
    });

    line = line.replace(/\s+/g, ' ').trim();
    if (line) {
      spokenLines.push(line);
    }
  }

  const spokenScript = spokenLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const dedupedCues = Array.from(new Set(visualCues.filter((c) => c.length >= 2))).slice(0, 30);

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
  };
}
