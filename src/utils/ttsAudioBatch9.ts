export interface VoicePresetProfile {
  id: string;
  label: string;
  voiceName: string;
  voiceStyle: string;
  speechRate: number;
  targetAudience: string;
}

export interface SingleSceneRerenderRequest {
  sceneId: string;
  rawText: string;
  ttsReadyText: string;
  voiceName: string;
  voiceStyle: string;
  speechRate: number;
}

export interface VoiceTakeAB {
  id: 'take-a' | 'take-b';
  label: string;
  audioBase64: string;
  durationSec: number;
  createdAtIso: string;
}

export interface SceneVoiceTakesState {
  activeTakeId: 'take-a' | 'take-b' | null;
  takes: VoiceTakeAB[];
}

export const DEFAULT_INDIAN_PRONUNCIATION_RULES: Record<string, string> = {
  JioStar: 'Jio Star',
  BCCI: 'B C C I',
  SEBI: 'Sebi',
  RBI: 'R B I',
  IPL: 'I P L',
  CCI: 'C C I',
  Cr: 'crore',
};

// 41. Phonetic Number Pre-Processor
export function preprocessNumbersForTts(raw: string): string {
  let out = (raw || '').trim();
  out = out.replace(/₹\s*(\d[\d,.]*)\s*(?:Cr\.?|crores?)\b/gi, '$1 crore rupees');
  out = out.replace(/₹\s*(\d[\d,.]*)\s*(?:L|lakhs?)\b/gi, '$1 lakh rupees');
  out = out.replace(/₹\s*(\d[\d,.]*)/g, '$1 rupees');
  out = out.replace(/\$\s*(\d[\d,.]*)\s*T\b/gi, '$1 trillion dollars');
  out = out.replace(/\$\s*(\d[\d,.]*)\s*B\b/gi, '$1 billion dollars');
  out = out.replace(/\$\s*(\d[\d,.]*)\s*M\b/gi, '$1 million dollars');
  out = out.replace(/\b(\d[\d,.]*)\s*B\b/g, '$1 billion');
  out = out.replace(/\b(\d[\d,.]*)\s*%/g, '$1 percent');
  return out.replace(/\s{2,}/g, ' ').trim();
}

// 42. Custom Indian Pronunciation Dictionary UI Helper
export function upsertPronunciationRule(
  dict: Record<string, string>,
  term: string,
  spoken: string,
): Record<string, string> {
  const k = term.trim();
  const v = spoken.trim();
  if (!k || !v) return { ...dict };
  return { ...dict, [k]: v };
}

export function applyPronunciationDictionary(
  text: string,
  dict: Record<string, string> = DEFAULT_INDIAN_PRONUNCIATION_RULES,
): string {
  let out = text || '';
  for (const [term, spoken] of Object.entries(dict)) {
    if (!term.trim() || !spoken.trim()) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'g'), spoken);
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

// 43. Calm Indian Documentary Voice Preset
export const CALM_INDIAN_DOC_VOICE_PRESET: VoicePresetProfile = {
  id: 'calm-indian-documentary',
  label: 'Calm Indian Documentary',
  voiceName: 'Charon',
  voiceStyle: 'Calm, serious, steady Indian business documentary narrator with crisp diction and measured pauses.',
  speechRate: 0.96,
  targetAudience: '35-44 Indian professionals & investors',
};

// 44. Single-Word / Single-Scene Audio Re-Render Planner
export function buildSingleSceneRerenderRequest(input: {
  sceneId: string;
  text: string;
  pronunciationDict?: Record<string, string>;
  preset?: VoicePresetProfile;
}): SingleSceneRerenderRequest {
  const preset = input.preset || CALM_INDIAN_DOC_VOICE_PRESET;
  const withNumbers = preprocessNumbersForTts(input.text);
  const ttsReadyText = applyPronunciationDictionary(
    withNumbers,
    input.pronunciationDict || DEFAULT_INDIAN_PRONUNCIATION_RULES,
  );
  return {
    sceneId: input.sceneId,
    rawText: input.text,
    ttsReadyText,
    voiceName: preset.voiceName,
    voiceStyle: preset.voiceStyle,
    speechRate: preset.speechRate,
  };
}

// 45. Multi-Take Voiceover A/B (2 takes per scene)
export function recordVoiceTakeAB(
  current: SceneVoiceTakesState,
  take: { audioBase64: string; durationSec: number; label?: string },
): SceneVoiceTakesState {
  const hasA = current.takes.some((t) => t.id === 'take-a');
  const nextId: 'take-a' | 'take-b' = !hasA ? 'take-a' : current.takes.length < 2 ? 'take-b' : 'take-b';
  const entry: VoiceTakeAB = {
    id: nextId,
    label: take.label || (nextId === 'take-a' ? 'Take A' : 'Take B'),
    audioBase64: take.audioBase64,
    durationSec: Number(Math.max(0.2, take.durationSec).toFixed(2)),
    createdAtIso: new Date().toISOString(),
  };
  const others = current.takes.filter((t) => t.id !== nextId);
  const takes = [...others, entry].sort((a, b) => a.id.localeCompare(b.id));
  return { activeTakeId: nextId, takes };
}

export function selectActiveVoiceTake(
  current: SceneVoiceTakesState,
  takeId: 'take-a' | 'take-b',
): SceneVoiceTakesState {
  if (!current.takes.some((t) => t.id === takeId)) return current;
  return { ...current, activeTakeId: takeId };
}
