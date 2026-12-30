export interface DescriptionTopTwoAudit {
  topTwoLines: string;
  hasSummary: boolean;
  hasLink: boolean;
  charCount: number;
  optimized: boolean;
}

export interface StrategicPinnedComment {
  mode: 'debate' | 'related-video';
  commentText: string;
}

export interface ChannelBrandingAudit {
  consistent: boolean;
  uniqueFonts: number;
  uniqueAccents: number;
  recommendation: string;
}

export interface SecondPersonReframeResult {
  rewrittenText: string;
  replacementsCount: number;
}

export interface BulletOutlineItem {
  beatIndex: number;
  bullet: string;
  approxSec: number;
}

// 26. Optimize the top two lines of your video description with summaries and key links
export function optimizeDescriptionTopTwoLines(
  description: string,
  summaryLine: string,
  keyLinkUrl: string,
): DescriptionTopTwoAudit {
  const cleanSummary = (summaryLine || '').trim();
  const cleanLink = (keyLinkUrl || '').trim();
  const existingLines = (description || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const line1 = cleanSummary || existingLines[0] || '';
  const line2 = cleanLink ? `Watch / Notes: ${cleanLink}` : existingLines[1] || '';
  const topTwoLines = [line1, line2].filter(Boolean).join('\n');
  const hasSummary = line1.length >= 20;
  const hasLink = /https?:\/\/\S+/i.test(topTwoLines);

  return {
    topTwoLines,
    hasSummary,
    hasLink,
    charCount: topTwoLines.length,
    optimized: hasSummary && hasLink,
  };
}

// 27. Pin a strategic top comment to spark discussion or point to a related video
export function buildStrategicPinnedComment(input: {
  mode: 'debate' | 'related-video';
  questionOrAngle: string;
  relatedVideoTitle?: string;
}): StrategicPinnedComment {
  const angle = (input.questionOrAngle || 'this breakdown').trim();
  if (input.mode === 'related-video') {
    const nextTitle = (input.relatedVideoTitle || 'our follow-up case study').trim();
    return {
      mode: 'related-video',
      commentText: `If you want the next layer of ${angle}, watch "${nextTitle}" — and drop any questions below.`,
    };
  }
  return {
    mode: 'debate',
    commentText: `Pinned debate: ${angle} — where do you stand, and what data changed your mind?`,
  };
}

// 28. Design cohesive channel branding (consistent fonts, colors, thumbnail vibe)
export function auditCohesiveChannelBranding(
  recentPacks: Array<{ font: string; accentHex: string; vibe: string }>,
): ChannelBrandingAudit {
  const fonts = new Set(recentPacks.map((p) => p.font.trim().toLowerCase()).filter(Boolean));
  const accents = new Set(recentPacks.map((p) => p.accentHex.trim().toLowerCase()).filter(Boolean));
  const vibes = new Set(recentPacks.map((p) => p.vibe.trim().toLowerCase()).filter(Boolean));
  const consistent = fonts.size <= 2 && accents.size <= 2 && vibes.size <= 2;

  return {
    consistent,
    uniqueFonts: fonts.size,
    uniqueAccents: accents.size,
    recommendation: consistent
      ? 'Cohesive visual identity across recent uploads.'
      : 'Consolidate fonts, accent colors, and thumbnail vibe so viewers recognize your channel instantly.',
  };
}

// 29. Speak to "you" (one person) instead of "hey guys" for personal connection
export function reframeToSecondPersonYou(text: string): SecondPersonReframeResult {
  let replacementsCount = 0;
  const rewrittenText = (text || '')
    .replace(/\b(?:hey\s+guys|you\s+guys|everyone|everybody)\b/gi, () => {
      replacementsCount++;
      return 'you';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { rewrittenText, replacementsCount };
}

// 30. Use bullet-point outlines if full scripts make delivery sound robotic
export function buildBulletOutlineScript(narration: string): BulletOutlineItem[] {
  const parts = (narration || '')
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return parts.map((sentence, idx) => {
    const words = sentence.split(/\s+/).filter(Boolean);
    const bullet = words.length > 10 ? `${words.slice(0, 10).join(' ')}…` : sentence;
    return {
      beatIndex: idx + 1,
      bullet,
      approxSec: Math.max(2, Math.round(words.length / 2.6)),
    };
  });
}
