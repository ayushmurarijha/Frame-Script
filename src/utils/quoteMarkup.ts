/**
 * Quote markup for scripts, so the app never has to guess what a line is:
 *
 *   'single quotes'      narration (spoken by the voiceover)
 *   "double quotes"      visual hint (what the scene should show)
 *   '''triple quotes'''  sound effect (played at the start of the scene)
 *
 * Text outside quotes is ignored, so it can be used for private notes.
 * Hints and effects belong to the narration line that FOLLOWS them
 * (or to the last line when they come at the very end).
 */

export interface QuoteSfxCue {
  text: string;
  /** Number of narration words that come before this cue in the script. */
  wordIndex: number;
}

export interface QuoteMarkupResult {
  narrationLines: string[];
  spokenScript: string;
  visualCues: string[];
  /** Same order and length as visualCues. */
  visualCueAnchors: number[];
  sfxCues: QuoteSfxCue[];
}

const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;
const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** An opening quote must start the text or follow whitespace/punctuation, never sit inside a word. */
function canOpenAt(text: string, i: number): boolean {
  if (i === 0) return true;
  return /[\s([{>:;,\-–—]/.test(text[i - 1]);
}

/**
 * A single quote closes narration only when the rest of the line is empty or starts another
 * quoted item. That keeps apostrophes ("it's", "the dogs' bowl") inside the narration.
 */
function closesSingleAt(text: string, i: number): boolean {
  if (text[i] !== "'" && text[i] !== '’') return false;
  if (i === 0 || /\s/.test(text[i - 1])) return false;
  let j = i + 1;
  while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
  return j >= text.length || text[j] === '\n' || /["'“‘]/.test(text[j]);
}

export function parseQuoteMarkup(raw: string): QuoteMarkupResult | null {
  const text = (raw || '').replace(/\r\n/g, '\n');
  const n = text.length;
  const narrationLines: string[] = [];
  const visualCues: string[] = [];
  const visualCueAnchors: number[] = [];
  const sfxCues: QuoteSfxCue[] = [];
  let words = 0;

  let i = 0;
  while (i < n) {
    const ch = text[i];

    if (text.startsWith("'''", i) && canOpenAt(text, i)) {
      const end = text.indexOf("'''", i + 3);
      if (end > i + 3) {
        const cue = clean(text.slice(i + 3, end));
        if (cue) sfxCues.push({ text: cue, wordIndex: words });
        i = end + 3;
        continue;
      }
    }

    if ((ch === '"' || ch === '“') && canOpenAt(text, i)) {
      let end = -1;
      for (let j = i + 1; j < n; j++) {
        if (text[j] === '"' || text[j] === '”') {
          end = j;
          break;
        }
      }
      if (end > i + 1) {
        const cue = clean(text.slice(i + 1, end));
        if (cue) {
          visualCues.push(cue);
          visualCueAnchors.push(words);
        }
        i = end + 1;
        continue;
      }
    }

    if ((ch === "'" || ch === '‘') && canOpenAt(text, i) && i + 1 < n && !/\s/.test(text[i + 1])) {
      let end = -1;
      for (let j = i + 1; j < n; j++) {
        if (closesSingleAt(text, j)) {
          end = j;
          break;
        }
      }
      if (end > i + 1) {
        const line = clean(text.slice(i + 1, end));
        if (line) {
          narrationLines.push(line);
          words += countWords(line);
        }
        i = end + 1;
        continue;
      }
    }

    i++;
  }

  if (narrationLines.length === 0) return null;
  return {
    narrationLines,
    spokenScript: narrationLines.join('\n\n'),
    visualCues,
    visualCueAnchors,
    sfxCues,
  };
}

/**
 * True when the script is written in quote markup: most non-empty lines start and end with a quote
 * and at least one narration line exists. Ordinary scripts with a bit of dialogue stay in normal mode.
 */
export function isQuoteMarkupScript(raw: string): boolean {
  const lines = (raw || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;
  const wrapped = lines.filter((l) => /^(?:'''|["'“‘])/.test(l) && /["'”’]$/.test(l)).length;
  if (wrapped / lines.length < 0.6) return false;
  return parseQuoteMarkup(raw) !== null;
}

export function parseQuoteMarkupIfPresent(raw: string): QuoteMarkupResult | null {
  return isQuoteMarkupScript(raw) ? parseQuoteMarkup(raw) : null;
}

/** Chapter index for a cue, given each chapter's word count in order. */
export function chapterForWordIndex(chapterWordCounts: number[], wordIndex: number): number {
  let start = 0;
  for (let c = 0; c < chapterWordCounts.length; c++) {
    const end = start + chapterWordCounts[c];
    if (wordIndex < end) return c;
    start = end;
  }
  return Math.max(0, chapterWordCounts.length - 1);
}

/**
 * Places sound-effect cues on generated scenes. The storyboard may rephrase or slightly
 * shorten narration, so positions are matched by relative word offset.
 */
export function assignSfxToScenes(
  scenes: Array<{ id: string; narration: string }>,
  cues: QuoteSfxCue[],
  scriptWordCount: number,
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  if (scenes.length === 0 || cues.length === 0) return result;

  const counts = scenes.map((s) => countWords(s.narration));
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return result;
  const scale = scriptWordCount > 0 ? total / scriptWordCount : 1;

  const starts: number[] = [];
  let acc = 0;
  for (const c of counts) {
    starts.push(acc);
    acc += c;
  }

  for (const cue of cues) {
    const pos = cue.wordIndex * scale;
    let target = scenes.length - 1;
    if (pos < total) {
      target = 0;
      for (let k = 0; k < scenes.length; k++) {
        if (starts[k] <= pos) target = k;
        else break;
      }
    }
    const id = scenes[target].id;
    result.set(id, [...(result.get(id) ?? []), cue.text]);
  }
  return result;
}
