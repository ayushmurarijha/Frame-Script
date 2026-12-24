import type { AspectRatio, ExportResolution } from '../types/video';

/**
 * 91. Colorblind-Safe Palette Presets (Okabe-Ito & High-Separation Chart Palettes)
 */
export type ChartPaletteMode = 'default' | 'okabe-ito' | 'high-contrast';

export const CHART_PALETTE_PRESETS: Record<ChartPaletteMode, string[]> = {
  default: ['#E85D2A', '#38BDF8', '#34D399', '#A78BFA', '#F59E0B', '#F43F5E'],
  'okabe-ito': ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00'],
  'high-contrast': ['#FFFFFF', '#FACC15', '#38BDF8', '#FB7185', '#4ADE80', '#C084FC'],
};

export function getChartPalette(mode: ChartPaletteMode = 'default'): string[] {
  return CHART_PALETTE_PRESETS[mode] || CHART_PALETTE_PRESETS.default;
}

/**
 * 92. High-Contrast Accessibility Theme Storage Key
 */
export const HIGH_CONTRAST_STORAGE_KEY = 'framescript_high_contrast_v1';

/**
 * 94. Live Canvas Resolution Badge Formatter
 */
export function formatCanvasResolutionBadge(aspectRatio: AspectRatio, resolution: ExportResolution): string {
  const baseHeights: Record<ExportResolution, number> = {
    '360p': 360,
    '480p': 480,
    '720p': 720,
    '1080p': 1080,
    '1440p': 1440,
    '2160p': 2160,
  };
  const h = baseHeights[resolution] || 1080;
  if (aspectRatio === '9:16') {
    const w = Math.round((h * 9) / 16);
    return `${w}×${h}`;
  }
  const w = Math.round((h * 16) / 9);
  return `${w}×${h}`;
}

/**
 * 95. Undo/Redo Action Toast Label Formatter
 */
export function formatUndoRedoToast(direction: 'undo' | 'redo', actionLabel?: string): string {
  const verb = direction === 'undo' ? 'Undid' : 'Redid';
  const clean = (actionLabel || 'last edit').trim();
  return `${verb}: ${clean}`;
}

/**
 * 97. Empty-State Interactive Quick-Start Templates
 */
export interface QuickStartTemplate {
  id: 'short-60s' | 'case-study-5m' | 'doc-10m';
  label: string;
  aspectRatio: AspectRatio;
  title: string;
  script: string;
  badge: string;
}

export const QUICK_START_TEMPLATES: QuickStartTemplate[] = [
  {
    id: 'short-60s',
    label: '60s Viral Short',
    aspectRatio: '9:16',
    badge: '9:16 · 60s',
    title: 'How One Pricing Trick Built a Billion-Dollar Habit',
    script:
      'Most people think they choose what they buy — until you see the decoy price.\n\nWhen a brand puts a ₹199 medium right next to a ₹219 large, your brain stops asking if you need it and immediately grabs the large.\n\nThat single menu tweak lifted average order value by 28% overnight. Follow for more sharp business breakdowns.',
  },
  {
    id: 'case-study-5m',
    label: '5-Min Business Case Study',
    aspectRatio: '16:9',
    badge: '16:9 · 5 min',
    title: 'Inside the Quick-Commerce War: Speed vs. Unit Economics',
    script:
      '[CHAPTER: The 10-Minute Promise]\nTen minutes. That is all it took to rewrite how urban India buys groceries.\n\n[CHAPTER: Dark Store Math]\nBehind every fast delivery is a hyperlocal dark store placed within 2 kilometers of dense apartment clusters. High order density turns fixed rent into a profitable flywheel.\n\n[CHAPTER: The Payoff]\nThe winners will not just be the fastest — they will be the ones who turn convenience into high-margin private labels.',
  },
  {
    id: 'doc-10m',
    label: '10-Min Deep Documentary',
    aspectRatio: '16:9',
    badge: '16:9 · 10 min',
    title: 'The Untold Infrastructure Behind Modern Digital Payments',
    script:
      '[CHAPTER: Act 1 — The Cash Era]\nFor decades, moving small amounts of money instantly across a billion people seemed impossible.\n\n[CHAPTER: Act 2 — The Open Rail]\nBy separating identity, banking rails, and consumer apps into open protocols, transaction costs dropped to near zero.\n\n[CHAPTER: Act 3 — Global Ripple]\nToday, billions of monthly transactions prove that public digital infrastructure can out-innovate closed networks.',
  },
];

/**
 * 98. Screen-Reader Live Region Export Milestone Announcer
 */
export function getExportMilestoneAnnouncement(progressPct: number, isComplete = false): string | null {
  if (isComplete || progressPct >= 100) return 'Export complete. Your MP4 video is ready.';
  if (progressPct >= 75) return 'Export 75 percent complete.';
  if (progressPct >= 50) return 'Export 50 percent complete.';
  if (progressPct >= 25) return 'Export 25 percent complete.';
  return null;
}

/**
 * 99. Global Reset-to-Defaults Safeguard
 */
export function resetStudioLocalStorage(
  storage: Pick<Storage, 'removeItem' | 'key' | 'length'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): number {
  if (!storage) return 0;
  const keysToRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith('framescript_')) {
      keysToRemove.push(k);
    }
  }
  keysToRemove.forEach((k) => storage.removeItem(k));
  return keysToRemove.length;
}

/**
 * 100. Built-In Release Notes / Changelog
 */
export interface ChangelogRelease {
  version: string;
  title: string;
  highlights: string[];
}

export const STUDIO_CHANGELOG: ChangelogRelease[] = [
  {
    version: 'v31',
    title: 'Visual Polish & Accessibility (Items 91–100)',
    highlights: [
      'Colorblind-safe Okabe-Ito chart palettes & High-Contrast Studio theme',
      'Live canvas resolution badge, Undo/Redo toast labels & Quick-Start templates',
      'Screen-reader aria-live export milestones, two-step Reset safeguard & Changelog modal',
    ],
  },
  {
    version: 'v30',
    title: 'Creator Analytics & Learning Loops (Items 81–90)',
    highlights: [
      'Retention drop-off marker import, hook benchmarks & asset reuse tracker',
      'Scene-type distribution chart, Gemini quota estimator & weekly backup reminder',
    ],
  },
  {
    version: 'v29',
    title: 'Architecture, Testing & Desktop Integration (Items 71–80)',
    highlights: [
      'IndexedDB project storage, macOS Dock progress bar & Drag-Out MP4 export',
      'Strict IPC schema validation, Diagnostics bundle & Portable project archive',
    ],
  },
  {
    version: 'v22–v28',
    title: 'V2 Studio Suite (Items 1–70)',
    highlights: [
      'Script & Research Lab v2, 6 new Motion Graphics templates & Glitch RGB transition',
      'Sound Design Lab v2, Typography & Captions v2, Timeline Zoom/Ripple/PiP',
      'Binary frame upload (/api/render/binary-frames) & Distribution Launch Lab v2',
    ],
  },
];
