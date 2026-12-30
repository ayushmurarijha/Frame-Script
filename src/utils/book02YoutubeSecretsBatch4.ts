export interface BannerValueAudit {
  hasValueProp: boolean;
  hasSchedule: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface ChannelTrailerOutline {
  targetMaxSec: 60;
  estimatedSec: number;
  beats: Array<{ label: string; line: string }>;
}

export interface HomepagePlaylistEntry {
  id: string;
  title: string;
  role: 'start-here' | 'core-series' | 'deep-dive';
  videoCount: number;
}

export interface IdeaBankEntry {
  id: string;
  prompt: string;
  source: 'comment' | 'spark' | 'search';
  status: 'raw' | 'validated' | 'scripted';
}

export interface SustainableCadenceReport {
  uploadsPerMonth: number;
  burnoutRisk: 'low' | 'moderate' | 'high';
  recommendation: string;
}

// 16. Optimize channel banner to state value proposition and upload schedule
export function auditChannelBannerValue(bannerText: string): BannerValueAudit {
  const clean = (bannerText || '').trim().toLowerCase();
  const hasValueProp = /\b(help|learn|case study|breakdown|guide|invest|finance|hindi|hinglish)\b/.test(clean);
  const hasSchedule = /\b(every|weekly|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|new video)\b/.test(clean);
  const score = (hasValueProp ? 60 : 0) + (hasSchedule ? 40 : 0);
  return {
    hasValueProp,
    hasSchedule,
    score,
    recommendation:
      score === 100
        ? 'Banner clearly communicates both outcome and upload cadence.'
        : 'Add a clear viewer outcome and a predictable upload schedule to your banner.',
  };
}

// 17. Create a focused channel trailer pitching the channel's benefit in under 60 seconds
export function buildChannelTrailerOutline(input: {
  channelName: string;
  promise: string;
  starterVideoTitle: string;
}): ChannelTrailerOutline {
  const beats: ChannelTrailerOutline['beats'] = [
    { label: 'Hook (0-10s)', line: `Most people miss why ${input.promise.toLowerCase()}.` },
    { label: 'Promise (10-25s)', line: `${input.channelName} breaks down real business & money mechanics in plain Hinglish.` },
    { label: 'Proof (25-45s)', line: 'Backed by filings, numbers, and visual case studies—zero fluff.' },
    { label: 'Start Here (45-58s)', line: `Begin with "${input.starterVideoTitle}" and subscribe for weekly episodes.` },
  ];
  const words = beats.reduce((sum, b) => sum + b.line.split(/\s+/).length, 0);
  return {
    targetMaxSec: 60,
    estimatedSec: Math.min(59, Math.max(20, Math.round(words / 2.5))),
    beats,
  };
}

// 18. Use curated playlists on your homepage so newcomers know where to start
export function orderHomepagePlaylists(playlists: HomepagePlaylistEntry[]): HomepagePlaylistEntry[] {
  const rank: Record<HomepagePlaylistEntry['role'], number> = {
    'start-here': 0,
    'core-series': 1,
    'deep-dive': 2,
  };
  return [...(playlists || [])].sort((a, b) => rank[a.role] - rank[b.role] || b.videoCount - a.videoCount);
}

// 19. Maintain a living idea bank capturing viewer questions and daily sparks
export function addIdeaBankEntry(
  bank: IdeaBankEntry[],
  entry: Omit<IdeaBankEntry, 'status'> & { status?: IdeaBankEntry['status'] },
): IdeaBankEntry[] {
  const normalized: IdeaBankEntry = {
    id: entry.id,
    prompt: entry.prompt.trim(),
    source: entry.source,
    status: entry.status ?? 'raw',
  };
  return [...bank.filter((item) => item.id !== normalized.id), normalized];
}

export function filterIdeaBankByStatus(
  bank: IdeaBankEntry[],
  status: IdeaBankEntry['status'],
): IdeaBankEntry[] {
  return bank.filter((item) => item.status === status);
}

// 20. Commit to a sustainable upload schedule
export function evaluateSustainableCadence(
  uploadsInLast30Days: number,
  reportedFatigue: boolean,
): SustainableCadenceReport {
  const uploadsPerMonth = Math.max(0, uploadsInLast30Days);
  if (reportedFatigue || uploadsPerMonth > 8) {
    return {
      uploadsPerMonth,
      burnoutRisk: 'high',
      recommendation: 'Scale back to 1–2 high-craft uploads/week or batch scripts to protect longevity.',
    };
  }
  if (uploadsPerMonth >= 4) {
    return {
      uploadsPerMonth,
      burnoutRisk: 'low',
      recommendation: 'Sustainable weekly cadence — maintain packaging QA before increasing volume.',
    };
  }
  return {
    uploadsPerMonth,
    burnoutRisk: 'moderate',
    recommendation: 'Light cadence — lock a recurring weekly slot to build habit momentum.',
  };
}
