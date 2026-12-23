/**
 * Voiceover, TTS & Pronunciation utilities:
 * - Inline Pause & Emphasis Tag parser ([pause 0.5s], *emphasis*)
 * - Phonetic Hint Auto-Suggester (acronyms + uncommon proper nouns)
 * - Mini Waveform Peak Generator for timeline cards
 */

export interface ParsedNarrationTags {
  /** Clean text for TTS synthesis (emphasis markers stripped, pauses converted to natural breaks). */
  ttsText: string;
  /** Clean text for on-screen subtitles (no [pause ...] tags or raw asterisks). */
  subtitleText: string;
  /** Total extra pause seconds requested via [pause Xs] tags. */
  extraPauseSec: number;
  /** Highlighted emphasis words extracted from *word* markers. */
  emphasisWords: string[];
}

const PAUSE_TAG_RE = /\[pause\s+(\d+(?:\.\d+)?)\s*s?\]/gi;
const EMPHASIS_RE = /\*([^*]+)\*/g;

/**
 * Parses [pause 0.5s] and *emphasis* markers from narration text.
 */
export function parseInlineVoiceTags(raw: string): ParsedNarrationTags {
  let extraPauseSec = 0;
  const emphasisWords: string[] = [];

  const withoutPauseForSub = (raw || '').replace(PAUSE_TAG_RE, (_m, secStr: string) => {
    const sec = Math.max(0.1, Math.min(3.0, Number(secStr) || 0.5));
    extraPauseSec += sec;
    return ' ';
  });

  const ttsWithPauses = (raw || '').replace(PAUSE_TAG_RE, (_m, secStr: string) => {
    const sec = Math.max(0.1, Math.min(3.0, Number(secStr) || 0.5));
    return sec >= 0.6 ? ' ... ... ' : ' ... ';
  });

  const subtitleText = withoutPauseForSub
    .replace(EMPHASIS_RE, (_m, inner: string) => {
      const clean = inner.trim();
      if (clean) emphasisWords.push(clean);
      return clean;
    })
    .replace(/\s+/g, ' ')
    .trim();

  const ttsText = ttsWithPauses
    .replace(EMPHASIS_RE, (_m, inner: string) => inner.trim())
    .replace(/\s+/g, ' ')
    .trim();

  return {
    ttsText,
    subtitleText,
    extraPauseSec: Number(extraPauseSec.toFixed(2)),
    emphasisWords,
  };
}

export interface PhoneticSuggestion {
  term: string;
  suggestedSpoken: string;
  reason: 'acronym' | 'proper-noun';
}

const COMMON_ACRONYMS_IGNORE = new Set(['USA', 'UK', 'TV', 'CEO', 'AI', 'IT', 'AM', 'PM', 'OK', 'VS', 'ID', 'HR', 'PR']);

/**
 * Detects all-caps acronyms (2-6 letters) and uncommon multi-syllable proper nouns
 * not yet present in pronunciation.json.
 */
export function suggestPhoneticHints(
  script: string,
  existingDict: Record<string, string> = {},
): PhoneticSuggestion[] {
  const existingKeys = new Set(Object.keys(existingDict).map((k) => k.toLowerCase()));
  const suggestions: PhoneticSuggestion[] = [];
  const seen = new Set<string>();

  // 1) All-caps acronyms (e.g. BCCI, SEBI, TRAI, FSSAI, NCLT, JioStar)
  const acronymMatches = (script || '').match(/\b[A-Z]{2,6}\b/g) || [];
  for (const term of acronymMatches) {
    const low = term.toLowerCase();
    if (COMMON_ACRONYMS_IGNORE.has(term) || existingKeys.has(low) || seen.has(low)) continue;
    seen.add(low);
    suggestions.push({
      term,
      suggestedSpoken: term.split('').join(' '),
      reason: 'acronym',
    });
  }

  // 2) CamelCase brand names or uncommon proper nouns (e.g. JioStar, PhonePe, Zomato, Swiggy, Jamnagar)
  const camelMatches = (script || '').match(/\b[A-Z][a-z]+[A-Z][A-Za-z]+\b/g) || [];
  for (const term of camelMatches) {
    const low = term.toLowerCase();
    if (existingKeys.has(low) || seen.has(low)) continue;
    seen.add(low);
    const spaced = term.replace(/([a-z])([A-Z])/g, '$1 $2');
    suggestions.push({
      term,
      suggestedSpoken: spaced,
      reason: 'proper-noun',
    });
  }

  return suggestions.slice(0, 12);
}

/**
 * Computes a compact array of normalized peak amplitudes (0..1) from an AudioBuffer
 * for rendering mini waveforms on timeline cards.
 */
export function computeWaveformPeaks(buffer: AudioBuffer, bars = 24): number[] {
  const ch = buffer.getChannelData(0);
  if (!ch || ch.length === 0) return [];
  const count = Math.max(8, Math.min(48, bars));
  const step = Math.max(1, Math.floor(ch.length / count));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < count; i++) {
    const start = i * step;
    const end = Math.min(ch.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j += 4) {
      const v = Math.abs(ch[j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number(Math.min(1, p / maxPeak).toFixed(2)));
}
