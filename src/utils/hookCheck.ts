const WORDS_FOR_HOOK = 75;
const countWords = (t: string): number => t.split(/\s+/).filter(Boolean).length;

export type HookSeverity = 'bad' | 'warn' | 'good';
export interface HookFinding {
  severity: HookSeverity;
  message: string;
}
export interface HookReport {
  findings: HookFinding[];
  /** 0-100, a rough guide only. */
  score: number;
  firstWords: number;
}

// Openers that make people leave: they spend the first seconds on nothing.
const FILLER_OPENERS = [
  /\b(namaste|namaskar|hello|hi|hey|welcome|swagat)\b/i,
  /\b(dosto|doston|friends|guys|everyone|sabhi)\b/i,
  /\b(aaj ke video|aaj ki video|in today'?s video|is video mein|is video me|aaj hum|today we)\b/i,
  /\b(like|subscribe|share|bell icon|channel)\b/i,
];

const TENSION_WORDS =
  /\b(kyun|kyu|kaise|kaun|kya|why|how|what|but|lekin|magar|par|phir bhi|secret|raaz|sach|jhooth|ghata|nuksan|loss|crash|gir|barbaad|paradox|surprising|shocking|hairan|\?)\b|\?/i;

export function checkHook(spokenScript: string): HookReport {
  const words = (spokenScript || '').split(/\s+/).filter(Boolean);
  const hook = words.slice(0, WORDS_FOR_HOOK).join(' ');
  const findings: HookFinding[] = [];
  let score = 100;

  if (words.length === 0) return { findings: [], score: 0, firstWords: 0 };

  // Only the very first sentence/opening decides if people stay.
  const opening = words.slice(0, 18).join(' ');
  if (FILLER_OPENERS.some((re) => re.test(opening))) {
    findings.push({
      severity: 'bad',
      message:
        'Opening mein greeting / "aaj ke video" / subscribe jaisa filler hai. Pehle 5 second mein seedha sabse hairaan karne wala fact ya sawaal rakhein.',
    });
    score -= 35;
  }

  if (!/\d/.test(hook)) {
    findings.push({
      severity: 'warn',
      message: 'Pehle 75 words mein koi number nahi hai. Ek pakka number (₹, %, saal) hook ko believable banata hai.',
    });
    score -= 15;
  }

  if (!TENSION_WORDS.test(hook)) {
    findings.push({
      severity: 'warn',
      message: 'Hook mein sawaal ya contradiction nahi dikh raha ("lekin", "kyun", "kaise"). Viewer ko ek adhura sawaal chahiye.',
    });
    score -= 15;
  }

  const firstSentence = hook.split(/(?<=[.!?।])\s+/)[0] || hook;
  const fsWords = countWords(firstSentence);
  if (fsWords > 25) {
    findings.push({
      severity: 'warn',
      message: `Pehla sentence ${fsWords} words ka hai. 25 words se chhota rakhein taaki pehli saans mein baat pahunch jaye.`,
    });
    score -= 10;
  }

  const sentencesIn30s = hook.split(/(?<=[.!?।])\s+/).filter(Boolean).length;
  if (words.length >= 40 && sentencesIn30s < 3) {
    findings.push({
      severity: 'warn',
      message: 'Pehle ~30 second mein bahut kam sentences hain. Chhote, tez sentences retention ke liye behtar hain.',
    });
    score -= 10;
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'good',
      message: 'Hook mein seedha fact, number aur adhura sawaal dikh raha hai. Achha opening hai.',
    });
  }

  return { findings, score: Math.max(0, score), firstWords: Math.min(words.length, WORDS_FOR_HOOK) };
}
