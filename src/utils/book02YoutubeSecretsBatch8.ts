export interface FillerTrimPlan {
  fillerMatches: string[];
  estimatedSavedSec: number;
  cleanedText: string;
}

export interface ActiveViewTrustReport {
  trustScore: number; // 0..100
  tier: 'high-trust' | 'building-trust' | 'vanity-heavy';
  recommendation: string;
}

export interface LeadMagnetOffer {
  magnetTitle: string;
  format: 'checklist' | 'template' | 'cheat-sheet';
  ctaLine: string;
}

export interface NativeTeasers {
  xPost: string;
  linkedinPost: string;
  instagramCaption: string;
}

export interface ChapterInput {
  startSec: number;
  title: string;
}

const FILLER_RE = /\b(?:um+|uh+|basically|actually|literally|you\s+know|sort\s+of|kind\s+of)\b/gi;

// 36. Cut pauses, mistakes, and filler words to double perceived professionalism
export function planFillerAndPauseTrims(
  transcript: string,
  deadAirGapCount = 0,
  avgExcessGapSec = 0.4,
): FillerTrimPlan {
  const raw = (transcript || '').trim();
  const fillerMatches = Array.from(new Set((raw.match(FILLER_RE) || []).map((m) => m.toLowerCase())));
  const cleanedText = raw.replace(FILLER_RE, ' ').replace(/\s{2,}/g, ' ').trim();
  const fillerSavedSec = fillerMatches.length * 0.4;
  const gapSavedSec = Math.max(0, deadAirGapCount) * Math.max(0, avgExcessGapSec);
  return {
    fillerMatches,
    estimatedSavedSec: Number((fillerSavedSec + gapSavedSec).toFixed(1)),
    cleanedText,
  };
}

// 37. Focus on active views, watch time, and trust rather than vanity subscriber totals
export function scoreActiveViewTrust(input: {
  avgPctViewed: number;
  engagedCommentRatePct: number;
  returningSharePct: number;
}): ActiveViewTrustReport {
  const apv = Math.min(100, Math.max(0, input.avgPctViewed));
  const comments = Math.min(2, Math.max(0, input.engagedCommentRatePct));
  const returning = Math.min(100, Math.max(0, input.returningSharePct));
  const trustScore = Math.round(apv * 0.45 + (comments / 2) * 25 + returning * 0.3);
  const tier: ActiveViewTrustReport['tier'] =
    trustScore >= 65 ? 'high-trust' : trustScore >= 40 ? 'building-trust' : 'vanity-heavy';
  return {
    trustScore,
    tier,
    recommendation:
      tier === 'high-trust'
        ? 'Strong watch depth and community trust — prioritize compounding formats.'
        : 'Focus on retention and targeted comment prompts rather than subscriber chasing.',
  };
}

// 38. Build an email list alongside YouTube using a free checklist or guide
export function buildLeadMagnetOffer(
  videoTopic: string,
  format: LeadMagnetOffer['format'] = 'checklist',
): LeadMagnetOffer {
  const topic = (videoTopic || 'Finance Breakdown').trim();
  const magnetTitle = `${topic} — 1-Page ${format.replace('-', ' ')}`;
  return {
    magnetTitle,
    format,
    ctaLine: `Grab the free "${magnetTitle}" from the pinned link to apply every step.`,
  };
}

// 39. Promote new videos with native teasers on Instagram, LinkedIn, or X
export function buildNativeCrossPostTeasers(input: {
  title: string;
  keyStat: string;
  url: string;
}): NativeTeasers {
  const cleanTitle = (input.title || 'New Breakdown').trim();
  const stat = (input.keyStat || 'key data').trim();
  const url = (input.url || '').trim();
  return {
    xPost: `${cleanTitle} — ${stat}. Full breakdown: ${url}`.trim(),
    linkedinPost: `Most miss this about ${cleanTitle.toLowerCase()}: ${stat}.\n\nFull case study & sources: ${url}`.trim(),
    instagramCaption: `${cleanTitle} (${stat}) — save this for later. Link in bio / story. ${url}`.trim(),
  };
}

// 40. Use chapters/timestamps on long tutorials to boost satisfaction and search visibility
export function formatYouTubeChapters(chapters: ChapterInput[]): string {
  const normalized = [...(chapters || [])]
    .map((c) => ({ startSec: Math.max(0, Math.floor(c.startSec)), title: c.title.trim() || 'Section' }))
    .sort((a, b) => a.startSec - b.startSec);

  if (normalized.length === 0 || normalized[0].startSec > 0) {
    normalized.unshift({ startSec: 0, title: 'Hook & Overview' });
  }

  return normalized
    .map((c) => {
      const mins = Math.floor(c.startSec / 60);
      const secs = c.startSec % 60;
      const stamp = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      return `${stamp} ${c.title}`;
    })
    .join('\n');
}
