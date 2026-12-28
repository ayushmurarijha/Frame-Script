import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  Film,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  Maximize2,
  VolumeX,
  X,
} from 'lucide-react';
import { getCanvasDimensions, renderTimelineFrame } from '../engine/videoCanvasRenderer';
import type { ExportResult } from '../engine/videoExporter';
import type {
  AspectRatio,
  ExportResolution,
  NarratorAvatarSettings,
  SceneItem,
  SubtitleSettings,
  YouTubeKitResult,
} from '../types/video';
import {
  type DriveAuthState,
  type DriveUploadResult,
  getDriveAuthState,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  hasDesktopBridge,
  openDesktopSettings,
  uploadMp4ToGoogleDrive,
} from '../utils/googleDrive';
import {
  isYouTubeConfigured,
  setYouTubeThumbnail,
  uploadVideoToYouTube,
  type YouTubePrivacy,
  type YouTubeUploadResult,
} from '../utils/youtubeUpload';

interface VideoMonitorProps {
  scenes: SceneItem[];
  aspectRatio: AspectRatio;
  exportResolution: ExportResolution;
  subtitles: SubtitleSettings;
  narrator: NarratorAvatarSettings;
  currentTime: number;
  getPlaybackTime?: () => number;
  totalDuration: number;
  isPlaying: boolean;
  muted: boolean;
  imageCache: Map<string, HTMLImageElement>;
  voiceBuffers: Map<string, AudioBuffer>;
  renderTick: number;
  isGenerating: boolean;
  generationStep: string;
  isExporting: boolean;
  exportProgress: number;
  exportLabel: string;
  exportResult: ExportResult | null;
  projectTitle: string;
  /** Generated title/description/tags/thumbnail used to pre-fill the YouTube draft upload. */
  youtubeKit?: YouTubeKitResult | null;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onPrevScene: () => void;
  onNextScene: () => void;
  onToggleMute: () => void;
  onCancelExport: () => void;
  onDismissExportResult: () => void;
  onDownloadSrt: () => void;
  onQuickGenerate: () => void;
  onLog?: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function VideoMonitor({
  scenes,
  aspectRatio,
  exportResolution,
  subtitles,
  narrator,
  currentTime,
  getPlaybackTime,
  totalDuration,
  isPlaying,
  muted,
  imageCache,
  voiceBuffers,
  renderTick,
  isGenerating,
  generationStep,
  isExporting,
  exportProgress,
  exportLabel,
  exportResult,
  projectTitle,
  youtubeKit,
  onTogglePlay,
  onSeek,
  onPrevScene,
  onNextScene,
  onToggleMute,
  onCancelExport,
  onDismissExportResult,
  onDownloadSrt,
  onQuickGenerate,
  onLog,
}: VideoMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { width, height } = getCanvasDimensions(aspectRatio, '720p');
  const latestTimeRef = useRef<number>(currentTime);
  latestTimeRef.current = currentTime;

  const [driveAuth, setDriveAuth] = useState<DriveAuthState>(() => getDriveAuthState());
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveProgress, setDriveProgress] = useState(0);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveResult, setDriveResult] = useState<DriveUploadResult | null>(null);
  const [ytUploading, setYtUploading] = useState(false);
  const [ytProgress, setYtProgress] = useState(0);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytResult, setYtResult] = useState<YouTubeUploadResult | null>(null);
  const [ytPrivacy, setYtPrivacy] = useState<YouTubePrivacy>('private');
  const [ytNote, setYtNote] = useState<string | null>(null);
  const [safeZoneOverlay, setSafeZoneOverlay] = useState<'none' | 'yt-shorts' | 'ig-reels'>('none');
  const [showEndScreenGuide, setShowEndScreenGuide] = useState(false);

  useEffect(() => {
    const unsub = subscribeDriveAuth(setDriveAuth);
    return unsub;
  }, []);

  useEffect(() => {
    // Reset Drive upload state when a new export is produced
    setDriveResult(null);
    setDriveError(null);
    setDriveProgress(0);
    setYtResult(null);
    setYtError(null);
    setYtNote(null);
    setYtProgress(0);
  }, [exportResult?.url]);

  // Direct 60fps canvas loop synced directly to audio clock during playback (zero React re-render delay)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const drawLive = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const liveTime = getPlaybackTime ? getPlaybackTime() : latestTimeRef.current;
          renderTimelineFrame(
            ctx,
            width,
            height,
            scenes,
            liveTime,
            subtitles,
            imageCache,
            narrator,
            voiceBuffers,
          );
        }
      }
      rafId = requestAnimationFrame(drawLive);
    };
    rafId = requestAnimationFrame(drawLive);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getPlaybackTime, scenes, width, height, subtitles, narrator, imageCache, voiceBuffers]);

  // Redraw canvas immediately when paused/scrubbing or whenever scene edits, subtitles, or images update
  useEffect(() => {
    if (isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderTimelineFrame(
      ctx,
      width,
      height,
      scenes,
      currentTime,
      subtitles,
      imageCache,
      narrator,
      voiceBuffers,
    );
  }, [isPlaying, scenes, width, height, currentTime, subtitles, narrator, imageCache, voiceBuffers, renderTick]);

  // Compute scene boundary percentages for scrub bar ticks
  const sceneTicks: number[] = [];
  if (totalDuration > 0 && scenes.length > 1) {
    let acc = 0;
    for (let i = 0; i < scenes.length - 1; i++) {
      acc += Math.max(0.5, scenes[i].duration);
      sceneTicks.push((acc / totalDuration) * 100);
    }
  }

  const downloadFilename = `${(projectTitle || 'framescript-video')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')}.${exportResult?.extension || 'mp4'}`;

  const handleSaveToDrive = async () => {
    if (!exportResult || driveUploading) return;
    setDriveUploading(true);
    setDriveError(null);
    setDriveProgress(5);
    try {
      if (!driveAuth.hasDriveToken) {
        onLog?.('Google Drive', 'Requesting Google Drive permission...');
        const nextAuth = await signInWithGoogleDrive();
        setDriveAuth(nextAuth);
      }
      onLog?.('Google Drive', `Uploading ${downloadFilename} (${(exportResult.blob.size / (1024 * 1024)).toFixed(2)} MB)...`);
      const uploaded = await uploadMp4ToGoogleDrive(
        exportResult.blob,
        downloadFilename,
        `${projectTitle || 'FrameScript Video'} (${aspectRatio} · ${exportResolution})`,
        (pct) => setDriveProgress(pct),
      );
      setDriveResult(uploaded);
      onLog?.('Google Drive', `Saved "${uploaded.name}" to Google Drive.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive upload failed.';
      setDriveError(msg);
      onLog?.('Google Drive', msg, 'error');
    } finally {
      setDriveUploading(false);
    }
  };

  const handleUploadToYouTube = async () => {
    if (!exportResult || ytUploading) return;
    setYtUploading(true);
    setYtError(null);
    setYtNote(null);
    setYtProgress(3);
    try {
      if (!(await isYouTubeConfigured())) {
        if (openDesktopSettings()) {
          throw new Error('Add your Google Desktop Client ID in the Settings window that just opened, save, then try again.');
        }
        throw new Error('Add VITE_GOOGLE_CLIENT_ID to .env.local (and enable YouTube Data API v3) to upload from the browser.');
      }
      const title = youtubeKit?.titles?.[0] || projectTitle || 'FrameScript Video';
      onLog?.('YouTube', `Uploading "${title}" as a ${ytPrivacy} draft (${(exportResult.blob.size / (1024 * 1024)).toFixed(1)} MB)...`);
      const uploaded = await uploadVideoToYouTube(
        exportResult.blob,
        {
          title,
          description: youtubeKit?.description || `${projectTitle || ''}`.trim(),
          tags: youtubeKit?.tags || [],
          privacy: ytPrivacy,
        },
        setYtProgress,
      );
      setYtResult(uploaded);
      onLog?.('YouTube', `Uploaded as ${ytPrivacy}: ${uploaded.url}`, 'success');
      const thumb = youtubeKit?.thumbnailPreviewUrl;
      if (thumb) {
        try {
          const blob = await (await fetch(thumb)).blob();
          await setYouTubeThumbnail(uploaded.id, blob);
          onLog?.('YouTube', 'Custom thumbnail set.', 'success');
        } catch (thumbErr) {
          const m = thumbErr instanceof Error ? thumbErr.message : 'unknown error';
          setYtNote(`Video uploaded. Thumbnail was not set (${m}). Add it in YouTube Studio.`);
          onLog?.('YouTube', `Thumbnail not set: ${m}`, 'warn');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'YouTube upload failed.';
      setYtError(msg);
      onLog?.('YouTube', msg, 'error');
    } finally {
      setYtUploading(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-[#0B0D10]">
      {/* Viewport stage */}
      <div className="relative flex-1 min-h-[220px] md:min-h-0 flex items-center justify-center p-3 md:p-5 overflow-hidden">
        {scenes.length === 0 ? (
          <div className="max-w-md w-full text-center px-6 py-8 md:py-10 border border-white/[0.08] bg-[#14171D] rounded-lg">
            <div className="w-11 h-11 mx-auto mb-4 rounded-md bg-[#1E232C] border border-white/[0.08] flex items-center justify-center text-[#E85D2A]">
              <Film className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-semibold text-white">
              Ready to direct your script
            </h2>
            <p className="text-sm text-[#8B93A1] mt-2 leading-relaxed">
              Write or choose a script on the left, then generate a full narrated video with moving
              visual storytelling, real documentary &amp; celebrity photography, animated stickman
              scenes, synchronized subtitles, and background music.
            </p>
            <button
              type="button"
              onClick={onQuickGenerate}
              disabled={isGenerating}
              className="mt-6 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{generationStep || 'Generating...'}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Generate From Current Script</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center min-h-0 min-w-0">
            <canvas
              ref={canvasRef}
              width={width}
              height={height}
              onClick={onTogglePlay}
              className="max-w-full max-h-full w-auto h-auto object-contain rounded-md border border-white/[0.1] bg-black cursor-pointer shadow-2xl"
              style={{ aspectRatio: `${width} / ${height}` }}
            />
            {/* Safe-Zone Overlay for YouTube Shorts / Instagram Reels (preview-only) */}
            {safeZoneOverlay !== 'none' && aspectRatio === '9:16' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className="relative h-full max-h-full border border-dashed border-amber-400/70"
                  style={{ aspectRatio: '9 / 16' }}
                >
                  {/* Right-side action buttons zone */}
                  <div
                    className="absolute right-1.5 bottom-[14%] w-[16%] h-[42%] rounded bg-red-500/20 border border-red-400/60 flex items-center justify-center text-[9px] font-mono text-red-200 text-center px-0.5"
                  >
                    {safeZoneOverlay === 'ig-reels' ? 'Reels Icons' : 'Shorts Icons'}
                  </div>
                  {/* Bottom caption / channel bar zone */}
                  <div
                    className={`absolute left-1.5 right-1.5 bottom-1.5 rounded bg-red-500/20 border border-red-400/60 flex items-center justify-center text-[9px] font-mono text-red-200 ${
                      safeZoneOverlay === 'ig-reels' ? 'h-[22%]' : 'h-[18%]'
                    }`}
                  >
                    {safeZoneOverlay === 'ig-reels' ? 'IG Reels Caption Zone' : 'YT Shorts Caption Zone'}
                  </div>
                </div>
              </div>
            )}

            {/* YouTube End-Screen Card Layout Guide (final 15s preview wireframe) */}
            {showEndScreenGuide && aspectRatio === '16:9' && totalDuration > 15 && totalDuration - currentTime <= 15 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className="relative w-full max-w-full h-full max-h-full"
                  style={{ aspectRatio: '16 / 9' }}
                >
                  <div className="absolute left-[6%] bottom-[16%] w-[28%] h-[28%] rounded border-2 border-dashed border-sky-400/80 bg-sky-500/15 flex items-center justify-center text-[10px] font-mono text-sky-200">
                    End-Screen Video 1
                  </div>
                  <div className="absolute right-[6%] bottom-[16%] w-[28%] h-[28%] rounded border-2 border-dashed border-sky-400/80 bg-sky-500/15 flex items-center justify-center text-[10px] font-mono text-sky-200">
                    End-Screen Video 2
                  </div>
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-[20%] w-[14%] aspect-square rounded-full border-2 border-dashed border-emerald-400/80 bg-emerald-500/15 flex items-center justify-center text-[9px] font-mono text-emerald-200">
                    Subscribe
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Export progress overlay */}
        {isExporting && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-6 z-20">
            <div className="w-full max-w-sm bg-[#161920] border border-white/[0.12] rounded-lg p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="font-display text-sm font-semibold text-white">
                  Exporting {exportResolution.toUpperCase()} Video
                </span>
                <span className="text-xs font-mono tabular-nums text-[#F59E0B]">
                  {exportProgress}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E85D2A] transition-all duration-150"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                <span className="font-mono tabular-nums truncate">{exportLabel}</span>
                <button
                  type="button"
                  onClick={onCancelExport}
                  className="text-[#9CA3AF] hover:text-white transition-colors shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Export complete overlay */}
        {exportResult && !isExporting && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-6 z-20">
            <div className="w-full max-w-lg bg-[#161920] border border-white/[0.12] rounded-lg p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Video Export Ready
                  </h3>
                  <p className="text-xs text-[#8B93A1] font-mono tabular-nums mt-0.5">
                    {aspectRatio} · {exportResolution.toUpperCase()} ·{' '}
                    {(exportResult.blob.size / (1024 * 1024)).toFixed(2)} MB ·{' '}
                    {exportResult.extension.toUpperCase()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissExportResult}
                  aria-label="Close export dialog"
                  className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <video
                src={exportResult.url}
                controls
                className="w-full max-h-[260px] rounded bg-black border border-white/[0.08]"
              />

              {/* Google Drive Cloud Backup Bar */}
              <div className="mt-3 p-3 rounded-md border border-white/[0.08] bg-[#101318] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#E5E7EB]">Google Drive Backup</div>
                    <div className="text-[11px] text-[#8B93A1] truncate">
                      {!driveAuth.configured
                        ? 'Add Google Desktop Client ID in Settings (or .env.local) to enable Drive uploads'
                        : driveAuth.signedIn
                          ? `Connected as ${driveAuth.email || driveAuth.displayName || 'Google account'}`
                          : 'Save finished MP4 directly to your Google Drive'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {driveAuth.signedIn && (
                      <button
                        type="button"
                        onClick={() => void signOutGoogleDrive().then(() => setDriveAuth(getDriveAuthState()))}
                        className="text-[11px] text-[#8B93A1] hover:text-white"
                      >
                        Sign out
                      </button>
                    )}
                    {!driveResult && (
                      <button
                        type="button"
                        onClick={() => void handleSaveToDrive()}
                        disabled={driveUploading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1F2530] hover:bg-[#2A3241] border border-white/[0.12] disabled:opacity-50 text-xs font-medium text-white transition-colors"
                      >
                        {driveUploading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{driveProgress}%</span>
                          </>
                        ) : (
                          <>
                            <CloudUpload className="w-3.5 h-3.5 text-[#F59E0B]" />
                            <span>Save to Drive</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {driveResult && (
                  <div className="flex items-center justify-between gap-2 text-xs text-emerald-300 pt-1 border-t border-white/[0.06]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Backed up to Google Drive</span>
                    </span>
                    <a
                      href={driveResult.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#F59E0B] hover:text-[#FBBF24] shrink-0"
                    >
                      <span>Open File</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {driveError && <div className="text-[11px] text-red-300">{driveError}</div>}
                {!driveAuth.configured && hasDesktopBridge() && (
                  <button
                    type="button"
                    onClick={() => {
                      openDesktopSettings();
                    }}
                    className="self-start text-[11px] text-[#F59E0B] hover:text-[#FBBF24]"
                  >
                    Open desktop Settings
                  </button>
                )}
              </div>

              {/* YouTube draft upload */}
              <div className="mt-3 p-3 rounded-md border border-white/[0.08] bg-[#101318] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#E5E7EB]">YouTube Draft Upload</div>
                    <div className="text-[11px] text-[#8B93A1] truncate">
                      Uploads the MP4 with your generated title, description, tags and thumbnail. Never goes public automatically.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={ytPrivacy}
                      onChange={(e) => setYtPrivacy(e.target.value as YouTubePrivacy)}
                      disabled={ytUploading}
                      aria-label="YouTube privacy"
                      className="px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded text-[#F1F3F5]"
                    >
                      <option value="private">Private</option>
                      <option value="unlisted">Unlisted</option>
                    </select>
                    {!ytResult && (
                      <button
                        type="button"
                        onClick={() => void handleUploadToYouTube()}
                        disabled={ytUploading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1F2530] hover:bg-[#2A3241] border border-white/[0.12] disabled:opacity-50 text-xs font-medium text-white transition-colors"
                      >
                        {ytUploading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{ytProgress}%</span>
                          </>
                        ) : (
                          <>
                            <CloudUpload className="w-3.5 h-3.5 text-red-400" />
                            <span>Upload to YouTube</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
                {ytResult && (
                  <div className="flex items-center justify-between gap-2 text-xs text-emerald-300 pt-1 border-t border-white/[0.06]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Uploaded as {ytPrivacy} draft</span>
                    </span>
                    <a
                      href={ytResult.studioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#F59E0B] hover:text-[#FBBF24] shrink-0"
                    >
                      <span>Open in Studio</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
                {ytNote && <div className="text-[11px] text-amber-300">{ytNote}</div>}
                {ytError && <div className="text-[11px] text-red-300">{ytError}</div>}
              </div>

              <div className="mt-4 flex items-center justify-end gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={onDismissExportResult}
                  className="px-3.5 py-2 text-xs font-medium text-[#D1D5DB] hover:text-white transition-colors"
                >
                  Back to Editor
                </button>
                <button
                  type="button"
                  onClick={onDownloadSrt}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-white/[0.14] bg-[#1D2129] hover:bg-[#252B36] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download .SRT</span>
                </button>
                <a
                  href={exportResult.url}
                  download={downloadFilename}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#E85D2A] hover:bg-[#D45020] text-xs font-semibold text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download {exportResult.extension.toUpperCase()}</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Studio transport bar */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#14171C] px-5 py-3 flex items-center gap-4">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPrevScene}
            disabled={scenes.length === 0}
            aria-label="Previous scene"
            className="p-2 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={scenes.length === 0}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-md bg-white text-[#0E1013] hover:bg-[#E5E7EB] disabled:opacity-35 flex items-center justify-center transition-colors"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onNextScene}
            disabled={scenes.length === 0}
            aria-label="Next scene"
            className="p-2 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Scrubbable timeline progress */}
        <div className="flex-1 flex items-center gap-3 min-w-0">
          <span className="text-xs font-mono tabular-nums text-[#E5E7EB] whitespace-nowrap">
            {formatTimecode(currentTime)}
          </span>
          <div className="relative flex-1 flex items-center h-6">
            <div className="w-full h-1.5 bg-white/[0.1] rounded-full overflow-hidden relative">
              <div
                className="h-full bg-[#E85D2A]"
                style={{
                  width: totalDuration > 0 ? `${(currentTime / totalDuration) * 100}%` : '0%',
                }}
              />
              {sceneTicks.map((pct, i) => (
                <div
                  key={i}
                  className="absolute top-0 bottom-0 w-px bg-black/70"
                  style={{ left: `${pct}%` }}
                />
              ))}
            </div>
            <input
              type="range"
              aria-label="Video timeline scrubber"
              min={0}
              max={Math.max(0.1, totalDuration)}
              step={0.05}
              value={Math.min(currentTime, totalDuration)}
              disabled={scenes.length === 0}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-default"
            />
          </div>
          <span className="text-xs font-mono tabular-nums text-[#8B93A1] whitespace-nowrap">
            {formatTimecode(totalDuration)}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="p-2 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
        >
          {muted ? <VolumeX className="w-4 h-4 text-[#E85D2A]" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {aspectRatio === '9:16' && (
          <button
            type="button"
            onClick={() =>
              setSafeZoneOverlay((prev) =>
                prev === 'none' ? 'yt-shorts' : prev === 'yt-shorts' ? 'ig-reels' : 'none',
              )
            }
            className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors shrink-0 ${
              safeZoneOverlay !== 'none'
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-white/[0.1] bg-white/[0.04] text-[#9CA3AF] hover:text-white'
            }`}
            title="Cycle 9:16 Safe-Zone Overlay: Off / YouTube Shorts / Instagram Reels"
          >
            {safeZoneOverlay === 'none'
              ? 'Safe Zone'
              : safeZoneOverlay === 'yt-shorts'
                ? 'YT Shorts Zone'
                : 'IG Reels Zone'}
          </button>
        )}
        {aspectRatio === '16:9' && (
          <button
            type="button"
            onClick={() => setShowEndScreenGuide((v) => !v)}
            className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors shrink-0 ${
              showEndScreenGuide
                ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                : 'border-white/[0.1] bg-white/[0.04] text-[#9CA3AF] hover:text-white'
            }`}
            title="Show YouTube End-Screen 2-video + subscribe wireframe during final 15s"
          >
            End-Screen Guide
          </button>
        )}
        <button
          type="button"
          disabled={scenes.length === 0}
          onClick={() => {
            const el = canvasRef.current;
            if (!el) return;
            if (document.fullscreenElement) {
              void document.exitFullscreen().catch(() => {});
            } else {
              void el.requestFullscreen?.().catch(() => {});
            }
          }}
          aria-label="Toggle fullscreen monitor"
          title="Fullscreen Monitor Mode"
          className="p-2 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] disabled:opacity-35 transition-colors shrink-0"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
