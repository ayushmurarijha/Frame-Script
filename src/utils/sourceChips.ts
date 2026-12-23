import type { QuoteSfxCue } from './quoteMarkup.ts';

/**
 * Pulls "Source: <name>" tags out of visual hints so they can be shown on screen as a
 * small credit chip while the matching line is spoken. Works on the hint text only; the
 * hint itself is still passed to the storyboard unchanged.
 */
const SOURCE_RE = /\bsources?\s*[:：]\s*([^;|\n]+)/i;
const MAX_CHIP_CHARS = 54;

export function extractSourceLabel(hint: string): string | null {
  const m = SOURCE_RE.exec(hint || '');
  if (!m) return null;
  let label = m[1].replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  if (!label) return null;
  if (label.length > MAX_CHIP_CHARS) {
    label = label.slice(0, MAX_CHIP_CHARS - 1).replace(/[\s,&/-]+\S*$/, '') + '…';
  }
  return label;
}

/** Source tags found in visual hints, anchored by the narration word index of the hint. */
export function collectSourceCues(hints: string[], anchors: number[]): QuoteSfxCue[] {
  const out: QuoteSfxCue[] = [];
  hints.forEach((hint, i) => {
    const label = extractSourceLabel(hint);
    if (label) out.push({ text: label, wordIndex: anchors[i] ?? 0 });
  });
  return out;
}
