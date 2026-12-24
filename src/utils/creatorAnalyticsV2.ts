import type { SceneItem } from '../types/video';

/**
 * 81. Manual Retention Drop-Off Marker Import
 * Parses pasted YouTube Studio timestamps (e.g. "0:24, 1:15, 2:40") and maps them to scene IDs.
 */
export interface RetentionDropMarker {
  timestampSec: number;
  label: string;
  sceneId: string;
  sceneIndex: number;
}

export function parseRetentionDropTimestamps(rawInput: string): number[] {
  const tokens = (rawInput || '').split(/[\s,;]+/).filter(Boolean);
  const secs: number[] = [];
  for (const tok of tokens) {
    const m = tok.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const c = m[3] !== undefined ? Number(m[3]) : null;
      const total = c !== null ? a * 3600 + b * 60 + c : a * 60 + b;
      if (Number.isFinite(total) && total >= 0) secs.push(total);
    }
  }
  return Array.from(new Set(secs)).sort((x, y) => x - y);
}

export function mapDropOffMarkersToScenes(rawInput: string, scenes: SceneItem[]): RetentionDropMarker[] {
  const timestamps = parseRetentionDropTimestamps(rawInput);
  if (timestamps.length === 0 || scenes.length === 0) return [];
  const markers: RetentionDropMarker[] = [];

  for (const ts of timestamps) {
    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Math.max(0.5, scenes[i].duration || 3);
      if (ts >= cursor && ts < cursor + dur) {
        markers.push({
          timestampSec: ts,
          label: `Drop @ ${Math.floor(ts / 60)}:${String(Math.floor(ts % 60)).padStart(2, '0')}`,
          sceneId: scenes[i].id,
          sceneIndex: i,
        });
        break;
      }
      cursor += dur;
    }
  }
  return markers;
}

/**
 * 82. Hook Retention Benchmark Notes
 */
export interface HookBenchmarkEntry {
  projectId: string;
  title: string;
  hookStyle: 'question' | 'stat' | 'cold-open' | 'other';
  retention30sPct: number;
  recordedAt: string;
}

export const HOOK_BENCHMARKS_KEY = 'framescript_hook_benchmarks_v1';

export function summarizeHookBenchmarks(entries: HookBenchmarkEntry[]): {
  bestStyle: string;
  avgRetentionPct: number;
} {
  if (entries.length === 0) return { bestStyle: 'N/A', avgRetentionPct: 0 };
  const byStyle = new Map<string, number[]>();
  let total = 0;
  for (const e of entries) {
    total += e.retention30sPct;
    const arr = byStyle.get(e.hookStyle) || [];
    arr.push(e.retention30sPct);
    byStyle.set(e.hookStyle, arr);
  }
  let bestStyle = 'other';
  let bestAvg = -1;
  byStyle.forEach((vals, style) => {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestStyle = style;
    }
  });
  return {
    bestStyle,
    avgRetentionPct: Number((total / entries.length).toFixed(1)),
  };
}

/**
 * 83. Asset Reuse Tracker
 * Warns if a photo URL or music mood/track was already used in the last 3 published videos.
 */
export interface PublishedAssetRecord {
  projectTitle: string;
  photoUrls: string[];
  musicTrack: string;
}

export function detectReusedAssets(
  currentScenes: SceneItem[],
  currentMusic: string,
  recentVideos: PublishedAssetRecord[],
): { reusedPhotos: string[]; musicReusedIn: string | null } {
  const lastThree = recentVideos.slice(0, 3);
  const recentPhotoSet = new Set<string>();
  let musicReusedIn: string | null = null;

  for (const vid of lastThree) {
    for (const u of vid.photoUrls || []) {
      if (u) recentPhotoSet.add(u);
    }
    if (!musicReusedIn && currentMusic && vid.musicTrack === currentMusic) {
      musicReusedIn = vid.projectTitle;
    }
  }

  const reusedPhotos = Array.from(
    new Set(
      currentScenes
        .map((s) => s.selectedPhotoUrl)
        .filter((u): u is string => Boolean(u && recentPhotoSet.has(u))),
    ),
  );

  return { reusedPhotos, musicReusedIn };
}

/**
 * 84. Scene-Type Pacing Distribution Chart
 */
export interface SceneDistributionSlice {
  category: 'Photo B-Roll' | 'Motion Graphics' | 'Stickman' | 'Stat Cards';
  count: number;
  pct: number;
}

export function computeSceneTypeDistribution(scenes: SceneItem[]): SceneDistributionSlice[] {
  const counts = {
    'Photo B-Roll': 0,
    'Motion Graphics': 0,
    Stickman: 0,
    'Stat Cards': 0,
  };
  for (const s of scenes) {
    if (s.visualType === 'cinematic' || s.visualType === 'celebrity') counts['Photo B-Roll']++;
    else if (s.visualType === 'motion-story') counts['Motion Graphics']++;
    else if (s.visualType === 'stickman') counts['Stickman']++;
    else counts['Stat Cards']++;
  }
  const total = Math.max(1, scenes.length);
  return (Object.keys(counts) as Array<keyof typeof counts>).map((category) => ({
    category,
    count: counts[category],
    pct: scenes.length === 0 ? 0 : Math.round((counts[category] / total) * 100),
  }));
}

/**
 * 85. Estimated Production Cost / Quota Estimator
 */
export interface QuotaEstimate {
  estimatedStoryboardCalls: number;
  estimatedTtsCalls: number;
  estimatedTotalCalls: number;
  withinFreeTier: boolean;
  note: string;
}

export function estimateProductionQuota(script: string, dailyFreeLimit = 500): QuotaEstimate {
  const words = (script || '').trim().split(/\s+/).filter(Boolean).length;
  const estScenes = Math.max(1, Math.ceil(words / 22));
  const estimatedStoryboardCalls = 1;
  const estimatedTtsCalls = estScenes;
  const estimatedTotalCalls = estimatedStoryboardCalls + estimatedTtsCalls;
  const withinFreeTier = estimatedTotalCalls < dailyFreeLimit * 0.6;
  return {
    estimatedStoryboardCalls,
    estimatedTtsCalls,
    estimatedTotalCalls,
    withinFreeTier,
    note: withinFreeTier
      ? `~${estimatedTotalCalls} Gemini API calls (safely under ${dailyFreeLimit}/day free tier).`
      : `~${estimatedTotalCalls} Gemini API calls — consider splitting into parts to stay under ${dailyFreeLimit}/day.`,
  };
}

/**
 * 86. Channel Publishing Calendar View
 */
export interface PublishingSlot {
  id: string;
  dateIso: string; // YYYY-MM-DD
  title: string;
  format: 'long-form' | 'short';
  status: 'idea' | 'scripting' | 'ready' | 'published';
}

export const PUBLISHING_CALENDAR_KEY = 'framescript_publishing_calendar_v1';

/**
 * 87. Sponsor / Affiliate Link Library
 */
export interface SponsorLinkItem {
  id: string;
  brand: string;
  url: string;
  disclosure: string;
}

export const SPONSOR_LIBRARY_KEY = 'framescript_sponsor_library_v1';

export function formatSponsorDisclosureBlock(items: SponsorLinkItem[]): string {
  if (items.length === 0) return '';
  return items
    .map((it) => `🔗 ${it.brand}: ${it.url}${it.disclosure ? ` (${it.disclosure})` : ''}`)
    .join('\n');
}

/**
 * 88. Series Episode Numbering (EP 01, EP 02...)
 */
export function formatEpisodeBadge(episodeNumber: number): string {
  const n = Math.max(1, Math.floor(episodeNumber || 1));
  return `EP ${String(n).padStart(2, '0')}`;
}

export function buildEpisodeFilename(title: string, episodeNumber: number): string {
  const badge = formatEpisodeBadge(episodeNumber).toLowerCase().replace(/\s+/g, '');
  const slug = (title || 'video')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `${badge}-${slug || 'video'}.mp4`;
}

/**
 * 89. Comment-to-Script Idea Inbox
 */
export interface ViewerIdeaItem {
  id: string;
  viewerHandle: string;
  prompt: string;
  createdAt: string;
}

export const IDEA_INBOX_KEY = 'framescript_idea_inbox_v1';

export function convertIdeaToDraftScript(idea: ViewerIdeaItem): { title: string; script: string } {
  const clean = (idea.prompt || 'New Video Topic').trim();
  const handle = (idea.viewerHandle || 'a viewer').trim();
  return {
    title: clean.slice(0, 70),
    script: `Today's breakdown comes straight from ${handle}, who asked: "${clean}".\n\nLet's unpack the real numbers, the hidden strategy, and what happens next.`,
  };
}

/**
 * 90. Weekly Backup Reminder Banner
 */
export const LAST_BACKUP_TIMESTAMP_KEY = 'framescript_last_backup_iso_v1';

export function isWeeklyBackupDue(lastBackupIso: string | null, nowMs = Date.now()): boolean {
  if (!lastBackupIso) return true;
  const parsed = Date.parse(lastBackupIso);
  if (!Number.isFinite(parsed)) return true;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return nowMs - parsed >= sevenDaysMs;
}
