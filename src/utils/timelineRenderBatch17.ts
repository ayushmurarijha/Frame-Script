export type TrackId = 'V1' | 'V2' | 'V3' | 'A1' | 'A2' | 'A3';

export interface TimelineTrackState {
  id: TrackId;
  kind: 'video' | 'audio';
  label: string;
  muted: boolean;
  solo: boolean;
  locked: boolean;
}

export interface ProxyPreviewConfig {
  isProxyActive: boolean;
  width: number;
  height: number;
  label: string;
}

export interface RenderCheckpointLike {
  jobId: string;
  completedScenes: number;
  totalScenes: number;
  updatedAtIso?: string;
}

export interface RenderResumeBanner {
  canResume: boolean;
  nextSceneNumber: number;
  remainingScenes: number;
  progressPct: number;
  buttonLabel: string;
}

export interface StdinPipeExportPlan {
  mode: 'stdin-pipe';
  tempDiskJpegs: 0;
  encoder: 'h264_videotoolbox' | 'libx264';
  args: string[];
}

export type SceneColorTagKey = 'hook' | 'data-chart' | 'opinion' | 'risk-review';

export interface SceneColorTagSpec {
  key: SceneColorTagKey;
  label: string;
  hex: string;
}

// 81. Visual Multi-Track Timeline (V1-V3 / A1-A3)
export function createDefaultMultiTrackState(): TimelineTrackState[] {
  return [
    { id: 'V1', kind: 'video', label: 'Visuals / B-Roll', muted: false, solo: false, locked: false },
    { id: 'V2', kind: 'video', label: 'Overlays & Charts', muted: false, solo: false, locked: false },
    { id: 'V3', kind: 'video', label: 'Captions', muted: false, solo: false, locked: false },
    { id: 'A1', kind: 'audio', label: 'Voiceover', muted: false, solo: false, locked: false },
    { id: 'A2', kind: 'audio', label: 'Background Music', muted: false, solo: false, locked: false },
    { id: 'A3', kind: 'audio', label: 'SFX & Ambience', muted: false, solo: false, locked: false },
  ];
}

export function toggleTrackMute(tracks: TimelineTrackState[], id: TrackId): TimelineTrackState[] {
  return tracks.map((t) => (t.id === id ? { ...t, muted: !t.muted } : t));
}

export function toggleTrackSolo(tracks: TimelineTrackState[], id: TrackId): TimelineTrackState[] {
  return tracks.map((t) => (t.id === id ? { ...t, solo: !t.solo } : t));
}

export function getActiveTrackIds(tracks: TimelineTrackState[], kind: 'video' | 'audio'): TrackId[] {
  const group = tracks.filter((t) => t.kind === kind);
  const anySolo = group.some((t) => t.solo);
  return group
    .filter((t) => (anySolo ? t.solo && !t.muted : !t.muted))
    .map((t) => t.id);
}

// 82. 480p Smart Proxy Preview Toggle
export function resolveProxyPreviewConfig(input: {
  proxyEnabled: boolean;
  isExporting: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
}): ProxyPreviewConfig {
  const fullW = Math.max(320, input.sourceWidth || 1920);
  const fullH = Math.max(180, input.sourceHeight || 1080);
  if (input.isExporting || !input.proxyEnabled) {
    return {
      isProxyActive: false,
      width: fullW,
      height: fullH,
      label: `${fullH}p Full-Res${input.isExporting ? ' (Export Swap)' : ''}`,
    };
  }
  const aspect = fullW / fullH;
  const height = 480;
  const width = Math.round((height * aspect) / 2) * 2;
  return {
    isProxyActive: true,
    width,
    height,
    label: `480p Smart Proxy (${width}x${height})`,
  };
}

// 83. Auto-Resume Interrupted Renders UI
export function buildRenderResumeBanner(checkpoint: RenderCheckpointLike | null): RenderResumeBanner {
  if (!checkpoint || checkpoint.totalScenes <= 0 || checkpoint.completedScenes >= checkpoint.totalScenes) {
    return {
      canResume: false,
      nextSceneNumber: 1,
      remainingScenes: 0,
      progressPct: 100,
      buttonLabel: 'No interrupted render',
    };
  }
  const done = Math.max(0, Math.floor(checkpoint.completedScenes));
  const total = Math.floor(checkpoint.totalScenes);
  const nextSceneNumber = Math.min(total, done + 1);
  const remainingScenes = total - done;
  const progressPct = Math.round((done / total) * 100);
  return {
    canResume: true,
    nextSceneNumber,
    remainingScenes,
    progressPct,
    buttonLabel: `Resume from Scene ${nextSceneNumber}/${total}`,
  };
}

// 84. Direct FFmpeg Stdin Pipe Export Mode
export function buildFfmpegStdinPipeExportArgs(input: {
  width: number;
  height: number;
  fps: number;
  outputPath: string;
  useHardwareEncoder?: boolean;
}): StdinPipeExportPlan {
  const fps = Math.max(15, Math.min(60, Math.round(input.fps || 24)));
  const encoder: StdinPipeExportPlan['encoder'] = input.useHardwareEncoder ? 'h264_videotoolbox' : 'libx264';
  const args = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(fps),
    '-i', 'pipe:0',
    '-vf', `scale=${input.width}:${input.height}:flags=lanczos`,
    '-c:v', encoder,
    '-pix_fmt', 'yuv420p',
    '-fps_mode', 'cfr',
    '-r', String(fps),
    input.outputPath,
  ];
  return { mode: 'stdin-pipe', tempDiskJpegs: 0, encoder, args };
}

// 85. Scene Color-Coding Tags
export const SCENE_COLOR_CODING_TAGS: Record<SceneColorTagKey, SceneColorTagSpec> = {
  hook: { key: 'hook', label: 'Hook', hex: '#F97316' },
  'data-chart': { key: 'data-chart', label: 'Data / Chart', hex: '#3B82F6' },
  opinion: { key: 'opinion', label: 'Opinion', hex: '#A855F7' },
  'risk-review': { key: 'risk-review', label: 'Risk / Review Needed', hex: '#EF4444' },
};

export function classifySceneColorTag(scene: {
  sceneIndex: number;
  explicitTag?: SceneColorTagKey;
  hasWarnings?: boolean;
  claimType?: 'fact' | 'estimate' | 'opinion';
  visualType?: string;
}): SceneColorTagSpec {
  if (scene.explicitTag && SCENE_COLOR_CODING_TAGS[scene.explicitTag]) {
    return SCENE_COLOR_CODING_TAGS[scene.explicitTag];
  }
  if (scene.hasWarnings) return SCENE_COLOR_CODING_TAGS['risk-review'];
  if (scene.claimType === 'opinion') return SCENE_COLOR_CODING_TAGS.opinion;
  if (scene.sceneIndex === 0) return SCENE_COLOR_CODING_TAGS.hook;
  if (scene.visualType === 'stat-card') return SCENE_COLOR_CODING_TAGS['data-chart'];
  return SCENE_COLOR_CODING_TAGS['data-chart'];
}
