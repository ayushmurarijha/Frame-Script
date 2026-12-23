/**
 * Sentence splitting that never cuts inside a number. "16.8 million" or "Rs. 5" must stay
 * together: a "." only ends a sentence when it is not between two digits and not a known
 * abbreviation.
 */
const ABBREVIATIONS = new Set(['rs', 'dr', 'mr', 'mrs', 'ms', 'st', 'vs', 'no', 'approx', 'inc', 'ltd', 'co']);

export function splitSentences(text: string): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '।') continue;
    if (ch === '.') {
      // Decimal point or thousands style number: 16.8, 1.78
      if (/\d/.test(clean[i - 1] ?? '') && /\d/.test(clean[i + 1] ?? '')) continue;
      const word = clean.slice(start, i).split(' ').pop()?.toLowerCase() ?? '';
      if (ABBREVIATIONS.has(word)) continue;
    }
    // Swallow trailing closing quotes/brackets and repeated terminators.
    let end = i + 1;
    while (end < clean.length && /[.!?।"'”’)\]]/.test(clean[end])) end++;
    if (end < clean.length && clean[end] !== ' ') continue; // no space after: inside a token
    const piece = clean.slice(start, end).trim();
    if (piece) out.push(piece);
    start = end;
    i = end - 1;
  }
  const rest = clean.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}
