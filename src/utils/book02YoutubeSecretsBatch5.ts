export interface TeachingFirstAudit {
  teachingSharePct: number;
  pitchSharePct: number;
  leadsWithTeaching: boolean;
  recommendation: string;
}

export interface TargetedCommentCta {
  question: string;
  hasSingleQuestion: boolean;
  promptLine: string;
}

export interface SponsorBrandFitAudit {
  brandName: string;
  approved: boolean;
  riskLevel: 'low' | 'medium' | 'high';
  reasons: string[];
}

export interface AutocompleteQueryItem {
  query: string;
  intent: 'how-to' | 'comparison' | 'cost-value' | 'general';
}

export interface TentpoleCoveragePlan {
  eventName: string;
  eventDateIso: string;
  windows: Array<{ phase: 'pre-event' | 'live-day' | 'post-mortem'; offsetDays: number; angle: string }>;
}

// 21. Lead with generous teaching before pitching products or services
export function evaluateTeachingFirstRatio(
  teachingSec: number,
  pitchSec: number,
  firstPitchAtSec: number,
  totalDurationSec: number,
): TeachingFirstAudit {
  const safeTotal = Math.max(1, totalDurationSec);
  const teach = Math.max(0, teachingSec);
  const pitch = Math.max(0, pitchSec);
  const teachingSharePct = Number(Math.min(100, (teach / safeTotal) * 100).toFixed(1));
  const pitchSharePct = Number(Math.min(100, (pitch / safeTotal) * 100).toFixed(1));
  const leadsWithTeaching = firstPitchAtSec >= safeTotal * 0.65 && teachingSharePct >= 80;

  return {
    teachingSharePct,
    pitchSharePct,
    leadsWithTeaching,
    recommendation: leadsWithTeaching
      ? 'Teaching-first pacing verified — trust is earned before any ask.'
      : 'Move any sponsor/product mention later in the video and expand core teaching first.',
  };
}

// 22. Use clear, specific calls to action (ask one targeted comment question)
export function buildTargetedCommentCta(topic: string, debateChoiceA: string, debateChoiceB: string): TargetedCommentCta {
  const cleanTopic = (topic || 'this case study').trim();
  const a = (debateChoiceA || 'Option A').trim();
  const b = (debateChoiceB || 'Option B').trim();
  const question = `For ${cleanTopic}, which matters more long-term: ${a} or ${b}?`;
  return {
    question,
    hasSingleQuestion: (question.match(/\?/g) || []).length === 1,
    promptLine: `${question} Drop your take below.`,
  };
}

// 23. Say no to off-brand sponsorships that erode long-term subscriber trust
export function auditSponsorBrandFit(input: {
  brandName: string;
  alignsWithNiche: boolean;
  hasRegulatoryOrScamRisk: boolean;
  disclosesClearly: boolean;
}): SponsorBrandFitAudit {
  const reasons: string[] = [];
  if (!input.alignsWithNiche) reasons.push('Sponsor does not match your core audience niche.');
  if (input.hasRegulatoryOrScamRisk) reasons.push('High compliance/reputation risk — decline sponsor.');
  if (!input.disclosesClearly) reasons.push('Missing clear sponsorship/affiliate disclosure.');

  const approved = !input.hasRegulatoryOrScamRisk && input.alignsWithNiche && input.disclosesClearly;
  const riskLevel: SponsorBrandFitAudit['riskLevel'] =
    input.hasRegulatoryOrScamRisk ? 'high' : !approved ? 'medium' : 'low';

  return { brandName: input.brandName.trim(), approved, riskLevel, reasons };
}

// 24. Study YouTube's autocomplete bar to find exact phrases real people search for
export function extractAutocompleteQueries(rawSuggestions: string[]): AutocompleteQueryItem[] {
  const seen = new Set<string>();
  const items: AutocompleteQueryItem[] = [];

  for (const raw of rawSuggestions || []) {
    const q = raw.trim().replace(/\s+/g, ' ');
    if (!q) continue;
    const key = q.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let intent: AutocompleteQueryItem['intent'] = 'general';
    if (/\b(how|kaise|tutorial)\b/i.test(key)) intent = 'how-to';
    else if (/\b(vs|versus|compare|difference)\b/i.test(key)) intent = 'comparison';
    else if (/\b(price|cost|valuation|salary|fees|worth)\b/i.test(key)) intent = 'cost-value';

    items.push({ query: q, intent });
  }
  return items;
}

// 25. Use "tentpole" events strategically
export function planTentpoleCoverage(eventName: string, eventDateIso: string): TentpoleCoveragePlan {
  const cleanName = (eventName || 'Industry Event').trim();
  return {
    eventName: cleanName,
    eventDateIso: (eventDateIso || '').trim(),
    windows: [
      { phase: 'pre-event', offsetDays: -5, angle: `What to watch & stakes before ${cleanName}` },
      { phase: 'live-day', offsetDays: 0, angle: `Fastest breakdown of ${cleanName}` },
      { phase: 'post-mortem', offsetDays: 3, angle: `Second-order winners & hidden losers from ${cleanName}` },
    ],
  };
}
