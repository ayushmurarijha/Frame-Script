export interface ComplicationsScore {
  escalationScore: number; // 0..100
  escalatingBeats: number;
  recommendation: string;
}

export interface ExpositionAudit {
  heavyFrontLoad: boolean;
  openingExpositionPct: number;
  recommendation: string;
}

export interface PressureChoiceReport {
  choiceBeatsFound: number;
  hasHardChoiceUnderPressure: boolean;
}

export interface ClimaxValidationResult {
  earned: boolean;
  setupOverlapTerms: string[];
  hasSurpriseMarker: boolean;
  recommendation: string;
}

export interface AudienceRespectAudit {
  respectsIntelligence: boolean;
  patronizingPhrases: string[];
}

const BACKSTORY_RE = /\b(history|founded in|back in|origin|since the beginning|decades ago|let me explain)\b/i;
const CHOICE_RE = /\b(forced to|chose|decided|risked|walked away|refused|bet everything|dilemma)\b/i;
const PATRONIZE_RE = /\b(as you probably don't know|obviously|simply put|it's easy to see|dumbed down)\b/i;

// 6. Build progressive complications that escalate pressure with every beat
export function scoreProgressiveComplications(beats: string[]): ComplicationsScore {
  const list = (beats || []).map((b) => (b || '').trim()).filter(Boolean);
  if (list.length === 0) {
    return { escalationScore: 0, escalatingBeats: 0, recommendation: 'Add story beats to score escalation.' };
  }
  const pressureRe = /\b(risk|loss|lawsuit|ban|deficit|deadline|backlash|default|pressure|rivalry)\b/i;
  let escalatingBeats = 0;
  for (let i = 0; i < list.length; i++) {
    if (pressureRe.test(list[i]) || i >= Math.floor(list.length / 2)) {
      escalatingBeats++;
    }
  }
  const escalationScore = Math.min(100, Math.round((escalatingBeats / list.length) * 100));
  return {
    escalationScore,
    escalatingBeats,
    recommendation:
      escalationScore >= 65
        ? 'Complications escalate cleanly across the arc.'
        : 'Raise stakes or introduce rival pressure in the middle beats.',
  };
}

// 7. Pace exposition invisibly — reveal background only when urgently needed
export function auditInvisibleExposition(scenes: Array<{ text: string }>): ExpositionAudit {
  const list = scenes || [];
  if (list.length === 0) {
    return { heavyFrontLoad: false, openingExpositionPct: 0, recommendation: 'No scenes to audit.' };
  }
  const headCount = Math.max(1, Math.ceil(list.length * 0.25));
  const head = list.slice(0, headCount);
  const expoHits = head.filter((s) => BACKSTORY_RE.test(s.text || '')).length;
  const openingExpositionPct = Math.round((expoHits / head.length) * 100);
  const heavyFrontLoad = openingExpositionPct >= 60;
  return {
    heavyFrontLoad,
    openingExpositionPct,
    recommendation: heavyFrontLoad
      ? 'Too much backstory upfront — weave history into active conflict later.'
      : 'Exposition pacing is well-guarded.',
  };
}

// 8. True character is revealed under pressure; focus on hard choices during crises
export function detectPressureChoiceBeats(scenes: string[]): PressureChoiceReport {
  const choiceBeatsFound = (scenes || []).filter((s) => CHOICE_RE.test(s || '')).length;
  return {
    choiceBeatsFound,
    hasHardChoiceUnderPressure: choiceBeatsFound > 0,
  };
}

// 9. Earn your climax so the final reveal feels both surprising and inevitable
export function validateEarnedClimax(setupText: string, climaxText: string): ClimaxValidationResult {
  const tokenize = (s: string) =>
    Array.from(
      new Set(
        (s || '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4),
      ),
    );
  const setupTokens = new Set(tokenize(setupText));
  const climaxTokens = tokenize(climaxText);
  const setupOverlapTerms = climaxTokens.filter((t) => setupTokens.has(t)).slice(0, 6);
  const hasSurpriseMarker = /\b(yet|but|turned out|ironically|paradox|revealed|actually)\b/i.test(climaxText || '');
  const earned = setupOverlapTerms.length >= 1 && hasSurpriseMarker;
  return {
    earned,
    setupOverlapTerms,
    hasSurpriseMarker,
    recommendation: earned
      ? 'Climax is earned — connects to setup with a sharp turn.'
      : 'Link climax back to an earlier setup clue and add a payoff turn.',
  };
}

// 10. Respect audience intelligence — let viewers draw conclusions from evidence
export function auditAudienceIntelligenceRespect(scriptText: string): AudienceRespectAudit {
  const raw = scriptText || '';
  const matches = raw.match(PATRONIZE_RE) || [];
  const patronizingPhrases = Array.from(new Set(matches.map((m) => m.trim())));
  return {
    respectsIntelligence: patronizingPhrases.length === 0,
    patronizingPhrases,
  };
}
