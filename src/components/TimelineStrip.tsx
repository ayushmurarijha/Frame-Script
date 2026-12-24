import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  Layers,
  Loader2,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { computeZoomedCardWidthPx, isDroppedAudioFile, SCENE_COLOR_TAG_META, type SceneColorTag } from '../utils/timelineUxV2';
import type { CameraMotion, SceneItem, SceneTransition, VisualType } from '../types/video';
import { computeTimelineChapters } from '../utils/timelineEditorOps';

interface TimelineStripProps {
  scenes: SceneItem[];
  selectedSceneId: string | null;
  activePlayheadSceneId: string | null;
  isPlaying?: boolean;
  totalDuration: number;
  onSelectScene: (sceneId: string) => void;
  onAddScene: () => void;
  onDuplicateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onMoveScene: (sceneId: string, dir: -1 | 1) => void;
  onSpinOffShort?: () => void;
  onRestoreFullVideo?: () => void;
  onRetryFlaggedPhotos?: () => void;
  isRetryingPhotos?: boolean;
  onDropSceneImage?: (sceneId: string, file: File) => void;
  onReorderScene?: (fromId: string, toId: string) => void;
  onBulkUpdateScenes?: (
    ids: Set<string>,
    patch: { visualType?: VisualType; cameraMotion?: CameraMotion; transition?: SceneTransition },
  ) => void;
  onSearchReplace?: (findText: string, replaceText: string) => number;
  onHoverScrubScene?: (sceneId: string, progress01: number) => void;
  rippleDelete?: boolean;
  onToggleRippleDelete?: () => void;
  onToggleLockScene?: (sceneId: string) => void;
  onChangeSceneColorTag?: (sceneId: string, tag: SceneColorTag) => void;
  onDropSceneAudio?: (sceneId: string, file: File) => void;
}

function formatTotalRuntime(sec: number): string {
  if (sec < 60) return `${sec.toFixed(1)}s total`;
  const total = Math.floor(sec);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} total`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} total`;
}

function StickmanMiniGlyph() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="w-7 h-7 text-[#D1D5DB]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="20" cy="10" r="4.5" />
      <line x1="20" y1="14.5" x2="20" y2="26" />
      <line x1="20" y1="18" x2="12" y2="22" />
      <line x1="20" y1="18" x2="29" y2="14" />
      <line x1="20" y1="26" x2="14" y2="35" />
      <line x1="20" y1="26" x2="26" y2="35" />
    </svg>
  );
}

export function TimelineStrip({
  scenes,
  selectedSceneId,
  activePlayheadSceneId,
  isPlaying = false,
  totalDuration,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onMoveScene,
  onSpinOffShort,
  onRestoreFullVideo,
  onRetryFlaggedPhotos,
  isRetryingPhotos = false,
  onDropSceneImage,
  onReorderScene,
  onBulkUpdateScenes,
  onSearchReplace,
  onHoverScrubScene,
  rippleDelete = true,
  onToggleRippleDelete,
  onToggleLockScene,
  onChangeSceneColorTag,
  onDropSceneAudio,
}: TimelineStripProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [showWarningsOnly, setShowWarningsOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null);
  const [collapsedChapters, setCollapsedChapters] = useState<Set<number>>(new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [replaceNote, setReplaceNote] = useState<string | null>(null);

  const chapters = computeTimelineChapters(scenes, 6);
  const collapsedSceneIds = new Set<string>();
  chapters.forEach((ch) => {
    if (collapsedChapters.has(ch.chapterIndex)) {
      for (let i = ch.startIdx; i <= ch.endIdx; i++) {
        if (scenes[i]) collapsedSceneIds.add(scenes[i].id);
      }
    }
  });
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const warningCount = scenes.filter((s) => s.warnings && s.warnings.length > 0).length;
  const visibleScenes = (showWarningsOnly
    ? scenes.filter((s) => s.warnings && s.warnings.length > 0)
    : scenes
  ).filter((s) => !collapsedSceneIds.has(s.id));

  // Automatically keep the active playhead or selected scene visible on long timelines
  useEffect(() => {
    const targetId = isPlaying ? activePlayheadSceneId : selectedSceneId;
    if (!targetId) return;
    const node = cardRefs.current.get(targetId);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activePlayheadSceneId, selectedSceneId, isPlaying]);

  return (
    <div className="relative z-10 shrink-0 border-t border-white/[0.08] bg-[#14171C]">
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
          <span className="font-semibold text-[#E5E7EB]">Storyboard Timeline</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatTotalRuntime(totalDuration)}</span>
        </div>

        <div className="flex items-center gap-2">
          {warningCount > 0 && onRetryFlaggedPhotos && (
            <button
              type="button"
              onClick={onRetryFlaggedPhotos}
              disabled={isRetryingPhotos}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 disabled:opacity-50 transition-colors whitespace-nowrap"
              title="Re-fetch photos only for scenes with missing-photo warnings"
            >
              {isRetryingPhotos && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{isRetryingPhotos ? 'Retrying Photos...' : 'Retry Flagged Photos'}</span>
            </button>
          )}
          {warningCount > 0 && (
            <button
              type="button"
              onClick={() => setShowWarningsOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap border ${
                showWarningsOnly
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                  : 'bg-white/[0.04] text-amber-300/90 border-white/[0.08] hover:bg-amber-500/10'
              }`}
              title="Filter timeline to only show scenes with warnings"
            >
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-500 text-[#0E1013] text-[10px] font-bold">
                !
              </span>
              <span>{showWarningsOnly ? `Showing Warnings (${warningCount})` : `Warnings (${warningCount})`}</span>
            </button>
          )}
          {onRestoreFullVideo && (
            <button
              type="button"
              onClick={onRestoreFullVideo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 transition-colors whitespace-nowrap"
              title="Restore full timeline from before Spin Off Short"
            >
              <span>Restore Full Video</span>
            </button>
          )}
          {onSpinOffShort && scenes.length > 3 && (
            <button
              type="button"
              onClick={onSpinOffShort}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#E5E7EB] bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] transition-colors whitespace-nowrap"
              title="Trim timeline to the first ~45s hook and switch to 9:16 vertical Shorts format"
            >
              <span>Spin Off Short (9:16)</span>
            </button>
          )}
          {onSearchReplace && scenes.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                searchOpen
                  ? 'bg-white/[0.12] text-white border-white/[0.2]'
                  : 'bg-white/[0.04] text-[#D1D5DB] border-white/[0.08] hover:bg-white/[0.08]'
              }`}
              title="Find & Replace across all scenes"
            >
              <span>Find &amp; Replace</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAddScene}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#E5E7EB] hover:text-white hover:bg-white/[0.07] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Scene</span>
          </button>
        </div>
      </div>

      {/* Search & Replace Across Scenes */}
      {searchOpen && onSearchReplace && (
        <div className="px-5 py-2 border-b border-white/[0.06] bg-[#101318] flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Find text..."
            className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB] w-40"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with..."
            className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB] w-40"
          />
          <button
            type="button"
            onClick={() => {
              const count = onSearchReplace(findText, replaceText);
              setReplaceNote(count > 0 ? `Replaced ${count} match(es).` : 'No matches found.');
            }}
            className="px-2.5 py-1 rounded bg-[#E85D2A] hover:bg-[#D45020] text-white font-medium"
          >
            Replace All
          </button>
          {replaceNote && <span className="text-emerald-300 text-[11px]">{replaceNote}</span>}
        </div>
      )}

      {/* Multi-Select Bulk Actions Bar */}
      {selectedIds.size > 1 && onBulkUpdateScenes && (
        <div className="px-5 py-2 border-b border-white/[0.06] bg-[#1A1F2A] flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-amber-300">{selectedIds.size} scenes selected</span>
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              onBulkUpdateScenes(selectedIds, { visualType: e.target.value as VisualType });
              e.target.value = '';
            }}
            className="px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
          >
            <option value="">Set Visual Type...</option>
            <option value="cinematic">Photo B-Roll</option>
            <option value="motion-story">Moving Story</option>
            <option value="stat-card">Stat Card</option>
            <option value="stickman">Stickman</option>
          </select>
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              onBulkUpdateScenes(selectedIds, { cameraMotion: e.target.value as CameraMotion });
              e.target.value = '';
            }}
            className="px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
          >
            <option value="">Set Camera...</option>
            <option value="ken-burns">Ken Burns</option>
            <option value="zoom-in">Zoom In</option>
            <option value="zoom-out">Zoom Out</option>
            <option value="pan-left">Pan Left</option>
            <option value="pan-right">Pan Right</option>
          </select>
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              onBulkUpdateScenes(selectedIds, { transition: e.target.value as SceneTransition });
              e.target.value = '';
            }}
            className="px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
          >
            <option value="">Set Transition...</option>
            <option value="crossfade">Crossfade</option>
            <option value="zoom-cut">Zoom Cut</option>
            <option value="whip-pan">Whip Pan</option>
            <option value="film-dissolve">Film Dissolve</option>
          </select>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="ml-auto text-[#9CA3AF] hover:text-white"
          >
            Clear Selection
          </button>
        </div>
      )}

      {/* Chapter Dividers Strip (Collapsible) */}
      {chapters.length > 1 && (
        <div className="px-5 py-1.5 border-b border-white/[0.05] bg-[#11141A] flex items-center gap-1.5 overflow-x-auto">
          {chapters.map((ch) => {
            const isCollapsed = collapsedChapters.has(ch.chapterIndex);
            return (
              <button
                key={ch.chapterIndex}
                type="button"
                onClick={() =>
                  setCollapsedChapters((prev) => {
                    const next = new Set(prev);
                    if (next.has(ch.chapterIndex)) next.delete(ch.chapterIndex);
                    else next.add(ch.chapterIndex);
                    return next;
                  })
                }
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap transition-colors ${
                  isCollapsed
                    ? 'bg-white/[0.03] text-[#6B7280] border-white/[0.06] line-through'
                    : 'bg-white/[0.07] text-[#D1D5DB] border-white/[0.12] hover:bg-white/[0.12]'
                }`}
                title="Click to collapse/expand chapter scenes"
              >
                {ch.label} ({ch.endIdx - ch.startIdx + 1})
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-stretch gap-3 px-5 py-3.5 overflow-x-auto">
        {scenes.length === 0 ? (
          <div className="text-xs text-[#6B7280] py-6">
            Scenes appear here once generated. You can reorder scenes, swap celebrity photos, or
            customize stickman animations individually.
          </div>
        ) : visibleScenes.length === 0 ? (
          <div className="flex items-center gap-3 text-xs text-[#9CA3AF] py-6">
            <span>No flagged scenes remaining.</span>
            <button
              type="button"
              onClick={() => setShowWarningsOnly(false)}
              className="px-2.5 py-1 rounded bg-white/[0.08] text-white hover:bg-white/[0.14] transition-colors"
            >
              Show all scenes
            </button>
          </div>
        ) : (
          visibleScenes.map((scene) => {
            const idx = scenes.findIndex((s) => s.id === scene.id);
            const isSelected = scene.id === selectedSceneId;
            const isActive = scene.id === activePlayheadSceneId;
            const showPhoto =
              (scene.visualType === 'cinematic' ||
                scene.visualType === 'celebrity' ||
                scene.visualType === 'split' ||
                scene.visualType === 'ai-art') &&
              scene.selectedPhotoUrl &&
              !failedImages[scene.selectedPhotoUrl];

            const visualLabel =
              scene.visualType === 'motion-story'
                ? 'Story'
                : scene.visualType === 'stat-card'
                  ? 'Stat Card'
                  : scene.visualType === 'ai-art'
                    ? 'Hybrid Art'
                    : scene.visualType === 'cinematic'
                      ? 'Cinematic'
                      : scene.visualType === 'celebrity'
                        ? 'Celebrity'
                        : scene.visualType === 'split'
                          ? 'Split'
                          : 'Stickman';

            return (
              <div
                key={scene.id}
                ref={(el) => {
                  if (el) {
                    cardRefs.current.set(scene.id, el);
                  } else {
                    cardRefs.current.delete(scene.id);
                  }
                }}
                draggable={Boolean(onReorderScene)}
                onDragStart={() => setDraggedSceneId(scene.id)}
                onDragEnd={() => setDraggedSceneId(null)}
                onClick={(e) => {
                  if (e.shiftKey) {
                    e.preventDefault();
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (selectedSceneId) next.add(selectedSceneId);
                      if (next.has(scene.id)) next.delete(scene.id);
                      else next.add(scene.id);
                      return next;
                    });
                    return;
                  }
                  setSelectedIds(new Set());
                  onSelectScene(scene.id);
                }}
                onMouseMove={(e) => {
                  if (!onHoverScrubScene || isPlaying) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  onHoverScrubScene(scene.id, pct);
                }}
                onDragOver={(e) => {
                  if (draggedSceneId && draggedSceneId !== scene.id) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    return;
                  }
                  if (onDropSceneImage && e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                  }
                }}
                onDrop={(e) => {
                  if (draggedSceneId && draggedSceneId !== scene.id && onReorderScene) {
                    e.preventDefault();
                    e.stopPropagation();
                    onReorderScene(draggedSceneId, scene.id);
                    setDraggedSceneId(null);
                    return;
                  }
                  if (!onDropSceneImage) return;
                  const file = Array.from(e.dataTransfer.files || []).find((f) => f.type.startsWith('image/'));
                  if (file) {
                    e.preventDefault();
                    e.stopPropagation();
                    onDropSceneImage(scene.id, file);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectScene(scene.id);
                  }
                }}
                className={`group shrink-0 w-[212px] rounded-md border text-left transition-colors cursor-pointer overflow-hidden flex flex-col ${
                  isSelected
                    ? 'border-[#E85D2A] bg-[#1C2028]'
                    : isActive
                      ? 'border-white/30 bg-[#191D24]'
                      : 'border-white/[0.08] bg-[#171A20] hover:border-white/[0.2]'
                }`}
              >
                {/* Visual pacing heatmap bar (<5s snappy, 5-9s steady, >9s slow) */}
                {(() => {
                  const dur = scene.duration || 0;
                  const pacingClass =
                    dur <= 5
                      ? 'bg-emerald-400/90'
                      : dur <= 9
                        ? 'bg-sky-400/90'
                        : 'bg-amber-400/95';
                  const pacingLabel =
                    dur <= 5 ? 'Snappy pace' : dur <= 9 ? 'Steady pace' : 'Slow scene (>9s)';
                  return (
                    <div
                      className={`h-[3px] w-full shrink-0 ${pacingClass}`}
                      title={`${pacingLabel} (${dur.toFixed(1)}s)`}
                    />
                  );
                })()}
                {/* Thumbnail preview */}
                <div className="relative h-20 lg:h-24 w-full bg-[#0E1013] border-b border-white/[0.06] overflow-hidden flex">
                  {scene.warnings && scene.warnings.length > 0 && (
                    <div
                      title={scene.warnings.join(' • ')}
                      className="absolute top-1.5 right-1.5 z-20 flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/95 text-[#0E1013] text-[11px] font-bold shadow"
                    >
                      !
                    </div>
                  )}
                  {scene.visualType === 'motion-story' ? (
                    <div className="relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#132230] via-[#121824] to-[#1D1510] px-2.5 text-center overflow-hidden">
                      {scene.selectedPhotoUrl && !failedImages[scene.selectedPhotoUrl] && (
                        <img
                          src={scene.selectedPhotoUrl}
                          alt={scene.storyMotion?.headline || 'Story motion'}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [scene.selectedPhotoUrl]: true,
                            }))
                          }
                          className="absolute inset-0 w-full h-full object-cover opacity-25"
                        />
                      )}
                      <div className="relative z-10 flex flex-col items-center gap-0.5 max-w-full">
                        <Layers className="w-4 h-4 text-[#F59E0B] mb-0.5" />
                        <span className="text-[11px] font-semibold text-white truncate max-w-[176px]">
                          {scene.storyMotion?.headline || scene.photoCaption || 'Moving Story'}
                        </span>
                        <span className="text-[10px] text-[#CBD5E1]/75 capitalize">
                          {(scene.storyMotion?.template || 'parallax-diorama').replace(/-/g, ' ')}
                        </span>
                      </div>
                    </div>
                  ) : scene.visualType === 'split' ? (
                    <>
                      <div className="w-1/2 h-full overflow-hidden bg-[#12151B] flex items-center justify-center border-r border-white/[0.08]">
                        {showPhoto ? (
                          <img
                            src={scene.selectedPhotoUrl}
                            alt={scene.celebrityName || 'Celebrity'}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [scene.selectedPhotoUrl]: true,
                              }))
                            }
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <User className="w-5 h-5 text-[#6B7280]" />
                        )}
                      </div>
                      <div className="w-1/2 h-full flex items-center justify-center bg-[#181C24]">
                        <StickmanMiniGlyph />
                      </div>
                    </>
                  ) : scene.visualType === 'stat-card' ? (
                    <div className="relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#161B24] via-[#10141C] to-[#1D1610] px-2.5 text-center overflow-hidden">
                      <span className="text-sm font-bold text-[#FBBF24] truncate max-w-[180px]">
                        {scene.calloutStat || scene.storyMotion?.metricEnd || 'KEY STAT'}
                      </span>
                      <span className="text-[10px] text-[#CBD5E1]/80 truncate max-w-[172px] mt-0.5">
                        {scene.storyMotion?.headline || scene.photoCaption || 'Callout Card'}
                      </span>
                    </div>
                  ) : scene.visualType === 'celebrity' || scene.visualType === 'cinematic' || scene.visualType === 'ai-art' ? (
                    showPhoto ? (
                      <img
                        src={scene.selectedPhotoUrl}
                        alt={scene.photoCaption || scene.celebrityName || scene.brollQuery || 'Scene visual'}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [scene.selectedPhotoUrl]: true,
                          }))
                        }
                        className={`w-full h-full object-cover ${
                          scene.visualType === 'celebrity' ? 'object-top' : 'object-center'
                        }`}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#9CA3AF] bg-gradient-to-br from-[#16202C] to-[#0B0E14] px-2">
                        {scene.visualType === 'cinematic' || scene.visualType === 'ai-art' ? (
                          <Film className="w-5 h-5 mb-1 text-[#F59E0B]" />
                        ) : (
                          <User className="w-5 h-5 mb-1" />
                        )}
                        <span className="text-[11px] truncate max-w-[172px]">
                          {scene.photoCaption || scene.celebrityName || scene.brollQuery || 'Cinematic Stage'}
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#181C24]">
                      <StickmanMiniGlyph />
                      <span className="text-[10px] text-[#8B93A1] capitalize mt-0.5">
                        {scene.stickman.action}
                      </span>
                    </div>
                  )}

                  {/* Quick reorder / action toolbar on hover or select */}
                  <div
                    className={`absolute top-1.5 right-1.5 flex items-center gap-0.5 bg-[#0E1013]/85 rounded p-0.5 border border-white/10 transition-opacity ${
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveScene(scene.id, -1)}
                      aria-label="Move scene left"
                      className="p-1 text-[#9CA3AF] hover:text-white disabled:opacity-30"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === scenes.length - 1}
                      onClick={() => onMoveScene(scene.id, 1)}
                      aria-label="Move scene right"
                      className="p-1 text-[#9CA3AF] hover:text-white disabled:opacity-30"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateScene(scene.id)}
                      aria-label="Duplicate scene"
                      className="p-1 text-[#9CA3AF] hover:text-white"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteScene(scene.id)}
                      aria-label="Delete scene"
                      className="p-1 text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Scene metadata & narration snippet */}
                <div className="p-2.5 flex flex-col gap-1 flex-1">
                  <div className="flex items-center justify-between text-[11px] text-[#8B93A1] font-mono tabular-nums">
                    <span>
                      {String(idx + 1).padStart(2, '0')} · {visualLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {scene.audioStatus === 'generating' && (
                        <Loader2 className="w-3 h-3 animate-spin text-[#F59E0B]" />
                      )}
                      {scene.duration.toFixed(1)}s
                    </span>
                  </div>
                  <p className="text-xs text-[#D1D5DB] line-clamp-2 leading-snug">
                    {scene.narration || 'Empty scene narration'}
                  </p>
                  {scene.waveformPeaks && scene.waveformPeaks.length > 0 && (
                    <div
                      className="mt-1 h-4 flex items-end gap-[1.5px] opacity-80"
                      title="Voiceover waveform preview (spot silent gaps or loud peaks)"
                    >
                      {scene.waveformPeaks.map((pk, wi) => (
                        <div
                          key={wi}
                          className={`flex-1 rounded-t-[1px] ${pk > 0.92 ? 'bg-amber-400' : 'bg-[#E85D2A]/80'}`}
                          style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
