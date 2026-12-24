import type { SceneItem } from '../types/video';

/**
 * 61. Direct YouTube Data API v3 Draft Upload (Unlisted payload builder)
 */
export interface YouTubeDraftUploadPayload {
  snippet: {
    title: string;
    description: string;
    tags: string[];
    categoryId: string;
    defaultLanguage: string;
  };
  status: {
    privacyStatus: 'unlisted' | 'private';
    selfDeclaredMadeForKids: boolean;
  };
}

export function buildYouTubeDraftPayload(params: {
  title: string;
  description: string;
  tags: string[];
  categoryId?: string;
  language?: string;
}): YouTubeDraftUploadPayload {
  const { prunedTags } = validateAndPruneSeoTags(params.tags || []);
  return {
    snippet: {
      title: (params.title || 'Untitled Video').trim().slice(0, 100),
      description: (params.description || '').trim().slice(0, 5000),
      tags: prunedTags,
      categoryId: params.categoryId || '27', // 27 = Education
      defaultLanguage: params.language || 'en',
    },
    status: {
      privacyStatus: 'unlisted',
      selfDeclaredMadeForKids: false,
    },
  };
}

/**
 * 63. Automated Chapter Timestamp Validator
 * Enforces YouTube's rules: starts at 00:00, >= 3 chapters, each >= 10 seconds.
 */
export interface ChapterValidationResult {
  valid: boolean;
  chapterCount: number;
  issues: string[];
}

export function parseTimestampToSec(ts: string): number {
  const parts = ts.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return -1;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return -1;
}

export function validateYouTubeChapters(chaptersText: string): ChapterValidationResult {
  const lines = (chaptersText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: Array<{ sec: number; label: string }> = [];
  for (const line of lines) {
    const m = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
    if (m) {
      const sec = parseTimestampToSec(m[1]);
      if (sec >= 0) parsed.push({ sec, label: m[2].trim() });
    }
  }
  const issues: string[] = [];
  if (parsed.length < 3) {
    issues.push(`YouTube requires at least 3 chapters (found ${parsed.length}).`);
  }
  if (parsed.length > 0 && parsed[0].sec !== 0) {
    issues.push('First chapter must start at 00:00.');
  }
  for (let i = 1; i < parsed.length; i++) {
    const gap = parsed[i].sec - parsed[i - 1].sec;
    if (gap < 10) {
      issues.push(`Chapter "${parsed[i - 1].label}" is under 10s (${gap}s).`);
    }
  }
  return { valid: issues.length === 0, chapterCount: parsed.length, issues };
}

/**
 * 64. SEO Tag Character Counter (500-char YouTube limit + auto-pruner)
 */
export function validateAndPruneSeoTags(
  tags: string[],
  maxChars = 500,
): { totalChars: number; overLimit: boolean; prunedTags: string[]; droppedCount: number } {
  const clean = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
  const fullJoined = clean.join(', ');
  const prunedTags: string[] = [];
  let used = 0;
  for (const tag of clean) {
    const addLen = prunedTags.length === 0 ? tag.length : tag.length + 2;
    if (used + addLen <= maxChars) {
      prunedTags.push(tag);
      used += addLen;
    }
  }
  return {
    totalChars: fullJoined.length,
    overLimit: fullJoined.length > maxChars,
    prunedTags,
    droppedCount: clean.length - prunedTags.length,
  };
}

/**
 * 65. Instagram Reels Cover Frame Picker (4:5 + 1:1 center-crop guide rect)
 */
export function computeReelsCoverCropGuides(width: number, height: number): {
  square1x1: { x: number; y: number; w: number; h: number };
  portrait4x5: { x: number; y: number; w: number; h: number };
} {
  const sq = Math.min(width, height);
  const pW = Math.min(width, Math.round(height * (4 / 5)));
  const pH = Math.round(pW * (5 / 4));
  return {
    square1x1: {
      x: Math.round((width - sq) / 2),
      y: Math.round((height - sq) / 2),
      w: sq,
      h: sq,
    },
    portrait4x5: {
      x: Math.round((width - pW) / 2),
      y: Math.round((height - pH) / 2),
      w: pW,
      h: Math.min(height, pH),
    },
  };
}

/**
 * 66. End-Screen Safe-Area Auto-Dim (final 15s overlay dim for YouTube end-screen cards)
 */
export function computeEndScreenDimAlpha(currentTimeSec: number, totalDurationSec: number): number {
  if (totalDurationSec < 25) return 0;
  const remaining = totalDurationSec - currentTimeSec;
  if (remaining > 15 || remaining < 0) return 0;
  const fadeIn = Math.min(1, (15 - remaining) / 1.2);
  return Number((0.28 * fadeIn).toFixed(3));
}

/**
 * 67. Video Description Template Variables
 */
export const DESCRIPTION_TEMPLATE_STORAGE_KEY = 'framescript_desc_template_v1';

export const DEFAULT_DESCRIPTION_TEMPLATE = `{{TITLE}}

In this video, we break down the full story, numbers, and strategy step by step.

⏱️ Chapters:
{{CHAPTERS}}

📚 Sources & Credits:
{{CREDITS}}

🔗 Connect:
{{SOCIAL_LINKS}}`;

export function renderDescriptionTemplate(
  template: string,
  vars: { title: string; chapters: string; credits: string; socialLinks: string },
): string {
  return (template || DEFAULT_DESCRIPTION_TEMPLATE)
    .replaceAll('{{TITLE}}', vars.title || '')
    .replaceAll('{{CHAPTERS}}', vars.chapters || '00:00 Intro')
    .replaceAll('{{CREDITS}}', vars.credits || 'Public filings & news reports')
    .replaceAll('{{SOCIAL_LINKS}}', vars.socialLinks || 'Subscribe for weekly breakdowns!')
    .trim();
}

/**
 * 68. Newsletter / Blog Post Converter (Substack / Medium Markdown)
 */
export function convertScriptToNewsletterMarkdown(title: string, scenes: SceneItem[]): string {
  const lines: string[] = [];
  lines.push(`# ${title || 'Deep Dive Breakdown'}`);
  lines.push('');
  lines.push('*Adapted from our latest video episode.*');
  lines.push('');

  const takeaways: string[] = [];
  scenes.forEach((sc, idx) => {
    const text = (sc.narration || '').trim();
    if (!text) return;
    if (sc.photoCaption && idx % 3 === 0) {
      lines.push(`## ${sc.photoCaption}`);
      lines.push('');
    }
    lines.push(text);
    lines.push('');
    if (sc.calloutStat) {
      takeaways.push(`- **${sc.calloutStat}** — ${sc.photoCaption || text.slice(0, 70)}`);
    }
  });

  if (takeaways.length > 0) {
    lines.push('---');
    lines.push('## Key Takeaways');
    lines.push(...takeaways.slice(0, 6));
  }
  return lines.join('\n').trim();
}

/**
 * 69. Podcast Audio Feed Exporter (128kbps MP3 + ID3 metadata FFmpeg args)
 */
export function buildPodcastMp3FfmpegArgs(params: {
  inputAudioPath: string;
  outputMp3Path: string;
  title: string;
  artist?: string;
  comment?: string;
}): string[] {
  return [
    '-y',
    '-i',
    params.inputAudioPath,
    '-codec:a',
    'libmp3lame',
    '-b:a',
    '128k',
    '-metadata',
    `title=${params.title || 'FrameScript Episode'}`,
    '-metadata',
    `artist=${params.artist || 'FrameScript Studio'}`,
    '-metadata',
    `comment=${(params.comment || '').slice(0, 240)}`,
    params.outputMp3Path,
  ];
}

/**
 * 70. Launch-Day Checklist Items
 */
export const LAUNCH_DAY_CHECKLIST: Array<{ id: string; label: string }> = [
  { id: 'ab-thumb', label: 'Upload 2–3 A/B test thumbnails in YouTube Studio' },
  { id: 'chapters', label: 'Verify chapters start at 00:00 and are ≥10s each' },
  { id: 'pinned-comment', label: 'Post & pin engagement question in comments' },
  { id: 'end-screen', label: 'Add End-Screen video + Subscribe element (final 15s)' },
  { id: 'subtitles', label: 'Upload .SRT captions (English + Hinglish)' },
  { id: 'community-poll', label: 'Schedule Community Tab poll linked to this episode' },
  { id: 'shorts-spinoff', label: 'Queue 1–2 vertical 9:16 Shorts / Reels spin-offs' },
];
