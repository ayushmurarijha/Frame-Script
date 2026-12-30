export interface TopVideoRecord {
  id: string;
  title: string;
  views: number;
  ctrPct: number;
  topicTag: string;
}

export interface TopFivePatternSummary {
  sampleSize: number;
  dominantTopic: string;
  avgCtrPct: number;
  sharedTitlePatterns: string[];
}

export type ReinvestmentCategory = 'audio' | 'lighting' | 'editing-tools';

export interface ReinvestmentPlan {
  priorityOrder: ReinvestmentCategory[];
  topRecommendation: ReinvestmentCategory;
  rationale: string;
}

export interface PeerCohortAudit {
  memberCount: number;
  weeklyCheckIns: boolean;
  raisesStandards: boolean;
  health: 'strong-cohort' | 'needs-structure' | 'isolated';
}

export interface SpamFilterResult {
  keptComments: string[];
  removedSpam: string[];
  removedCount: number;
}

export interface EarlyAdopterFeatureItem {
  feature: string;
  adopted: boolean;
  expectedLift: 'high' | 'medium' | 'low';
}

const SPAM_PATTERNS = [
  /\b(sub\s*4\s*sub|check\s+my\s+channel|free\s+crypto|whatsapp\s+signal|telegram\s+vip|guaranteed\s+returns?)\b/i,
  /https?:\/\/t\.me\/\S+/i,
];

// 41. Study your top 5 videos regularly for shared patterns in topic and title style
export function extractTopFiveVideoPatterns(videos: TopVideoRecord[]): TopFivePatternSummary {
  const topFive = [...(videos || [])]
    .sort((a, b) => b.views - a.views)
    .slice(0, 5);

  if (topFive.length === 0) {
    return { sampleSize: 0, dominantTopic: 'none', avgCtrPct: 0, sharedTitlePatterns: [] };
  }

  const topicCounts = new Map<string, number>();
  let ctrSum = 0;
  let questionCount = 0;
  let numberCount = 0;
  let colonOrDashCount = 0;

  for (const v of topFive) {
    const tag = (v.topicTag || 'general').trim().toLowerCase();
    topicCounts.set(tag, (topicCounts.get(tag) || 0) + 1);
    ctrSum += Math.max(0, v.ctrPct);
    if (/\?/.test(v.title)) questionCount++;
    if (/[$₹€£]?\d/.test(v.title)) numberCount++;
    if (/[:—–-]/.test(v.title)) colonOrDashCount++;
  }

  let dominantTopic = 'general';
  let bestCount = -1;
  topicCounts.forEach((count, tag) => {
    if (count > bestCount) {
      bestCount = count;
      dominantTopic = tag;
    }
  });

  const sharedTitlePatterns: string[] = [];
  if (numberCount >= Math.ceil(topFive.length * 0.6)) sharedTitlePatterns.push('specific-number-hook');
  if (questionCount >= Math.ceil(topFive.length * 0.5)) sharedTitlePatterns.push('curiosity-question');
  if (colonOrDashCount >= Math.ceil(topFive.length * 0.5)) sharedTitlePatterns.push('split-paradox-framing');

  return {
    sampleSize: topFive.length,
    dominantTopic,
    avgCtrPct: Number((ctrSum / topFive.length).toFixed(2)),
    sharedTitlePatterns,
  };
}

// 42. Reinvest early earnings into better audio, lighting, or editing tools
export function planCreatorReinvestment(scores: {
  audioScore: number; // 0..10
  lightingScore: number; // 0..10
  editingToolsScore: number; // 0..10
}): ReinvestmentPlan {
  const entries: Array<{ category: ReinvestmentCategory; score: number }> = [
    { category: 'audio', score: scores.audioScore },
    { category: 'lighting', score: scores.lightingScore },
    { category: 'editing-tools', score: scores.editingToolsScore },
  ];
  entries.sort((a, b) => a.score - b.score);
  const priorityOrder = entries.map((e) => e.category);
  const topRecommendation = priorityOrder[0];

  const rationaleMap: Record<ReinvestmentCategory, string> = {
    audio: 'Viewers forgive average video longer than bad audio — upgrade mic/room treatment first.',
    lighting: 'Clean key lighting improves subject separation and perceived authority on camera.',
    'editing-tools': 'Faster timeline/render tooling compounds output once audio and lighting are solid.',
  };

  return {
    priorityOrder,
    topRecommendation,
    rationale: rationaleMap[topRecommendation],
  };
}

// 43. Surround yourself with creator peers for accountability and higher standards
export function evaluatePeerAccountabilityCohort(input: {
  memberCount: number;
  weeklyCheckIns: boolean;
  sharesHonestCritique: boolean;
}): PeerCohortAudit {
  const memberCount = Math.max(0, Math.floor(input.memberCount));
  let health: PeerCohortAudit['health'] = 'isolated';
  if (memberCount >= 2 && input.weeklyCheckIns && input.sharesHonestCritique) {
    health = 'strong-cohort';
  } else if (memberCount >= 1) {
    health = 'needs-structure';
  }
  return {
    memberCount,
    weeklyCheckIns: input.weeklyCheckIns,
    raisesStandards: input.sharesHonestCritique,
    health,
  };
}

// 44. Delete toxic spam without engaging; protect your mental energy
export function filterToxicSpamComments(comments: string[]): SpamFilterResult {
  const keptComments: string[] = [];
  const removedSpam: string[] = [];

  for (const raw of comments || []) {
    const text = (raw || '').trim();
    if (!text) continue;
    if (SPAM_PATTERNS.some((re) => re.test(text))) {
      removedSpam.push(text);
    } else {
      keptComments.push(text);
    }
  }

  return {
    keptComments,
    removedSpam,
    removedCount: removedSpam.length,
  };
}

// 45. Keep learning new YouTube features for early-adopter advantages
export function evaluateEarlyAdopterFeatures(
  features: EarlyAdopterFeatureItem[],
): { unadoptedHighLift: string[]; adoptionRatePct: number } {
  const list = features || [];
  if (list.length === 0) return { unadoptedHighLift: [], adoptionRatePct: 0 };
  const adoptedCount = list.filter((f) => f.adopted).length;
  const unadoptedHighLift = list
    .filter((f) => !f.adopted && f.expectedLift === 'high')
    .map((f) => f.feature);

  return {
    unadoptedHighLift,
    adoptionRatePct: Math.round((adoptedCount / list.length) * 100),
  };
}
