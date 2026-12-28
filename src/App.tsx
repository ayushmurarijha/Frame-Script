import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Download, Film, FolderOpen, Loader2, Save, Terminal } from 'lucide-react';
import { AudioPanel } from './components/AudioPanel';
import { DebugLogDrawer } from './components/DebugLogDrawer';
import { ExportSettingsMenu } from './components/ExportSettingsMenu';
import { checkStoryboardCoverage, scenesMissingVoice } from './utils/storyboardCheck';
import {
  buildProjectFile,
  loadStoredScenes,
  parseProjectFile,
  projectFileName,
  saveStoredScenes,
} from './utils/projectStorage';
import { SceneInspector } from './components/SceneInspector';
import { ScriptPanel } from './components/ScriptPanel';
import { SubtitlePanel } from './components/SubtitlePanel';
import { TimelineStrip } from './components/TimelineStrip';
import { VideoMonitor } from './components/VideoMonitor';
import { YouTubeKitPanel } from './components/YouTubeKitPanel';
import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_NARRATOR_SETTINGS,
  DEFAULT_SUBTITLE_SETTINGS,
  getNarratorAvatarImageUrl,
  getNarratorPresetById,
  getRecommendedAvatarForPersona,
  SAMPLE_SCRIPTS,
  VOICE_PERSONAS,
} from './data/sampleScripts';
import { StudioAudioController } from './engine/audioPlaybackController';
import {
  exportProjectWithFfmpeg,
  quantizeScenesForFps,
  renderMasterMixWithMetrics,
} from './engine/ffmpegExporter';
import { applyBeatSyncedCuts, MOOD_BPM_MAP } from './utils/audioMastering';
import {
  composeBackgroundMusic,
  decodeBase64Audio,
  sliceAudioBufferIntoScenes,
} from './engine/musicComposer';
import { computeWordTimingsFromAudio, trimAudioBufferSilence } from './engine/subtitleSync';
import {
  buildSrtSubtitles,
  type ExportResult,
  exportProjectToVideo,
} from './engine/videoExporter';
import {
  ApiResponseError,
  parseJsonResponse,
  splitScriptIntoChapters,
} from './utils/apiClient';
import { parseUniversalScript } from './utils/scriptParser';
import { runPreExportQa, type QaReport } from './utils/preExportQa';
import PreExportQaDialog from './components/PreExportQaDialog';
import TrackOverview from './components/TrackOverview';
import { getOfflineTtsFallback } from './utils/offlineTtsPref';
import {
  DEFAULT_EXPORT_FPS,
  DEFAULT_EXPORT_QUALITY,
  isExportQuality,
  isExportResolution,
  normalizeExportFps,
} from './utils/exportQuality';
import { assignSfxToScenes, chapterForWordIndex } from './utils/quoteMarkup';
import { collectSourceCues } from './utils/sourceChips';
import { applyPacingSplits, checkPacing } from './utils/pacingCheck';
import { applyStatFixes, findStatMismatches } from './utils/statCheck';
import { computeWaveformPeaks } from './utils/voiceIntelligence';
import {
  applyBulkSceneUpdate,
  deleteProjectFromDashboard,
  loadRecentProjects,
  mergeSceneWithNext,
  reorderScenesById,
  saveProjectToDashboard,
  searchAndReplaceScenes,
  splitSceneManually,
  type SavedProjectSummary,
} from './utils/timelineEditorOps';
import { loadSavedOutroTemplate, saveOutroTemplate } from './utils/distributionTools';
import { createSponsorSlotScene } from './utils/scriptResearchV2';
import { buildAudioStemsManifest, computeVoiceSpeedMatch } from './utils/audioDesignV2';
import {
  deleteSceneWithRippleMode,
  KEYBOARD_SHORTCUTS,
  loadAutosaveSnapshots,
  pushAutosaveSnapshot,
  WORKSPACE_ACCENT_STORAGE_KEY,
  WORKSPACE_ACCENT_THEMES,
  type WorkspaceAccentId,
} from './utils/timelineUxV2';
import {
  formatCanvasResolutionBadge,
  getExportMilestoneAnnouncement,
  HIGH_CONTRAST_STORAGE_KEY,
  QUICK_START_TEMPLATES,
  resetStudioLocalStorage,
  STUDIO_CHANGELOG,
} from './utils/polishAccessibilityV2';
import type {
  AspectRatio,
  AudioSettings,
  DebugLogEntry,
  ExportFps,
  ExportQuality,
  ExportResolution,
  MusicMood,
  NarratorAvatarSettings,
  SceneItem,
  StoryboardApiResponse,
  SubtitleSettings,
  TranscriptChunk,
  VisualMix,
  StoryboardTonePreset,
  VisualStylePresetId,
  VoiceName,
  WordTiming,
  YouTubeKitResult,
} from './types/video';

type InspectorTab = 'script' | 'scene' | 'subtitles' | 'audio' | 'publish';

const STORAGE_KEY = 'framescript_studio_prefs_v2';

interface StoredPrefs {
  title?: string;
  script?: string;
  aspectRatio?: AspectRatio;
  visualMix?: VisualMix;
  visualStylePreset?: VisualStylePresetId;
  tonePreset?: StoryboardTonePreset;
  customStylePrompt?: string;
  exportResolution?: ExportResolution;
  exportFps?: ExportFps;
  exportQuality?: ExportQuality;
  subtitles?: SubtitleSettings;
  audio?: Partial<AudioSettings>;
  narrator?: Partial<NarratorAvatarSettings>;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredPrefs;
  } catch {
    return {};
  }
}

function makeSceneId(): string {
  return `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  const [activeTab, setActiveTab] = useState<InspectorTab>('script');
  const [title, setTitle] = useState(initialPrefs.title || SAMPLE_SCRIPTS[0].label);
  const [script, setScript] = useState(initialPrefs.script || SAMPLE_SCRIPTS[0].script);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    initialPrefs.aspectRatio || '16:9',
  );
  const [visualMix, setVisualMix] = useState<VisualMix>(initialPrefs.visualMix || 'balanced');
  const [visualStylePreset, setVisualStylePreset] = useState<VisualStylePresetId>(
    initialPrefs.visualStylePreset || 'auto',
  );
  const [tonePreset, setTonePreset] = useState<StoryboardTonePreset>(
    initialPrefs.tonePreset || 'documentary',
  );
  const [approvedBeatSheet, setApprovedBeatSheet] = useState<
    Array<{ act: number; label: string; title: string; summary: string; wordCount: number }>
  >([]);
  const [customStylePrompt, setCustomStylePrompt] = useState(
    initialPrefs.customStylePrompt || '',
  );
  const [exportResolution, setExportResolution] = useState<ExportResolution>(
    isExportResolution(initialPrefs.exportResolution) ? initialPrefs.exportResolution : '1080p',
  );
  const [exportFps, setExportFps] = useState<ExportFps>(
    initialPrefs.exportFps ? normalizeExportFps(initialPrefs.exportFps) : DEFAULT_EXPORT_FPS,
  );
  const [exportQuality, setExportQuality] = useState<ExportQuality>(
    isExportQuality(initialPrefs.exportQuality) ? initialPrefs.exportQuality : DEFAULT_EXPORT_QUALITY,
  );
  const [subtitles, setSubtitles] = useState<SubtitleSettings>({
    ...DEFAULT_SUBTITLE_SETTINGS,
    ...(initialPrefs.subtitles ?? {}),
  });
  const [audio, setAudio] = useState<AudioSettings>({
    ...DEFAULT_AUDIO_SETTINGS,
    ...(initialPrefs.audio ?? {}),
    customMusicName: null,
  });
  const [narrator, setNarrator] = useState<NarratorAvatarSettings>(() => {
    const merged: NarratorAvatarSettings = {
      ...DEFAULT_NARRATOR_SETTINGS,
      ...(initialPrefs.narrator ?? {}),
    };
    if (merged.presetId === 'custom' && !merged.customImageUrl) {
      merged.presetId = DEFAULT_NARRATOR_SETTINGS.presetId;
    }
    return merged;
  });

  // Restore the last storyboard so a refresh no longer wipes generated scenes and manual edits.
  const [scenes, setScenesRaw] = useState<SceneItem[]>(() => loadStoredScenes());
  const undoStackRef = useRef<SceneItem[][]>([]);
  const redoStackRef = useRef<SceneItem[][]>([]);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));
  const [uiMode, setUiMode] = useState<'simple' | 'pro'>(() => {
    try {
      return localStorage.getItem('framescript_ui_mode') === 'simple' ? 'simple' : 'pro';
    } catch {
      return 'pro';
    }
  });
  const [isRunningFullProduction, setIsRunningFullProduction] = useState(false);
  const [rippleDelete, setRippleDelete] = useState(true);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [miniPipOpen, setMiniPipOpen] = useState(false);
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HIGH_CONTRAST_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [resetConfirmStep, setResetConfirmStep] = useState<0 | 1 | 2>(0);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [accentTheme, setAccentTheme] = useState<WorkspaceAccentId>(() => {
    try {
      const saved = localStorage.getItem(WORKSPACE_ACCENT_STORAGE_KEY) as WorkspaceAccentId | null;
      return saved && saved in WORKSPACE_ACCENT_THEMES ? saved : 'orange';
    } catch {
      return 'orange';
    }
  });
  // Press '?' anywhere outside inputs to toggle Keyboard Shortcut Cheat-Sheet
  useEffect(() => {
    const onQuestionKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen((v) => !v);
      } else if (e.key === 'Escape' && shortcutsModalOpen) {
        setShortcutsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onQuestionKey);
    return () => window.removeEventListener('keydown', onQuestionKey);
  }, [shortcutsModalOpen]);

  // Apply custom workspace accent CSS variable
  useEffect(() => {
    document.documentElement.style.setProperty('--studio-accent', WORKSPACE_ACCENT_THEMES[accentTheme].hex);
  }, [accentTheme]);

  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    try { localStorage.setItem(HIGH_CONTRAST_STORAGE_KEY, highContrast ? '1' : '0'); } catch {}
  }, [highContrast]);


  useEffect(() => {
    const onOff = () => setIsOffline(true);
    const onOn = () => setIsOffline(false);
    window.addEventListener('offline', onOff);
    window.addEventListener('online', onOn);
    return () => {
      window.removeEventListener('offline', onOff);
      window.removeEventListener('online', onOn);
    };
  }, []);
  const [recentProjects, setRecentProjects] = useState<SavedProjectSummary[]>(() => loadRecentProjects());

  const setScenes = useCallback((updater: SceneItem[] | ((prev: SceneItem[]) => SceneItem[])) => {
    setScenesRaw((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next !== prev && prev.length > 0) {
        undoStackRef.current = [...undoStackRef.current.slice(-29), prev];
        redoStackRef.current = [];
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    setScenesRaw((current) => {
      const previous = undoStackRef.current.pop()!;
      redoStackRef.current = [...redoStackRef.current.slice(-29), current];
      return previous;
    });
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    setScenesRaw((current) => {
      const next = redoStackRef.current.pop()!;
      undoStackRef.current = [...undoStackRef.current.slice(-29), current];
      return next;
    });
  }, []);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [youtubeKit, setYoutubeKit] = useState<YouTubeKitResult | null>(null);
  const [debugDrawerOpen, setDebugDrawerOpen] = useState(false);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);

  const addDebugLog = useCallback(
    (stage: string, message: string, level: DebugLogEntry['level'] = 'info') => {
      const now = new Date();
      const timestamp = now.toTimeString().slice(0, 8);
      const entry: DebugLogEntry = {
        id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp,
        stage,
        message,
        level,
      };
      setDebugLogs((prev) => [entry, ...prev].slice(0, 120));
    },
    [],
  );

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [fullTimelineSnapshot, setFullTimelineSnapshot] = useState<{
    scenes: SceneItem[];
    aspectRatio: AspectRatio;
  } | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [renderTick, setRenderTick] = useState(0);

  // Async workflow state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isGeneratingVoices, setIsGeneratingVoices] = useState(false);
  const [isRetryingPhotos, setIsRetryingPhotos] = useState(false);
  const [voiceProgressLabel, setVoiceProgressLabel] = useState('');
  const generationAbortRef = useRef<AbortController | null>(null);

  // Music audition state
  const [isPreviewingMusic, setIsPreviewingMusic] = useState(false);
  const musicPreviewRef = useRef<{ ctx: AudioContext; source: AudioBufferSourceNode } | null>(
    null,
  );

  // Video Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState('');
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Media caches (CORS-safe images, decoded WAV voiceovers, stereo music AudioBuffer)
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const voiceBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const musicBufferRef = useRef<AudioBuffer | null>(null);
  const customMusicBufferRef = useRef<AudioBuffer | null>(null);
  const audioControllerRef = useRef<StudioAudioController | null>(null);
  const currentTimeRef = useRef<number>(0);
  currentTimeRef.current = currentTime;

  const getLivePlaybackTime = useCallback(() => {
    const ctrl = audioControllerRef.current;
    if (ctrl && ctrl.isPlaying()) {
      return ctrl.getCurrentTime();
    }
    return currentTimeRef.current;
  }, []);

  // Save preferences locally
  useEffect(() => {
    try {
      const payload: StoredPrefs = {
        title,
        script,
        aspectRatio,
        visualMix,
        visualStylePreset,
    tonePreset,

        customStylePrompt,
        exportResolution,
        exportFps,
        exportQuality,
        subtitles,
        audio: {
          voicePersonaId: audio.voicePersonaId,
          voiceName: audio.voiceName,
          voiceStyle: audio.voiceStyle,
          voiceVolume: audio.voiceVolume,
          musicMood: audio.musicMood,
          musicVolume: audio.musicVolume,
          autoDucking: audio.autoDucking,
          trimDeadAir: audio.trimDeadAir,
          sfxEnabled: audio.sfxEnabled,
          sfxVolume: audio.sfxVolume,
        },
        narrator: {
          ...narrator,
          // Keep localStorage under quota if user uploaded a large custom data URL
          customImageUrl:
            narrator.customImageUrl && narrator.customImageUrl.length < 350_000
              ? narrator.customImageUrl
              : '',
        },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [
    title,
    script,
    aspectRatio,
    visualMix,
    visualStylePreset,
    customStylePrompt,
    exportResolution,
    exportFps,
    exportQuality,
    subtitles,
    audio,
    narrator,
  ]);

  // Autosave the storyboard (debounced; voiceover audio is re-generated, not stored)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!saveStoredScenes(scenes) && scenes.length > 0) {
        addDebugLog(
          'Autosave',
          'Storyboard is too large for browser autosave. Use the Save project button to keep a copy.',
          'warn',
        );
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [scenes, addDebugLog]);

  const projectFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveProject = useCallback(() => {
    const file = buildProjectFile({ title, script, scenes });
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = projectFileName(title);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    addDebugLog('Project', `Saved project "${title}" (${scenes.length} scenes).`, 'success');
  }, [title, script, scenes, addDebugLog]);

  const handleOpenProject = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.target;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        if (file.size > 60 * 1024 * 1024) throw new Error('Project file is too large.');
        const project = parseProjectFile(await file.text());
        setTitle(project.title);
        setScript(project.script);
        setScenes(project.scenes);
        setSelectedSceneId(project.scenes[0]?.id ?? null);
        addDebugLog(
          'Project',
          `Opened "${project.title}" (${project.scenes.length} scenes). Regenerate voiceover to hear narration.`,
          'success',
        );
      } catch (err) {
        addDebugLog('Project', err instanceof Error ? err.message : 'Could not open project file.', 'error');
        window.alert(err instanceof Error ? err.message : 'Could not open project file.');
      }
    },
    [addDebugLog],
  );

  // Initialize & dispose StudioAudioController
  useEffect(() => {
    const ctrl = new StudioAudioController();
    audioControllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      if (musicPreviewRef.current) {
        try {
          musicPreviewRef.current.source.stop();
          void musicPreviewRef.current.ctx.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Total duration (quantized to 24fps frames so preview, playback, SRT & exported MP4 share identical timing)
  const syncedScenes = useMemo(() => {
    const base = audio.beatSyncCuts
      ? applyBeatSyncedCuts(scenes, MOOD_BPM_MAP[audio.musicMood] || 120)
      : scenes;
    return quantizeScenesForFps(base, 24);
  }, [scenes, audio.beatSyncCuts, audio.musicMood]);
  const totalDuration = useMemo(
    () => syncedScenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0),
    [syncedScenes],
  );

  // Preload all scene photos with crossOrigin="anonymous" (never mutate user-selected photos on transient errors)
  const loadingImageUrlsRef = useRef<Set<string>>(new Set());
  const failedImageUrlsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const preloadUrl = (url: string, attempt = 0) => {
      if (!url) return;
      if (imageCacheRef.current.has(url) || loadingImageUrlsRef.current.has(url)) return;
      if ((failedImageUrlsRef.current.get(url) ?? 0) >= 2) return;

      loadingImageUrlsRef.current.add(url);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadingImageUrlsRef.current.delete(url);
        failedImageUrlsRef.current.delete(url);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          imageCacheRef.current.set(url, img);
          setRenderTick((n) => n + 1);
        }
      };
      img.onerror = () => {
        loadingImageUrlsRef.current.delete(url);
        const failures = (failedImageUrlsRef.current.get(url) ?? 0) + 1;
        failedImageUrlsRef.current.set(url, failures);
        const isLocalOrData = url.startsWith('data:') || url.startsWith('/src/');
        if (attempt < 1 && !isLocalOrData) {
          window.setTimeout(() => {
            if (!imageCacheRef.current.has(url)) {
              preloadUrl(url, attempt + 1);
            }
          }, 900);
        }
      };
      img.src = url;
    };

    scenes.forEach((scene) => {
      if (scene.selectedPhotoUrl) {
        preloadUrl(scene.selectedPhotoUrl);
      }
      // For Moving Visual Storytelling (multi-photo drift / collages), preload up to 3 candidate shots
      if (scene.visualType === 'motion-story' && scene.photoCandidates.length > 1) {
        scene.photoCandidates.slice(0, 3).forEach((cand) => {
          if (cand.proxyUrl && cand.proxyUrl !== scene.selectedPhotoUrl) {
            preloadUrl(cand.proxyUrl);
          }
        });
      }
    });
  }, [scenes]);

  // Preload active Narrator Avatar portrait into imageCache so canvas preview & export render it immediately
  useEffect(() => {
    if (!narrator.enabled) return;
    const avatarUrl = getNarratorAvatarImageUrl(narrator);
    if (!avatarUrl || imageCacheRef.current.has(avatarUrl)) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        imageCacheRef.current.set(avatarUrl, img);
        setRenderTick((n) => n + 1);
      }
    };
    img.src = avatarUrl;
  }, [narrator]);

  // Compose cached seamless 8-bar looping soundtrack whenever mood changes (scales to any video length)
  useEffect(() => {
    if (customMusicBufferRef.current) {
      musicBufferRef.current = customMusicBufferRef.current;
      return;
    }
    let cancelled = false;
    void composeBackgroundMusic(audio.musicMood).then((buf) => {
      if (!cancelled) {
        musicBufferRef.current = buf;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [audio.musicMood, audio.customMusicName]);

  // Helper: find scene start time (matches exported 24fps timeline)
  const getSceneStartTime = useCallback(
    (sceneId: string) => {
      let elapsed = 0;
      for (const s of syncedScenes) {
        if (s.id === sceneId) return elapsed;
        elapsed += Math.max(0.5, s.duration);
      }
      return 0;
    },
    [syncedScenes],
  );

  // Active scene at current playhead
  const activePlayheadSceneId = useMemo(() => {
    if (syncedScenes.length === 0) return null;
    let elapsed = 0;
    for (const s of syncedScenes) {
      const dur = Math.max(0.5, s.duration);
      if (currentTime < elapsed + dur) return s.id;
      elapsed += dur;
    }
    return syncedScenes[syncedScenes.length - 1].id;
  }, [syncedScenes, currentTime]);

  const stopPlayback = useCallback(() => {
    audioControllerRef.current?.stop();
    setIsPlaying(false);
  }, []);

  const stopMusicPreview = useCallback(() => {
    if (musicPreviewRef.current) {
      try {
        musicPreviewRef.current.source.stop();
        void musicPreviewRef.current.ctx.close();
      } catch {
        // ignore
      }
      musicPreviewRef.current = null;
    }
    setIsPreviewingMusic(false);
  }, []);

  const startPlaybackFrom = useCallback(
    async (offset: number) => {
      if (scenes.length === 0) return;
      stopMusicPreview();
      const safeStart = offset >= totalDuration - 0.1 ? 0 : Math.max(0, offset);
      setCurrentTime(safeStart);

      // Ensure background music buffer exists before starting
      if (!musicBufferRef.current && audio.musicMood !== 'none' && !customMusicBufferRef.current) {
        musicBufferRef.current = await composeBackgroundMusic(
          audio.musicMood,
          Math.max(18, totalDuration + 4),
        );
      }

      await audioControllerRef.current?.playFrom(
        safeStart,
        syncedScenes,
        voiceBuffersRef.current,
        musicBufferRef.current,
        audio,
        muted,
      );
      setIsPlaying(true);
    },
    [scenes.length, syncedScenes, totalDuration, audio, muted, stopMusicPreview],
  );

  // UI playhead sync loop when playing (~15Hz React state updates so canvas paints at full 60fps without UI lag)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastUiUpdateMs = 0;
    const step = (nowMs: number) => {
      const ctrl = audioControllerRef.current;
      if (!ctrl || !ctrl.isPlaying()) return;
      const t = ctrl.getCurrentTime();
      if (t >= totalDuration - 0.03) {
        setCurrentTime(totalDuration);
        ctrl.stop();
        setIsPlaying(false);
        return;
      }
      if (nowMs - lastUiUpdateMs >= 65) {
        lastUiUpdateMs = nowMs;
        setCurrentTime(t);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration]);

  // Editor keyboard shortcuts: Space (play/pause), Left/Right (prev/next scene), W (next warning)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;

      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (scenes.length === 0) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (isPlaying) {
          stopPlayback();
        } else {
          void startPlaybackFrom(currentTime);
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        const curIdx = scenes.findIndex((s) => s.id === selectedSceneId);
        const nextIdx =
          e.code === 'ArrowRight'
            ? Math.min(scenes.length - 1, curIdx < 0 ? 0 : curIdx + 1)
            : Math.max(0, curIdx < 0 ? 0 : curIdx - 1);
        if (scenes[nextIdx]) {
          setSelectedSceneId(scenes[nextIdx].id);
          setCurrentTime(getSceneStartTime(scenes[nextIdx].id));
        }
        return;
      }

      if (e.code === 'KeyW' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const warned = scenes.filter((s) => s.warnings && s.warnings.length > 0);
        if (warned.length === 0) return;
        e.preventDefault();
        const curIdx = scenes.findIndex((s) => s.id === selectedSceneId);
        const nextWarned =
          scenes.slice(curIdx + 1).find((s) => s.warnings && s.warnings.length > 0) || warned[0];
        if (nextWarned) {
          setSelectedSceneId(nextWarned.id);
          setCurrentTime(getSceneStartTime(nextWarned.id));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scenes, selectedSceneId, isPlaying, currentTime, stopPlayback, startPlaybackFrom, getSceneStartTime]);

  // Generate voiceover for a single scene via /api/tts
  const generateSceneVoiceover = useCallback(
    async (
      sceneId: string,
      text: string,
      voiceName: VoiceName,
      voiceStyle: string,
      trimDeadAir = true,
    ) => {
      if (!text.trim()) return;
      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId ? { ...s, audioStatus: 'generating', audioError: undefined } : s,
        ),
      );
      try {
        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: text.trim(),
            voiceName,
            style: voiceStyle,
            trimDeadAir,
            allowOfflineTts: getOfflineTtsFallback(),
          }),
        });
        const data = await parseJsonResponse<{
          audioBase64?: string;
          transcriptChunks?: TranscriptChunk[];
          error?: string;
        }>(resp);
        if (!resp.ok || !data.audioBase64) {
          throw new Error(data.error || 'Voiceover generation failed.');
        }

        const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
        // Server already trims leading/trailing silence and aligns transcriptChunks to the trimmed WAV
        const decoded = await decodeBase64Audio(ctx, data.audioBase64);
        voiceBuffersRef.current.set(sceneId, decoded);

        const exactDuration = Number(Math.max(1.0, decoded.duration).toFixed(3));
        const peaks = computeWaveformPeaks(decoded, 24);
        const takeEntry = {
          id: `take_${Date.now().toString(36)}`,
          audioBase64: data.audioBase64,
          duration: exactDuration,
          createdAt: new Date().toISOString(),
          label: voiceName,
        };
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  duration: exactDuration,
                  audioBase64: data.audioBase64,
                  audioStatus: 'ready',
                  audioError: undefined,
                  waveformPeaks: peaks,
                  voiceTakes: [takeEntry, ...(s.voiceTakes || [])].slice(0, 3),
                  transcriptChunks: data.transcriptChunks,
                  wordTimings: computeWordTimingsFromAudio(
                    decoded,
                    s.subtitleText || s.narration || text,
                    data.transcriptChunks,
                  ),
                }
              : s,
          ),
        );
        addDebugLog('Voice TTS', `Re-recorded scene voice (${exactDuration.toFixed(1)}s).`, 'success');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Voiceover generation error.';
        addDebugLog('Voice TTS', message, 'error');
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? { ...s, audioStatus: 'error', audioError: message }
              : s,
          ),
        );
      }
    },
    [addDebugLog],
  );

  const handleCancelGeneration = useCallback(() => {
    generationAbortRef.current?.abort();
  }, []);

  // Generate voiceovers in waves of 6 scenes per HTTP call so long 40-100+ scene videos
  // stream live progress, never time out, preserve completed waves, and can be resumed.
  const generateBatchVoiceovers = useCallback(
    async (
      targetScenes: SceneItem[],
      voiceName: VoiceName,
      voiceStyle: string,
      options?: { onlyMissing?: boolean; trimDeadAir?: boolean; signal?: AbortSignal },
    ): Promise<number> => {
      const onlyMissing = options?.onlyMissing ?? false;
      const trimDeadAir = options?.trimDeadAir ?? true;
      const signal = options?.signal;

      const validScenes = targetScenes.filter((s) => {
        if (s.narration.trim().length === 0) return false;
        if (onlyMissing && s.audioStatus === 'ready' && voiceBuffersRef.current.has(s.id)) {
          return false;
        }
        return true;
      });

      if (validScenes.length === 0) {
        return targetScenes.reduce((sum, s) => sum + s.duration, 0);
      }

      const WAVE_SIZE = validScenes.length > 36 ? 8 : 6;
      const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
      const updatedDurations = new Map<string, number>();
      let completedCount = 0;
      let consecutiveFailures = 0;
      let lastError: string | null = null;

      addDebugLog(
        'Voice Synthesis',
        `Synthesizing ${validScenes.length} scene voiceovers (${voiceName}, dead-air trimmer ${trimDeadAir ? 'ON' : 'OFF'}).`,
      );

      for (let start = 0; start < validScenes.length; start += WAVE_SIZE) {
        if (signal?.aborted) break;

        const waveScenes = validScenes.slice(start, start + WAVE_SIZE);
        const waveIds = new Set(waveScenes.map((s) => s.id));
        const waveEnd = Math.min(validScenes.length, start + waveScenes.length);
        const progressText =
          validScenes.length > WAVE_SIZE
            ? `Recording voiceover (${start + 1}–${waveEnd} of ${validScenes.length} scenes)...`
            : `Recording voiceover (${validScenes.length} scenes)...`;

        setGenerationStep(progressText);
        setVoiceProgressLabel(progressText);
        setScenes((prev) =>
          prev.map((s) =>
            waveIds.has(s.id) ? { ...s, audioStatus: 'generating', audioError: undefined } : s,
          ),
        );

        try {
          type BatchTtsResponse = {
            sceneClips?: Array<{
              sceneIndex: number;
              audioBase64: string;
              mimeType: string;
              durationSec: number;
              transcriptChunks?: TranscriptChunk[];
            }>;
            chunks?: Array<{
              sceneIndices: number[];
              audioBase64: string;
              mimeType: string;
              durationSec: number;
            }>;
            audioBase64?: string;
            error?: string;
            retryAfterSeconds?: number;
          };

          const fetchBatchWave = async (): Promise<{ resp: Response; data: BatchTtsResponse }> => {
            const resp = await fetch('/api/tts/batch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal,
              body: JSON.stringify({
                segments: waveScenes.map((s) => s.narration.trim()),
                voiceName,
                style: voiceStyle,
                trimDeadAir,
                allowOfflineTts: getOfflineTtsFallback(),
              }),
            });
            const data = await parseJsonResponse<BatchTtsResponse>(resp);
            return { resp, data };
          };

          let resp: Response;
          let data: BatchTtsResponse;
          try {
            ({ resp, data } = await fetchBatchWave());
          } catch (firstWaveErr) {
            if (
              firstWaveErr instanceof ApiResponseError &&
              firstWaveErr.isTransientGateway &&
              !signal?.aborted
            ) {
              await new Promise((r) => setTimeout(r, Math.max(2000, (firstWaveErr.retryAfterSeconds ?? 0) * 1000)));
              ({ resp, data } = await fetchBatchWave());
            } else {
              throw firstWaveErr;
            }
          }

          const waveDurationMap = new Map<string, number>();
          const waveTimingMap = new Map<string, WordTiming[]>();
          const waveTranscriptMap = new Map<string, TranscriptChunk[] | undefined>();

          if (resp.ok && data.sceneClips && data.sceneClips.length > 0) {
            // Exact per-scene server-trimmed clips + real-time model transcript timestamps — 0ms drift!
            for (const clip of data.sceneClips) {
              const sc = waveScenes[clip.sceneIndex];
              if (!sc || !clip.audioBase64) continue;
              const decoded = await decodeBase64Audio(ctx, clip.audioBase64);
              voiceBuffersRef.current.set(sc.id, decoded);
              const exactDur = Number(Math.max(1.0, decoded.duration).toFixed(3));
              waveDurationMap.set(sc.id, exactDur);
              updatedDurations.set(sc.id, exactDur);
              waveTranscriptMap.set(sc.id, clip.transcriptChunks);
              waveTimingMap.set(
                sc.id,
                computeWordTimingsFromAudio(
                  decoded,
                  sc.subtitleText || sc.narration,
                  clip.transcriptChunks,
                ),
              );
            }
          } else {
            const chunks =
              data.chunks && data.chunks.length > 0
                ? data.chunks
                : data.audioBase64
                  ? [
                      {
                        sceneIndices: waveScenes.map((_, i) => i),
                        audioBase64: data.audioBase64,
                        mimeType: 'audio/wav',
                        durationSec: 0,
                      },
                    ]
                  : [];

            if (!resp.ok || chunks.length === 0) {
              throw new Error(data.error || 'Voiceover generation failed.');
            }

            for (const chunk of chunks) {
              const chunkScenes = chunk.sceneIndices
                .map((idx) => waveScenes[idx])
                .filter((s): s is SceneItem => Boolean(s));
              if (chunkScenes.length === 0) continue;

              const decodedChunk = await decodeBase64Audio(ctx, chunk.audioBase64);
              const slices = sliceAudioBufferIntoScenes(
                ctx,
                decodedChunk,
                chunkScenes.map((s) => s.narration),
              );

              chunkScenes.forEach((sc, localIdx) => {
                const rawBuf = slices[localIdx];
                if (rawBuf) {
                  const buf = trimAudioBufferSilence(ctx, rawBuf);
                  voiceBuffersRef.current.set(sc.id, buf);
                  const exactDur = Number(Math.max(1.0, buf.duration).toFixed(3));
                  waveDurationMap.set(sc.id, exactDur);
                  updatedDurations.set(sc.id, exactDur);
                  waveTimingMap.set(
                    sc.id,
                    computeWordTimingsFromAudio(buf, sc.subtitleText || sc.narration),
                  );
                }
              });
            }
          }

          if (signal?.aborted) break;

          completedCount += waveDurationMap.size;
          consecutiveFailures = 0;

          setScenes((prev) =>
            prev.map((s) => {
              if (!waveIds.has(s.id)) return s;
              const hasBuf = voiceBuffersRef.current.has(s.id);
              return {
                ...s,
                duration: waveDurationMap.get(s.id) ?? s.duration,
                transcriptChunks: waveTranscriptMap.get(s.id) ?? s.transcriptChunks,
                wordTimings: waveTimingMap.get(s.id) ?? s.wordTimings,
                audioStatus: hasBuf ? 'ready' : 'error',
                audioError: hasBuf
                  ? undefined
                  : 'Voiceover segment missing; click Generate Missing Voices.',
              };
            }),
          );
        } catch (err) {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            setScenes((prev) =>
              prev.map((s) =>
                waveIds.has(s.id) && s.audioStatus === 'generating'
                  ? { ...s, audioStatus: voiceBuffersRef.current.has(s.id) ? 'ready' : 'idle' }
                  : s,
              ),
            );
            break;
          }

          const message = err instanceof Error ? err.message : 'Voiceover generation error.';
          lastError = message;
          consecutiveFailures++;

          setScenes((prev) =>
            prev.map((s) =>
              waveIds.has(s.id) ? { ...s, audioStatus: 'error', audioError: message } : s,
            ),
          );

          const isFatalQuota = /quota|429|api key|403|permission/i.test(message);
          if (isFatalQuota || consecutiveFailures >= 2) {
            break;
          }
        }
      }

      if (lastError && !signal?.aborted) {
        addDebugLog('Voice Synthesis', lastError, 'error');
        const suffix =
          completedCount > 0
            ? ` (${completedCount} of ${validScenes.length} scenes saved — use "Generate Missing Voices" to finish the rest.)`
            : '';
        setGenerationError(`${lastError}${suffix}`);
      } else if (!signal?.aborted) {
        addDebugLog('Voice Synthesis', `Completed ${completedCount} scene voiceovers.`, 'success');
      }

      return targetScenes.reduce(
        (sum, s) => sum + (updatedDurations.get(s.id) ?? s.duration),
        0,
      );
    },
    [addDebugLog],
  );

  // Full end-to-end generation: Screenplay Parse -> Multi-Chapter Storyboard + Visuals -> Wave Voiceovers + Music
  const handleGenerateVideo = async () => {
    const parsed = parseUniversalScript(script);
    if (parsed.spokenScript.trim().length < 8) return;

    stopPlayback();
    stopMusicPreview();
    setYoutubeKit(null);

    const controller = new AbortController();
    generationAbortRef.current = controller;

    if (parsed.strippedCueCount > 0) {
      addDebugLog(
        'Script Parser',
        `Stripped ${parsed.strippedCueCount} screenplay cues from spoken audio and queued them as visual scene directions.`,
      );
    }

    const chapters = splitScriptIntoChapters(parsed.spokenScript, 320);
    const chapterWordCounts = chapters.map((c) => c.split(/\s+/).filter(Boolean).length);
    if (parsed.isQuoteMarkup) {
      addDebugLog(
        'Script Parser',
        `Quote markup: ${parsed.narrationLineCount ?? 0} narration lines, ${parsed.visualCues.length} visual hints, ${parsed.sfxCues?.length ?? 0} sound effects.`,
        'success',
      );
    }
    addDebugLog(
      'Storyboard',
      `Directing ${chapters.length} script chapter(s) · Style: ${visualStylePreset} · Ratio: ${aspectRatio}.`,
    );

    setIsGenerating(true);
    setGenerationError(null);
    setGenerationStep(
      chapters.length > 1
        ? `Directing chapter 1 of ${chapters.length} & fetching visuals...`
        : 'Directing scenes & fetching visuals...',
    );

    try {
      const allNewScenes: SceneItem[] = [];
      const usedPhotoUrls = new Set<string>();
      let resolvedTitle = '';
      let resolvedSuggestedVoiceStyle = '';
      let resolvedSuggestedMusicMood = '';

      voiceBuffersRef.current.clear();

      for (let chIdx = 0; chIdx < chapters.length; chIdx++) {
        if (controller.signal.aborted) break;

        if (chIdx > 0) {
          setGenerationStep(
            `Directing chapter ${chIdx + 1} of ${chapters.length} & fetching visuals...`,
          );
          await new Promise((r) => setTimeout(r, 450));
        }

        // Distribute screenplay stage cues proportionally to each chapter so 30-min scripts stay aligned
        let chapterCues: string[];
        if (parsed.isQuoteMarkup && parsed.visualCueAnchors) {
          // Quote markup knows exactly where each "visual hint" sits in the narration.
          chapterCues = parsed.visualCues.filter(
            (_, i) => chapterForWordIndex(chapterWordCounts, parsed.visualCueAnchors![i]) === chIdx,
          );
        } else {
          const cuesPerChapter = Math.max(12, Math.ceil(parsed.visualCues.length / Math.max(1, chapters.length)));
          const cueStart = chIdx * cuesPerChapter;
          chapterCues = parsed.visualCues.slice(cueStart, cueStart + cuesPerChapter);
        }

        const requestChapter = async (): Promise<StoryboardApiResponse & { error?: string }> => {
          const resp = await fetch('/api/storyboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              script: chapters[chIdx],
              visualMix,
              visualStylePreset,
              tonePreset,
              beatSheet: approvedBeatSheet.length > 0 ? approvedBeatSheet : undefined,
              customStylePrompt,
              parsedCues: chapterCues.length > 0 ? chapterCues : parsed.visualCues.slice(0, 24),
              excludePhotoUrls: Array.from(usedPhotoUrls),
              aspectRatio,
              chapterIndex: chIdx,
              totalChapters: chapters.length,
            }),
          });
          const data = await parseJsonResponse<StoryboardApiResponse & { error?: string }>(resp);
          if (!resp.ok) {
            throw new ApiResponseError(
              data.error || 'Failed to generate storyboard.',
              resp.status,
              resp.status === 502 || resp.status === 503 || resp.status === 504,
            );
          }
          return data;
        };

        let chapterData: (StoryboardApiResponse & { error?: string }) | null = null;
        const transientRetryDelaysMs = [2500, 5000, 8000];
        for (let attemptIdx = 0; attemptIdx <= transientRetryDelaysMs.length; attemptIdx++) {
          try {
            chapterData = await requestChapter();
            break;
          } catch (attemptErr) {
            const canRetry =
              attemptIdx < transientRetryDelaysMs.length &&
              attemptErr instanceof ApiResponseError &&
              attemptErr.isTransientGateway &&
              !controller.signal.aborted;
            if (!canRetry) {
              throw attemptErr;
            }
            const waitMs = Math.max(
              transientRetryDelaysMs[attemptIdx],
              ((attemptErr as ApiResponseError).retryAfterSeconds ?? 0) * 1000,
            );
            setGenerationStep(
              chapters.length > 1
                ? `Busy — retrying chapter ${chIdx + 1} of ${chapters.length} (${attemptIdx + 2}/${transientRetryDelaysMs.length + 1})...`
                : `Busy — retrying automatically (${attemptIdx + 2}/${transientRetryDelaysMs.length + 1})...`,
            );
            await new Promise((r) => setTimeout(r, waitMs));
          }
        }
        if (!chapterData) {
          throw new Error('Failed to generate storyboard chapter.');
        }

        if (chIdx === 0) {
          if (chapterData.title) resolvedTitle = chapterData.title;
          if (chapterData.suggestedVoiceStyle) {
            resolvedSuggestedVoiceStyle = chapterData.suggestedVoiceStyle;
          }
          if (chapterData.suggestedMusicMood) {
            resolvedSuggestedMusicMood = chapterData.suggestedMusicMood;
          }
        }

        const chapterScenes: SceneItem[] = (chapterData.scenes ?? []).map((s) => ({
          id: makeSceneId(),
          narration: s.narration,
          subtitleText: s.subtitleText || s.narration,
          visualType: s.visualType,
          celebrityName: s.celebrityName || '',
          brollQuery: s.brollQuery || '',
          aiPrompt: s.aiPrompt || '',
          imageSource: s.imageSource,
          photoCaption: s.photoCaption || s.celebrityName || '',
          selectedPhotoUrl: s.selectedPhotoUrl || '',
          photoCandidates: s.photoCandidates ?? [],
          stickman: s.stickman,
          cameraMotion: s.cameraMotion || 'ken-burns',
          bgTheme: s.bgTheme || 'cinema-noir',
          cinematicMood: s.cinematicMood || 'teal-amber',
          calloutStat: s.calloutStat || '',
          transition: s.transition || 'crossfade',
          storyMotion: s.storyMotion,
          duration: Math.max(aspectRatio === '9:16' ? 2.1 : 2.5, Number(s.estimatedDuration) || 4.0),
          audioStatus: 'idle',
        }));

        if (chapterScenes.length > 0) {
          chapterScenes.forEach((sc) => {
            if (sc.selectedPhotoUrl) usedPhotoUrls.add(sc.selectedPhotoUrl);
          });
          allNewScenes.push(...chapterScenes);
          setScenes([...allNewScenes]);
          if (allNewScenes.length === chapterScenes.length) {
            setSelectedSceneId(allNewScenes[0].id);
            setCurrentTime(0);
            if (resolvedTitle) setTitle(resolvedTitle);
          }
        }
      }

      if (controller.signal.aborted) {
        return;
      }

      if (allNewScenes.length === 0) {
        throw new Error('No scenes were generated from this script. Try adding more detail.');
      }

      addDebugLog(
        'Storyboard',
        `Built ${allNewScenes.length} scenes across ${chapters.length} chapter(s).`,
        'success',
      );

      if (resolvedTitle) setTitle(resolvedTitle);

      if (parsed.isQuoteMarkup && parsed.visualCues.length > 0) {
        const sourceCues = collectSourceCues(parsed.visualCues, parsed.visualCueAnchors ?? []);
        if (sourceCues.length > 0) {
          const spokenWordCount = parsed.spokenScript.split(/\s+/).filter(Boolean).length;
          const sourceMap = assignSfxToScenes(allNewScenes, sourceCues, spokenWordCount);
          allNewScenes.forEach((sc) => {
            const labels = sourceMap.get(sc.id);
            if (labels && labels.length > 0) sc.source = labels[0];
          });
          setScenes([...allNewScenes]);
          addDebugLog('Sources', `${sourceCues.length} source chip(s) placed on scenes.`, 'info');
        }
      }

      if (parsed.isQuoteMarkup && parsed.sfxCues && parsed.sfxCues.length > 0) {
        const spokenWordCount = parsed.spokenScript.split(/\s+/).filter(Boolean).length;
        const sfxMap = assignSfxToScenes(allNewScenes, parsed.sfxCues, spokenWordCount);
        allNewScenes.forEach((sc) => {
          const cues = sfxMap.get(sc.id);
          if (cues && cues.length > 0) sc.sfxCues = cues;
        });
        setScenes([...allNewScenes]);
      }
      const activeStyle =
        audio.voiceStyle.trim() || resolvedSuggestedVoiceStyle || VOICE_PERSONAS[0].style;
      const activeMood = (audio.musicMood || resolvedSuggestedMusicMood || 'desi-beat') as MusicMood;

      setIsGeneratingVoices(true);
      await generateBatchVoiceovers(allNewScenes, audio.voiceName, activeStyle, {
        trimDeadAir: audio.trimDeadAir !== false,
        signal: controller.signal,
      });

      // Visible checks: long scripts used to finish "successfully" with missing scenes or silent scenes.
      if (!controller.signal.aborted) {
        const coverage = checkStoryboardCoverage(parsed.spokenScript, allNewScenes);
        const silent = scenesMissingVoice(allNewScenes, (id) => voiceBuffersRef.current.has(id));
        const notes: string[] = [];
        if (coverage.warning) notes.push(coverage.warning);
        const pacing = checkPacing(allNewScenes);
        if (pacing.length > 0) {
          notes.push(
            `${pacing.length} scene(s) run too long on one visual. Use "Split long scenes" in the Audio tab.`,
          );
        }
        if (silent.length > 0) {
          notes.push(
            `${silent.length} of ${allNewScenes.length} scenes have no voiceover yet. Use "Generate Missing Voices" before exporting.`,
          );
        }
        if (notes.length > 0) {
          addDebugLog('Storyboard', notes.join(' '), 'warn');
          setGenerationError((prev) => (prev ? `${prev} ${notes.join(' ')}` : notes.join(' ')));
        }
      }

      if (!controller.signal.aborted && !customMusicBufferRef.current && activeMood !== 'none') {
        setGenerationStep('Composing background soundtrack...');
        musicBufferRef.current = await composeBackgroundMusic(activeMood);
      }

      if (!controller.signal.aborted) {
        setActiveTab('scene');
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        addDebugLog('Storyboard', msg, 'error');
        setGenerationError(msg);
      }
    } finally {
      setIsGenerating(false);
      setIsGeneratingVoices(false);
      setGenerationStep('');
      setVoiceProgressLabel('');
      generationAbortRef.current = null;
    }
  };

  const handleRegenerateAllVoices = async () => {
    if (scenes.length === 0) return;
    stopPlayback();
    setGenerationError(null);
    const controller = new AbortController();
    generationAbortRef.current = controller;
    setIsGeneratingVoices(true);
    try {
      setVoiceProgressLabel(`Recording voiceover (${scenes.length} scenes)...`);
      await generateBatchVoiceovers(scenes, audio.voiceName, audio.voiceStyle, {
        onlyMissing: false,
        trimDeadAir: audio.trimDeadAir !== false,
        signal: controller.signal,
      });
    } finally {
      setIsGeneratingVoices(false);
      setVoiceProgressLabel('');
      setGenerationStep('');
      generationAbortRef.current = null;
    }
  };

  const handleGenerateMissingVoices = async () => {
    if (scenes.length === 0) return;
    stopPlayback();
    setGenerationError(null);
    const controller = new AbortController();
    generationAbortRef.current = controller;
    setIsGeneratingVoices(true);
    try {
      await generateBatchVoiceovers(scenes, audio.voiceName, audio.voiceStyle, {
        onlyMissing: true,
        trimDeadAir: audio.trimDeadAir !== false,
        signal: controller.signal,
      });
    } finally {
      setIsGeneratingVoices(false);
      setVoiceProgressLabel('');
      setGenerationStep('');
      generationAbortRef.current = null;
    }
  };

  const pacingIssueCount = useMemo(() => checkPacing(scenes).length, [scenes]);
  const statIssues = useMemo(() => findStatMismatches(scenes), [scenes]);

  const handleFixStatNumbers = () => {
    const res = applyStatFixes(scenes);
    if (res.fixedCount === 0) return;
    setScenes(res.scenes);
    addDebugLog('Numbers', `Corrected ${res.fixedCount} card text(s) to match the spoken numbers.`, 'success');
  };

  const handleSplitLongScenes = async () => {
    if (isGeneratingVoices || scenes.length === 0) return;
    const result = applyPacingSplits(scenes, makeSceneId);
    if (result.splitCount === 0) return;
    stopPlayback();
    setGenerationError(null);
    // Parts replace their parent; the old voice no longer matches the shorter narration.
    const changed = new Set(result.changedIds);
    changed.forEach((id) => voiceBuffersRef.current.delete(id));
    setScenes(result.scenes);
    addDebugLog('Pacing', `Split ${result.splitCount} long scene(s) into ${changed.size} shorter scenes.`, 'success');
    const controller = new AbortController();
    generationAbortRef.current = controller;
    setIsGeneratingVoices(true);
    try {
      await generateBatchVoiceovers(result.scenes, audio.voiceName, audio.voiceStyle, {
        onlyMissing: true,
        trimDeadAir: audio.trimDeadAir !== false,
        signal: controller.signal,
      });
    } finally {
      setIsGeneratingVoices(false);
      setVoiceProgressLabel('');
      setGenerationStep('');
      generationAbortRef.current = null;
    }
  };

  const handleDownloadSrt = useCallback(() => {
    if (scenes.length === 0) return;
    const srtContent = buildSrtSubtitles(scenes, subtitles);
    const blob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (title || 'framescript-video')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'framescript-video'}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [scenes, subtitles, title]);

  const handleUploadCustomVoiceover = async (file: File) => {
    if (scenes.length === 0) return;
    stopPlayback();
    setGenerationError(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const slices = sliceAudioBufferIntoScenes(
        ctx,
        decoded,
        scenes.map((s) => s.narration || 'scene'),
      );
      const durationMap = new Map<string, number>();
      const timingMap = new Map<string, WordTiming[]>();
      scenes.forEach((sc, idx) => {
        const rawBuf = slices[idx];
        if (rawBuf) {
          const buf = trimAudioBufferSilence(ctx, rawBuf);
          voiceBuffersRef.current.set(sc.id, buf);
          durationMap.set(sc.id, Number(Math.max(1.0, buf.duration).toFixed(3)));
          timingMap.set(
            sc.id,
            computeWordTimingsFromAudio(buf, sc.subtitleText || sc.narration),
          );
        }
      });
      setScenes((prev) =>
        prev.map((s) => ({
          ...s,
          duration: durationMap.get(s.id) ?? s.duration,
          wordTimings: timingMap.get(s.id) ?? s.wordTimings,
          audioStatus: voiceBuffersRef.current.has(s.id) ? 'ready' : s.audioStatus,
          audioError: undefined,
        })),
      );
    } catch {
      setGenerationError('Could not decode the uploaded voiceover file. Please try an MP3 or WAV file.');
    }
  };

  const handleToggleMusicPreview = async () => {
    if (isPreviewingMusic) {
      stopMusicPreview();
      return;
    }
    stopPlayback();
    let buf = customMusicBufferRef.current || musicBufferRef.current;
    if (!buf && audio.musicMood !== 'none') {
      buf = await composeBackgroundMusic(audio.musicMood, 20);
      musicBufferRef.current = buf;
    }
    if (!buf) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.25, audio.musicVolume), ctx.currentTime);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    musicPreviewRef.current = { ctx, source: src };
    setIsPreviewingMusic(true);
  };

  const handleUploadCustomMusic = async (file: File) => {
    try {
      const arrayBuf = await file.arrayBuffer();
      const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      customMusicBufferRef.current = decoded;
      musicBufferRef.current = decoded;
      setAudio((prev) => ({ ...prev, customMusicName: file.name }));
    } catch {
      setGenerationError('Could not decode the uploaded audio file. Please try an MP3 or WAV file.');
    }
  };

  const handleClearCustomMusic = () => {
    customMusicBufferRef.current = null;
    musicBufferRef.current = null;
    stopMusicPreview();
    setAudio((prev) => ({ ...prev, customMusicName: null }));
  };

  const handleUploadCustomAvatar = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        // Resize cleanly onto a square 512px max canvas so export & localStorage stay snappy
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(64, Math.round(img.naturalWidth * scale));
        const h = Math.max(64, Math.round(img.naturalHeight * scale));
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tCtx = tmp.getContext('2d');
        let finalUrl = dataUrl;
        if (tCtx) {
          tCtx.drawImage(img, 0, 0, w, h);
          try {
            finalUrl = tmp.toDataURL('image/jpeg', 0.88);
          } catch {
            finalUrl = dataUrl;
          }
        }
        const cached = new Image();
        cached.onload = () => {
          imageCacheRef.current.set(finalUrl, cached);
          setNarrator((prev) => ({
            ...prev,
            enabled: true,
            presetId: 'custom',
            customImageUrl: finalUrl,
          }));
          setRenderTick((n) => n + 1);
        };
        cached.src = finalUrl;
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const [qaReport, setQaReport] = useState<QaReport | null>(null);

  /** Runs the quality gate; exports immediately when it is clean, otherwise asks first. */
  const requestExport = () => {
    if (scenes.length === 0 || isExporting) return;
    const report = runPreExportQa({
      scenes,
      title,
      thumbnailText: youtubeKit?.thumbnailTexts?.[0],
      hasVoice: (id) => scenes.find((s) => s.id === id)?.audioStatus === 'ready',
    });
    const needsReview = report.blockers > 0 || report.warnings > 0;
    if (needsReview) {
      setQaReport(report);
      return;
    }
    void handleExportVideo();
  };

  const handleExportVideo = async () => {
    if (scenes.length === 0 || isExporting) return;
    stopPlayback();
    stopMusicPreview();
    setExportResult(null);
    setIsExporting(true);
    setExportProgress(0);
    setExportLabel(`Preparing ${exportResolution.toUpperCase()} canvas & studio audio...`);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const loadImageWithTimeout = async (
        url: string,
        timeoutMs = 12000,
        maxAttempts = 2,
      ): Promise<boolean> => {
        if (!url) return false;
        const existing = imageCacheRef.current.get(url);
        if (existing && existing.complete && existing.naturalWidth > 0) {
          return true;
        }
        const isLocalOrData = url.startsWith('data:') || url.startsWith('/src/');
        const attempts = isLocalOrData ? 1 : maxAttempts;

        for (let attempt = 0; attempt < attempts; attempt++) {
          if (controller.signal.aborted) return false;
          const ok = await new Promise<boolean>((resolve) => {
            let finished = false;
            const img = new Image();
            img.crossOrigin = 'anonymous';

            const cleanup = () => {
              controller.signal.removeEventListener('abort', onAbort);
              window.clearTimeout(timer);
            };

            const finish = (loaded: boolean) => {
              if (finished) return;
              finished = true;
              cleanup();
              resolve(loaded);
            };

            const onAbort = () => finish(false);
            controller.signal.addEventListener('abort', onAbort, { once: true });

            const timer = window.setTimeout(() => {
              finish(false);
            }, timeoutMs);

            img.onload = () => {
              const valid = img.naturalWidth > 0 && img.naturalHeight > 0;
              if (valid) {
                failedImageUrlsRef.current.delete(url);
                imageCacheRef.current.set(url, img);
              }
              finish(valid);
            };
            img.onerror = () => {
              finish(false);
            };
            img.src = url;
          });
          if (ok) return true;
          if (attempt + 1 < attempts && !controller.signal.aborted) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          }
        }
        return false;
      };

      // Ensure editorial fonts are ready before frame 0 renders
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready.then(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      }

      // Ensure narrator avatar + all scene images & motion-story assets load before frame 0
      const pendingUrls = new Set<string>();
      if (narrator.enabled) {
        const avatarUrl = getNarratorAvatarImageUrl(narrator);
        if (avatarUrl && !imageCacheRef.current.has(avatarUrl)) {
          pendingUrls.add(avatarUrl);
        }
      }
      for (const sc of syncedScenes) {
        if (sc.selectedPhotoUrl && !imageCacheRef.current.has(sc.selectedPhotoUrl)) {
          pendingUrls.add(sc.selectedPhotoUrl);
        }
        if (sc.visualType === 'motion-story') {
          sc.photoCandidates.slice(0, 3).forEach((cand) => {
            if (cand.proxyUrl && !imageCacheRef.current.has(cand.proxyUrl)) {
              pendingUrls.add(cand.proxyUrl);
            }
          });
        }
      }

      const urlList = Array.from(pendingUrls);
      if (urlList.length > 0) {
        const CONCURRENCY = 3;
        let loadedCount = 0;
        setExportLabel(`Preloading ${urlList.length} visual asset(s) before render...`);
        for (let idx = 0; idx < urlList.length; idx += CONCURRENCY) {
          if (controller.signal.aborted) {
            throw new Error('Export cancelled.');
          }
          const batch = urlList.slice(idx, idx + CONCURRENCY);
          await Promise.all(
            batch.map(async (url) => {
              await loadImageWithTimeout(url, 12000, 2);
              loadedCount++;
            }),
          );
          setExportLabel(`Preloading visual assets (${loadedCount}/${urlList.length})...`);
        }
      }

      // Never replace the user's selected photos or mutate editor state during export.
      const exportScenes = syncedScenes;

      if (controller.signal.aborted) {
        throw new Error('Export cancelled.');
      }

      if (!musicBufferRef.current && audio.musicMood !== 'none' && !customMusicBufferRef.current) {
        musicBufferRef.current = await composeBackgroundMusic(
          audio.musicMood,
          Math.max(18, totalDuration + 4),
        );
      }

      let result: ExportResult;
      try {
        result = await exportProjectWithFfmpeg({
          scenes: exportScenes,
          aspectRatio,
          resolution: exportResolution,
          fps: exportFps,
          quality: exportQuality,
          subtitles,
          audioSettings: audio,
          narrator,
          voiceBuffers: voiceBuffersRef.current,
          musicBuffer: customMusicBufferRef.current || musicBufferRef.current,
          imageCache: imageCacheRef.current,
          onProgress: (pct, lbl) => {
            setExportProgress(pct);
            setExportLabel(lbl);
          },
          onLog: addDebugLog,
          signal: controller.signal,
        });
      } catch (ffmpegErr) {
        if (ffmpegErr instanceof Error && ffmpegErr.message === 'Export cancelled.') {
          throw ffmpegErr;
        }
        const msg = ffmpegErr instanceof Error ? ffmpegErr.message : String(ffmpegErr);
        addDebugLog(
          'Export Fallback',
          `FFmpeg render unavailable (${msg}); switching to real-time browser encoder.`,
          'warn',
        );
        result = await exportProjectToVideo({
          scenes: exportScenes,
          aspectRatio,
          resolution: exportResolution,
          quality: exportQuality,
          subtitles,
          audioSettings: audio,
          narrator,
          voiceBuffers: voiceBuffersRef.current,
          musicBuffer: customMusicBufferRef.current || musicBufferRef.current,
          imageCache: imageCacheRef.current,
          onProgress: (pct, lbl) => {
            setExportProgress(pct);
            setExportLabel(lbl);
          },
          signal: controller.signal,
        });
      }

      setExportResult(result);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'Export cancelled.')) {
        const msg = err instanceof Error ? err.message : 'Video export failed.';
        addDebugLog('Export', msg, 'error');
        setGenerationError(msg);
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  // Scene CRUD helpers (automatically keep audio-locked wordTimings in sync on text edits)
  const updateScene = useCallback(
    (sceneId: string, updater: (prev: SceneItem) => SceneItem) => {
      setScenes((prev) =>
        prev.map((s) => {
          if (s.id !== sceneId) return s;
          const next = updater(s);
          const textChanged =
            next.subtitleText !== s.subtitleText || next.narration !== s.narration;
          if (textChanged) {
            const buf = voiceBuffersRef.current.get(sceneId);
            if (buf) {
              return {
                ...next,
                wordTimings: computeWordTimingsFromAudio(
                  buf,
                  next.subtitleText || next.narration,
                  next.transcriptChunks,
                ),
              };
            }
          }
          return next;
        }),
      );
    },
    [],
  );

  const handleSelectScene = (sceneId: string) => {
    setSelectedSceneId(sceneId);
    const startT = getSceneStartTime(sceneId);
    const targetScene = scenes.find((s) => s.id === sceneId);
    const dur = Math.max(0.5, targetScene?.duration ?? 4);
    if (isPlaying) {
      void startPlaybackFrom(startT);
    } else {
      // Land cleanly past the 0.36s cut transition so the chosen scene & motion graphics preview clearly
      const previewOffset = targetScene?.visualType === 'motion-story'
        ? Math.min(dur * 0.48, 1.8)
        : Math.min(dur * 0.25, 0.42);
      setCurrentTime(startT + previewOffset);
    }
    if (activeTab === 'script') {
      setActiveTab('scene');
    }
  };

  const handleAddScene = () => {
    const newScene: SceneItem = {
      id: makeSceneId(),
      narration: 'Here is the key moment that changed everything.',
      subtitleText: 'Here is the key moment that changed everything.',
      visualType: 'motion-story',
      celebrityName: '',
      brollQuery: 'Mumbai skyline night',
      photoCaption: 'Turning Point',
      selectedPhotoUrl: '',
      photoCandidates: [],
      storyMotion: {
        template: 'parallax-diorama',
        setting: 'cityscape',
        headline: 'The Turning Point',
        beats: ['A bold vision begins', 'Against every doubt', 'Everything changes'],
        metricStart: 'BEFORE',
        metricEnd: 'BREAKTHROUGH',
        routeFrom: 'Origin',
        routeTo: 'Global Impact',
        intensity: 'dynamic',
      },
      stickman: {
        action: 'explaining',
        prop: 'lightbulb',
        speechBubble: 'Key insight!',
        secondCharacter: false,
        mood: 'excited',
        label: '',
      },
      cameraMotion: 'ken-burns',
      bgTheme: 'cinema-noir',
      cinematicMood: 'golden-epic',
      calloutStat: '',
      transition: 'film-dissolve',
      duration: 4.5,
      audioStatus: 'idle',
    };
    setScenes((prev) => [...prev, newScene]);
    setSelectedSceneId(newScene.id);
    setActiveTab('scene');
  };

  const handleDuplicateScene = (sceneId: string) => {
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const orig = scenes[idx];
    const copyId = makeSceneId();
    const copy: SceneItem = {
      ...orig,
      id: copyId,
      stickman: { ...orig.stickman },
    };
    const origBuf = voiceBuffersRef.current.get(orig.id);
    if (origBuf) {
      voiceBuffersRef.current.set(copyId, origBuf);
    }
    setScenes((prev) => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]);
    setSelectedSceneId(copyId);
  };

  const handleDeleteScene = (sceneId: string) => {
    stopPlayback();
    voiceBuffersRef.current.delete(sceneId);
    setScenes((prev) => {
      const next = prev.filter((s) => s.id !== sceneId);
      if (selectedSceneId === sceneId) {
        setSelectedSceneId(next[0]?.id ?? null);
      }
      return next;
    });
    setCurrentTime(0);
  };

  const handleMoveScene = (sceneId: string, dir: -1 | 1) => {
    setScenes((prev) => {
      const idx = prev.findIndex((s) => s.id === sceneId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handlePrevScene = () => {
    if (scenes.length === 0) return;
    const idx = scenes.findIndex((s) => s.id === activePlayheadSceneId);
    const prevIdx = Math.max(0, (idx <= 0 ? 0 : idx - 1));
    const startT = getSceneStartTime(scenes[prevIdx].id);
    setSelectedSceneId(scenes[prevIdx].id);
    if (isPlaying) {
      void startPlaybackFrom(startT);
    } else {
      setCurrentTime(startT);
    }
  };

  const handleNextScene = () => {
    if (scenes.length === 0) return;
    const idx = scenes.findIndex((s) => s.id === activePlayheadSceneId);
    const nextIdx = Math.min(scenes.length - 1, idx + 1);
    const startT = getSceneStartTime(scenes[nextIdx].id);
    setSelectedSceneId(scenes[nextIdx].id);
    if (isPlaying) {
      void startPlaybackFrom(startT);
    } else {
      setCurrentTime(startT);
    }
  };

  const selectedSceneIndex = scenes.findIndex((s) => s.id === selectedSceneId);
  const selectedScene = selectedSceneIndex >= 0 ? scenes[selectedSceneIndex] : scenes[0] ?? null;
  const missingVoiceCount = useMemo(
    () =>
      scenes.filter(
        (s) => s.narration.trim().length > 0 && s.audioStatus !== 'ready',
      ).length,
    [scenes],
  );

  return (
    <div className="min-h-screen md:h-screen w-screen md:overflow-hidden flex flex-col bg-[#0E1013] text-[#F1F3F5]">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="shrink-0 h-14 px-4 md:px-6 border-b border-white/[0.08] bg-[#12151A] flex items-center justify-between gap-4 md:gap-6">
        {/* Zone 1: Brand wordmark + Live Log toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            FrameScript
          </span>
          {isOffline && (
            <span
              className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-mono text-amber-200 whitespace-nowrap"
              title="Offline Mode: timeline editing, local asset swapping, and local FFmpeg export remain available"
            >
              Offline Mode
            </span>
          )}
          <button
            type="button"
            onClick={() => setDebugDrawerOpen(true)}
            aria-label="Open diagnostics and live debug log"
            title="Diagnostics & Live Log"
            className="p-1.5 rounded-md text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <Terminal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSaveProject}
            aria-label="Save project to a file"
            title="Save project file"
            className="p-1.5 rounded-md text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = uiMode === 'pro' ? 'simple' : 'pro';
              setUiMode(next);
              try { localStorage.setItem('framescript_ui_mode', next); } catch {}
            }}
            className={`px-2 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
              uiMode === 'pro'
                ? 'text-amber-200 bg-amber-500/15 border-amber-500/35'
                : 'text-[#D1D5DB] bg-white/[0.05] border-white/[0.08]'
            }`}
            title="Switch between Simple Mode (clean daily workspace) and Pro Mode (all 100 tools)"
          >
            {uiMode === 'pro' ? 'Pro Mode' : 'Simple Mode'}
          </button>
          <select
            value={accentTheme}
            onChange={(e) => {
              const next = e.target.value as WorkspaceAccentId;
              setAccentTheme(next);
              try { localStorage.setItem(WORKSPACE_ACCENT_STORAGE_KEY, next); } catch {}
            }}
            className="hidden md:block px-1.5 py-1 rounded-md text-[11px] bg-[#151920] border border-white/[0.08] text-[#D1D5DB]"
            title="Workspace Theme Accent"
          >
            <option value="orange">Accent: Orange</option>
            <option value="blue">Accent: Blue</option>
            <option value="emerald">Accent: Emerald</option>
            <option value="violet">Accent: Violet</option>
          </select>
          <button
            type="button"
            onClick={() => setMiniPipOpen((v) => !v)}
            className={`px-2 py-1 rounded-md text-xs border transition-colors whitespace-nowrap ${
              miniPipOpen ? 'bg-sky-500/20 border-sky-500/40 text-sky-200' : 'bg-white/[0.05] border-white/[0.08] text-[#D1D5DB]'
            }`}
            title="Toggle Floating Mini-Preview Picture-in-Picture"
          >
            PiP
          </button>
          <button
            type="button"
            onClick={() => {
              const snaps = pushAutosaveSnapshot({ title: title || 'Untitled', sceneCount: scenes.length, script, scenes });
              addDebugLog('Autosave', `Saved checkpoint #${snaps.length} (${scenes.length} scenes).`, 'success');
            }}
            className="px-2 py-1 rounded-md text-xs bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#D1D5DB] whitespace-nowrap"
            title={`Save autosave checkpoint (${loadAutosaveSnapshots().length}/10 stored)`}
          >
            Snapshot
          </button>
          <button
            type="button"
            onClick={() => setShortcutsModalOpen(true)}
            className="px-2 py-1 rounded-md text-xs font-mono bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#D1D5DB]"
            title="Keyboard Shortcuts (?)"
          >
            ?
          </button>
          <span
            className="hidden lg:inline-block px-2 py-1 rounded-md text-[10px] font-mono bg-white/[0.04] border border-white/[0.08] text-sky-300"
            title="Live Canvas Output Resolution"
          >
            {formatCanvasResolutionBadge(aspectRatio, exportResolution)}
          </span>
          <button
            type="button"
            onClick={() => setHighContrast((v) => !v)}
            className={`px-2 py-1 rounded-md text-[11px] border transition-colors whitespace-nowrap ${
              highContrast
                ? 'bg-white text-black border-white font-semibold'
                : 'bg-white/[0.05] border-white/[0.08] text-[#D1D5DB]'
            }`}
            title="Toggle High-Contrast Accessibility Theme"
          >
            HC
          </button>
          <button
            type="button"
            onClick={() => setChangelogOpen(true)}
            className="px-2 py-1 rounded-md text-[11px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 whitespace-nowrap"
            title="View Release Notes & Changelog (v1 → v31)"
          >
            v31
          </button>
          <button
            type="button"
            onClick={() => {
              setRecentProjects(loadRecentProjects());
              setDashboardOpen(true);
            }}
            className="px-2 py-1 rounded-md text-xs font-medium text-[#D1D5DB] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors whitespace-nowrap"
            title="Open Project Dashboard / Recent Projects"
          >
            Projects ({recentProjects.length})
          </button>
          <button
            type="button"
            onClick={() => projectFileInputRef.current?.click()}
            aria-label="Open a saved project file"
            title="Open project file"
            className="p-1.5 rounded-md text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <FolderOpen className="w-4 h-4" />
          </button>
          <input
            ref={projectFileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleOpenProject}
          />
        </div>

        {/* Zone 2: Clean single-line navigation tabs */}
        <nav
          aria-label="Studio sections"
          className="flex items-center gap-4 md:gap-6 text-sm font-medium overflow-x-auto"
        >
          {(
            [
              { id: 'script', label: 'Script' },
              { id: 'scene', label: 'Scene Editor' },
              { id: 'subtitles', label: 'Subtitles' },
              { id: 'audio', label: 'Voice & Music' },
              { id: 'publish', label: 'Publish Kit' },
            ] as Array<{ id: InspectorTab; label: string }>
          ).map((navItem) => {
            const active = activeTab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setActiveTab(navItem.id)}
                className={`relative py-4 text-sm transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                }`}
              >
                {navItem.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#E85D2A]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Export quality settings + primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          {scenes.length > 0 && (
            <ExportSettingsMenu
              aspectRatio={aspectRatio}
              resolution={exportResolution}
              fps={exportFps}
              quality={exportQuality}
              disabled={isExporting}
              onResolutionChange={setExportResolution}
              onFpsChange={setExportFps}
              onQualityChange={setExportQuality}
              preflight={{
                sceneCount: syncedScenes.length,
                warningCount: syncedScenes.filter((s) => s.warnings && s.warnings.length > 0).length,
                missingAudioCount: syncedScenes.filter((s) => s.narration.trim().length > 0 && s.audioStatus !== 'ready').length,
                totalDurationSec: totalDuration,
              }}
            />
          )}
          {scenes.length > 0 ? (
            <button
              type="button"
              onClick={requestExport}
              disabled={isExporting || isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold text-white bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Exporting {exportProgress}%</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Export MP4</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerateVideo()}
              disabled={isGenerating || script.trim().length < 10}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold text-white bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Film className="w-3.5 h-3.5" />
                  <span>Generate Video</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 md:min-h-0 flex flex-col md:flex-row md:overflow-hidden">
        {/* Left Inspector Sidebar */}
        <aside className="w-full md:w-[316px] lg:w-[368px] xl:w-[396px] shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#14171C] md:overflow-y-auto">
          {activeTab === 'script' && (
            <ScriptPanel
              title={title}
              script={script}
              aspectRatio={aspectRatio}
              visualMix={visualMix}
              visualStylePreset={visualStylePreset}
              tonePreset={tonePreset}
              scenes={scenes}
              approvedBeatSheet={approvedBeatSheet}
              onChangeTonePreset={setTonePreset}
              onApproveBeatSheet={setApprovedBeatSheet}
              onSyncChangedScenes={(diffs) => {
                if (diffs.length === 0) return;
                const diffMap = new Map(diffs.map((d) => [d.sceneId, d.newText]));
                setScenes((prev) =>
                  prev.map((sc) => {
                    const updated = diffMap.get(sc.id);
                    if (!updated) return sc;
                    return {
                      ...sc,
                      narration: updated,
                      subtitleText: updated,
                      audioBase64: undefined,
                      audioStatus: 'idle',
                    };
                  }),
                );
                addDebugLog('Script Sync', `Updated ${diffs.length} changed scene(s) without regenerating the storyboard.`);
              }}
              customStylePrompt={customStylePrompt}
              audio={audio}
              narrator={narrator}
              isGenerating={isGenerating}
              generationStep={generationStep}
              error={generationError}
              onChangeTitle={setTitle}
              onChangeScript={setScript}
              onChangeAspectRatio={setAspectRatio}
              onChangeVisualMix={setVisualMix}
              onChangeVisualStylePreset={setVisualStylePreset}
              onChangeCustomStylePrompt={setCustomStylePrompt}
              onSelectVoicePersona={(personaId) => {
                const match = VOICE_PERSONAS.find((p) => p.id === personaId);
                if (match) {
                  setAudio((prev) => ({
                    ...prev,
                    voicePersonaId: match.id,
                    voiceName: match.voiceName,
                    voiceStyle: match.style,
                  }));
                  // Auto-pair studio host portrait with chosen voice persona (unless user chose custom/animated)
                  setNarrator((prev) => {
                    if (prev.presetId === 'custom' || prev.presetId === 'illustrated') {
                      return prev;
                    }
                    const recId = getRecommendedAvatarForPersona(match.id);
                    const recPreset = getNarratorPresetById(recId);
                    return {
                      ...prev,
                      presetId: recId,
                      displayName: recPreset?.name || prev.displayName,
                      roleLabel: recPreset?.roleLabel || prev.roleLabel,
                    };
                  });
                }
              }}
              onChangeMusicMood={(musicMood) => setAudio((prev) => ({ ...prev, musicMood }))}
              onChangeNarrator={setNarrator}
              uiMode={uiMode}
              onInsertSponsorSlot={(brand, dur) => {
                const slot = createSponsorSlotScene(brand, dur, makeSceneId);
                setScenes((prev) => {
                  const mid = Math.max(1, Math.floor(prev.length / 2));
                  return [...prev.slice(0, mid), slot, ...prev.slice(mid)];
                });
                setSelectedSceneId(slot.id);
                addDebugLog('Sponsor', `Inserted ${dur}s mid-roll sponsor slot for "${brand}".`, 'success');
              }}
              isRunningFullProduction={isRunningFullProduction}
              onRunFullProduction={async () => {
                if (isRunningFullProduction || !script.trim()) return;
                setIsRunningFullProduction(true);
                try {
                  addDebugLog('Pipeline', '1-Click Full Production started: generating storyboard...', 'info');
                  await handleGenerateVideo();
                  addDebugLog('Pipeline', 'Storyboard ready — generating missing voiceovers...', 'info');
                  await handleGenerateMissingVoices();
                  addDebugLog('Pipeline', '1-Click Full Production complete!', 'success');
                } finally {
                  setIsRunningFullProduction(false);
                }
              }}
              onGenerate={() => void handleGenerateVideo()}
              onCancelGeneration={handleCancelGeneration}
              onLog={addDebugLog}
            />
          )}

          {activeTab === 'scene' && (
            <SceneInspector
              scene={selectedScene}
              sceneIndex={selectedSceneIndex >= 0 ? selectedSceneIndex : 0}
              totalScenes={scenes.length}
              aspectRatio={aspectRatio}
              visualStylePreset={visualStylePreset}
              customStylePrompt={customStylePrompt}
              onUpdateScene={updateScene}
              onSelectVoiceTake={async (sceneId, takeId) => {
                const sc = scenes.find((s) => s.id === sceneId);
                const take = sc?.voiceTakes?.find((t) => t.id === takeId);
                if (!sc || !take) return;
                try {
                  const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
                  const decoded = await decodeBase64Audio(ctx, take.audioBase64);
                  voiceBuffersRef.current.set(sceneId, decoded);
                  const peaks = computeWaveformPeaks(decoded, 24);
                  setScenes((prev) =>
                    prev.map((item) =>
                      item.id === sceneId
                        ? {
                            ...item,
                            audioBase64: take.audioBase64,
                            duration: take.duration,
                            waveformPeaks: peaks,
                            audioStatus: 'ready',
                            wordTimings: computeWordTimingsFromAudio(decoded, item.subtitleText || item.narration),
                          }
                        : item,
                    ),
                  );
                } catch {
                  addDebugLog('Voice Takes', 'Could not decode selected take.', 'error');
                }
              }}
              onRecordOwnVoice={async (sceneId, blob) => {
                try {
                  const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
                  const arr = await blob.arrayBuffer();
                  const decoded = await ctx.decodeAudioData(arr.slice(0));
                  voiceBuffersRef.current.set(sceneId, decoded);
                  const exactDuration = Number(Math.max(1.0, decoded.duration).toFixed(3));
                  const peaks = computeWaveformPeaks(decoded, 24);
                  setScenes((prev) =>
                    prev.map((item) =>
                      item.id === sceneId
                        ? {
                            ...item,
                            duration: exactDuration,
                            waveformPeaks: peaks,
                            audioStatus: 'ready',
                            audioError: undefined,
                            wordTimings: computeWordTimingsFromAudio(decoded, item.subtitleText || item.narration),
                          }
                        : item,
                    ),
                  );
                  addDebugLog('Mic Override', `Recorded custom mic voiceover (${exactDuration.toFixed(1)}s).`, 'success');
                } catch {
                  addDebugLog('Mic Override', 'Could not decode recorded audio.', 'error');
                }
              }}
              onSplitScene={(sceneId, cursorPos) => {
                const res = splitSceneManually(scenes, sceneId, makeSceneId, cursorPos);
                if (res.newSceneId) {
                  setScenes(res.scenes);
                  setSelectedSceneId(res.newSceneId);
                  addDebugLog('Timeline', 'Split scene into two cards.', 'success');
                }
              }}
              onMergeWithNext={(sceneId) => {
                const merged = mergeSceneWithNext(scenes, sceneId);
                if (merged !== scenes) {
                  setScenes(merged);
                  addDebugLog('Timeline', 'Merged scene with next card.', 'success');
                }
              }}
              onRegenerateVoice={(sceneId) => {
                const target = scenes.find((s) => s.id === sceneId);
                if (target) {
                  void generateSceneVoiceover(
                    sceneId,
                    target.narration,
                    target.voiceNameOverride || audio.voiceName,
                    audio.voiceStyle,
                    audio.trimDeadAir !== false,
                  );
                }
              }}
              onLog={addDebugLog}
            />
          )}

          {activeTab === 'subtitles' && (
            <SubtitlePanel subtitles={subtitles} scenes={syncedScenes} onChange={setSubtitles} />
          )}

          {activeTab === 'audio' && (
            <AudioPanel
              script={script}
              audio={audio}
              narrator={narrator}
              isGeneratingVoices={isGeneratingVoices}
              voiceProgressLabel={voiceProgressLabel}
              voiceError={generationError}
              isPreviewingMusic={isPreviewingMusic}
              hasScenes={scenes.length > 0}
              totalScenes={scenes.length}
              missingVoiceCount={missingVoiceCount}
              onChangeAudio={(next) => {
                setAudio(next);
                if (next.voicePersonaId !== audio.voicePersonaId && next.voicePersonaId !== 'custom') {
                  setNarrator((prev) => {
                    if (prev.presetId === 'custom' || prev.presetId === 'illustrated') {
                      return prev;
                    }
                    const recId = getRecommendedAvatarForPersona(next.voicePersonaId);
                    const recPreset = getNarratorPresetById(recId);
                    return {
                      ...prev,
                      presetId: recId,
                      displayName: recPreset?.name || prev.displayName,
                      roleLabel: recPreset?.roleLabel || prev.roleLabel,
                    };
                  });
                }
                if (isPreviewingMusic) stopMusicPreview();
              }}
              onChangeNarrator={setNarrator}
              onUploadCustomAvatar={handleUploadCustomAvatar}
              onRegenerateAllVoices={() => void handleRegenerateAllVoices()}
              onGenerateMissingVoices={() => void handleGenerateMissingVoices()}
              onSpeedMatchAll={() => {
                const matched = computeVoiceSpeedMatch(scenes, 148);
                const rateMap = new Map(matched.map((m) => [m.id, m.recommendedRate]));
                setScenes((prev) =>
                  prev.map((sc) => ({ ...sc, speechRate: rateMap.get(sc.id) ?? sc.speechRate })),
                );
                addDebugLog('Audio', `Normalized speaking rate across ${matched.length} scene(s) to ~148 WPM.`, 'success');
              }}
              onExportStemsManifest={() => {
                const manifest = buildAudioStemsManifest(title || 'FrameScript', scenes);
                const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(title || 'framescript').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-stems.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              pacingIssueCount={pacingIssueCount}
              onSplitLongScenes={() => void handleSplitLongScenes()}
              statIssues={statIssues}
              onFixStatNumbers={handleFixStatNumbers}
              onCancelGeneration={handleCancelGeneration}
              onUploadCustomVoiceover={(file) => void handleUploadCustomVoiceover(file)}
              onToggleMusicPreview={() => void handleToggleMusicPreview()}
              onUploadCustomMusic={(file) => void handleUploadCustomMusic(file)}
              onClearCustomMusic={handleClearCustomMusic}
              onSelectLocalMusicUrl={async (name, url) => {
                try {
                  const resp = await fetch(url);
                  if (!resp.ok) return;
                  const arr = await resp.arrayBuffer();
                  const ctx = audioControllerRef.current?.ensureContext() ?? new AudioContext();
                  const decoded = await ctx.decodeAudioData(arr.slice(0));
                  customMusicBufferRef.current = decoded;
                  musicBufferRef.current = decoded;
                  setAudio((prev) => ({ ...prev, customMusicName: name }));
                  addDebugLog('Music', `Loaded local track: ${name}`, 'success');
                } catch {
                  addDebugLog('Music', `Could not decode local track: ${name}`, 'error');
                }
              }}
              onExportAudioOnly={async () => {
                if (syncedScenes.length === 0) return null;
                const { wavBytes, loudness } = await renderMasterMixWithMetrics({
                  scenes: syncedScenes,
                  audioSettings: audio,
                  voiceBuffers: voiceBuffersRef.current,
                  musicBuffer: customMusicBufferRef.current || musicBufferRef.current,
                });
                const blob = new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(title || 'framescript-audio').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wav`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                addDebugLog(
                  'Audio Master',
                  `Exported master WAV (${loudness.peakDbfs} dBFS peak, ~${loudness.estimatedLufs} LUFS — ${loudness.status}).`,
                  'success',
                );
                return loudness;
              }}
            />
          )}

          {activeTab === 'publish' && (
            <YouTubeKitPanel
              title={title}
              script={script}
              visualStylePreset={visualStylePreset}
              customStylePrompt={customStylePrompt}
              scenes={scenes}
              imageCache={imageCacheRef.current}
              youtubeKit={youtubeKit}
              onChangeYoutubeKit={setYoutubeKit}
              onApplyTitle={setTitle}
              onSpinOffClip={(clipIds, label) => {
                const idSet = new Set(clipIds);
                const picked = scenes.filter((s) => idSet.has(s.id));
                if (picked.length > 0) {
                  setFullTimelineSnapshot({ scenes, aspectRatio });
                  setAspectRatio('9:16');
                  setScenes(picked);
                  setSelectedSceneId(picked[0].id);
                  addDebugLog('Shorts', `Spun off ${label} into 9:16 vertical format.`, 'success');
                }
              }}
              onAppendOutroScene={() => {
                const outro = loadSavedOutroTemplate(makeSceneId);
                setScenes((prev) => [...prev, outro]);
                setSelectedSceneId(outro.id);
                addDebugLog('Outro', 'Appended reusable 8s Outro / CTA scene to timeline.', 'success');
              }}
              onSaveSelectedAsOutro={() => {
                if (!selectedScene) return;
                saveOutroTemplate(selectedScene);
                addDebugLog('Outro', 'Saved current scene as reusable Outro / CTA template.', 'success');
              }}
              onLog={addDebugLog}
            />
          )}
        </aside>

        {/* Right Stage: Live Video Monitor + Horizontal Storyboard Timeline */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <VideoMonitor
            scenes={syncedScenes}
            aspectRatio={aspectRatio}
            exportResolution={exportResolution}
            subtitles={subtitles}
            narrator={narrator}
            currentTime={currentTime}
            getPlaybackTime={getLivePlaybackTime}
            totalDuration={totalDuration}
            isPlaying={isPlaying}
            muted={muted}
            imageCache={imageCacheRef.current}
            voiceBuffers={voiceBuffersRef.current}
            renderTick={renderTick}
            isGenerating={isGenerating}
            generationStep={generationStep}
            isExporting={isExporting}
            exportProgress={exportProgress}
            exportLabel={exportLabel}
            exportResult={exportResult}
            projectTitle={title}
            youtubeKit={youtubeKit}
            onTogglePlay={() => {
              if (isPlaying) {
                stopPlayback();
              } else {
                void startPlaybackFrom(currentTime);
              }
            }}
            onSeek={(t) => {
              setCurrentTime(t);
              if (isPlaying) {
                void startPlaybackFrom(t);
              }
            }}
            onPrevScene={handlePrevScene}
            onNextScene={handleNextScene}
            onToggleMute={() => {
              const nextMuted = !muted;
              setMuted(nextMuted);
              audioControllerRef.current?.setMuted(nextMuted);
            }}
            onCancelExport={() => exportAbortRef.current?.abort()}
            onDismissExportResult={() => {
              if (exportResult?.url) {
                URL.revokeObjectURL(exportResult.url);
              }
              setExportResult(null);
            }}
            onDownloadSrt={handleDownloadSrt}
            onQuickGenerate={() => void handleGenerateVideo()}
            onLog={addDebugLog}
          />

          <TrackOverview scenes={syncedScenes} onSelectScene={handleSelectScene} />

          <TimelineStrip
            scenes={syncedScenes}
            selectedSceneId={selectedScene?.id ?? null}
            activePlayheadSceneId={activePlayheadSceneId}
            isPlaying={isPlaying}
            totalDuration={totalDuration}
            onSelectScene={handleSelectScene}
            onAddScene={handleAddScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onMoveScene={handleMoveScene}
            isRetryingPhotos={isRetryingPhotos}
            onRetryFlaggedPhotos={async () => {
              if (isRetryingPhotos) return;
              const flagged = scenes.filter((s) => s.warnings && s.warnings.length > 0);
              if (flagged.length === 0) return;
              setIsRetryingPhotos(true);
              let fixed = 0;
              try {
                for (const sc of flagged) {
                  const q = (sc.brollQuery || sc.celebrityName || sc.photoCaption || '').trim();
                  if (!q) continue;
                  const mode = sc.visualType === 'celebrity' ? 'portrait' : 'broll';
                  const resp = await fetch(`/api/celebrity-photos?q=${encodeURIComponent(q)}&mode=${mode}`);
                  if (!resp.ok) continue;
                  const data = (await resp.json()) as { photos?: SceneItem['photoCandidates'] };
                  const photos = data.photos ?? [];
                  if (photos.length > 0) {
                    fixed++;
                    setScenes((prev) =>
                      prev.map((item) =>
                        item.id === sc.id
                          ? {
                              ...item,
                              selectedPhotoUrl: photos[0].proxyUrl,
                              photoCandidates: photos,
                              imageSource: 'wikimedia',
                              warnings: (item.warnings || []).filter((w) => !w.toLowerCase().includes('photo')),
                            }
                          : item,
                      ),
                    );
                  }
                }
                addDebugLog('Photos', `Retried ${flagged.length} flagged scene(s); updated ${fixed} photo(s).`, fixed > 0 ? 'success' : 'info');
              } finally {
                setIsRetryingPhotos(false);
              }
            }}
            onDropSceneImage={(sceneId, file) => {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                if (!dataUrl) return;
                setScenes((prev) =>
                  prev.map((sc) =>
                    sc.id === sceneId
                      ? {
                          ...sc,
                          selectedPhotoUrl: dataUrl,
                          imageSource: 'upload',
                          warnings: (sc.warnings || []).filter((w) => !w.toLowerCase().includes('photo')),
                        }
                      : sc,
                  ),
                );
                addDebugLog('Timeline', `Replaced scene photo via drag-and-drop (${file.name}).`, 'success');
              };
              reader.readAsDataURL(file);
            }}
            onReorderScene={(fromId, toId) => {
              setScenes((prev) => reorderScenesById(prev, fromId, toId));
              addDebugLog('Timeline', 'Reordered scene via drag-and-drop.', 'info');
            }}
            onBulkUpdateScenes={(ids, patch) => {
              setScenes((prev) => applyBulkSceneUpdate(prev, ids, patch));
              addDebugLog('Timeline', `Applied bulk update to ${ids.size} scene(s).`, 'success');
            }}
            onSearchReplace={(find, rep) => {
              const res = searchAndReplaceScenes(scenes, find, rep);
              if (res.matchCount > 0) {
                setScenes(res.scenes);
                addDebugLog('Timeline', `Replaced ${res.matchCount} match(es) across ${res.updatedSceneCount} scene(s).`, 'success');
              }
              return res.matchCount;
            }}
            onHoverScrubScene={(sceneId, pct) => {
              const startT = getSceneStartTime(sceneId);
              const sc = syncedScenes.find((s) => s.id === sceneId);
              if (sc) {
                setCurrentTime(startT + Math.max(0.1, sc.duration * pct));
              }
            }}
            onSpinOffShort={() => {
              let acc = 0;
              const hookScenes = syncedScenes.filter((s, idx) => {
                if (idx < 3) {
                  acc += s.duration || 4;
                  return true;
                }
                if (acc < 45) {
                  acc += s.duration || 4;
                  return true;
                }
                return false;
              });
              if (hookScenes.length > 0) {
                setFullTimelineSnapshot({ scenes, aspectRatio });
                setAspectRatio('9:16');
                setScenes(hookScenes);
                setSelectedSceneId(hookScenes[0].id);
                addDebugLog('Shorts', `Spun off ${hookScenes.length} hook scenes (~${acc.toFixed(0)}s) into 9:16 vertical format.`);
              }
            }}
            onRestoreFullVideo={
              fullTimelineSnapshot
                ? () => {
                    setScenes(fullTimelineSnapshot.scenes);
                    setAspectRatio(fullTimelineSnapshot.aspectRatio);
                    setSelectedSceneId(fullTimelineSnapshot.scenes[0]?.id ?? null);
                    setFullTimelineSnapshot(null);
                    addDebugLog('Shorts', 'Restored full timeline snapshot.');
                  }
                : undefined
            }
          />
        </main>
      </div>

      <DebugLogDrawer
        open={debugDrawerOpen}
        logs={debugLogs}
        onClose={() => setDebugDrawerOpen(false)}
        onClearLogs={() => setDebugLogs([])}
        onLog={addDebugLog}
      />

      {dashboardOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-5">
          <div className="w-full max-w-2xl bg-[#14171D] border border-white/[0.12] rounded-lg p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Project Dashboard</h2>
                <p className="text-xs text-[#8B93A1]">Save and switch between multiple video projects locally.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = saveProjectToDashboard({ title, script, scenes });
                    setRecentProjects(next);
                    addDebugLog('Dashboard', `Saved "${title}" to Project Dashboard.`, 'success');
                  }}
                  className="px-3 py-1.5 rounded-md bg-[#E85D2A] hover:bg-[#D45020] text-xs font-semibold text-white"
                >
                  Save Current Project
                </button>
                <button
                  type="button"
                  onClick={() => setDashboardOpen(false)}
                  className="px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white"
                >
                  Close
                </button>
              </div>
            </div>

            {recentProjects.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-white/[0.1] rounded-md">
                No saved projects yet. Click <strong>Save Current Project</strong> to archive this video.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                {recentProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-3 rounded-md border border-white/[0.08] bg-[#0E1013] flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white truncate">{proj.title}</div>
                      <div className="text-[11px] text-[#8B93A1] font-mono mt-0.5">
                        {proj.sceneCount} scenes · {new Date(proj.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(proj.title);
                          setScript(proj.script);
                          setScenes(proj.scenes);
                          setSelectedSceneId(proj.scenes[0]?.id ?? null);
                          setDashboardOpen(false);
                          addDebugLog('Dashboard', `Loaded "${proj.title}".`, 'success');
                        }}
                        className="px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-white"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecentProjects(deleteProjectFromDashboard(proj.id))}
                        className="text-[11px] text-[#9CA3AF] hover:text-red-400"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 44. Keyboard Shortcut Cheat-Sheet Modal (?) */}
      {shortcutsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShortcutsModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#151920] border border-white/[0.12] p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className="text-xs text-[#9CA3AF] hover:text-white"
              >
                Close (Esc)
              </button>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {KEYBOARD_SHORTCUTS.map((sc) => (
                <div key={sc.keys} className="py-2 flex items-center justify-between text-xs">
                  <span className="text-[#D1D5DB]">{sc.action}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[#0E1013] border border-white/[0.12] font-mono text-[11px] text-amber-300">
                    {sc.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 47. Floating Mini-Preview Picture-in-Picture */}
      {miniPipOpen && selectedScene && (
        <div className="fixed bottom-5 right-5 z-40 w-64 rounded-lg bg-[#11141B]/95 border border-white/[0.14] shadow-2xl p-2.5 space-y-1.5 backdrop-blur">
          <div className="flex items-center justify-between text-[10px] text-[#9CA3AF]">
            <span className="font-semibold text-white truncate">Mini Preview · {selectedScene.photoCaption || 'Scene'}</span>
            <button type="button" onClick={() => setMiniPipOpen(false)} className="hover:text-white">
              ✕
            </button>
          </div>
          <div className="text-[11px] text-[#E5E7EB] line-clamp-3 leading-snug">
            {selectedScene.narration || '(No narration)'}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-amber-300">
            <span>{currentTime.toFixed(1)}s</span>
            <button
              type="button"
              onClick={() => (isPlaying ? stopPlayback() : startPlaybackFrom(currentTime))}
              className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-white"
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
          </div>
        </div>
      )}

      {/* 98. Screen-Reader Live Region for Export Progress */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {isExporting ? getExportMilestoneAnnouncement(exportProgress, false) || '' : ''}
      </div>

      {/* 95. Undo/Redo Action Toast */}
      {actionToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[#151920] border border-white/[0.15] text-xs text-white shadow-xl fs-panel-animate">
          {actionToast}
        </div>
      )}

      {/* 100. Built-In Release Notes / Changelog Modal + 97 Quick-Start + 99 Two-Step Reset */}
      {changelogOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => {
            setChangelogOpen(false);
            setResetConfirmStep(0);
          }}
        >
          <div
            className="w-full max-w-lg max-h-[82vh] overflow-y-auto rounded-xl bg-[#151920] border border-white/[0.12] p-5 space-y-4 shadow-2xl fs-panel-animate"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">FrameScript Studio · Release Notes (v31)</h2>
              <button
                type="button"
                onClick={() => {
                  setChangelogOpen(false);
                  setResetConfirmStep(0);
                }}
                className="text-xs text-[#9CA3AF] hover:text-white"
              >
                Close
              </button>
            </div>

            {/* 97. Interactive Quick-Start Templates */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#9CA3AF]">Quick-Start Starter Templates</div>
              <div className="grid grid-cols-3 gap-2">
                {QUICK_START_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setTitle(tpl.title);
                      setScript(tpl.script);
                      setAspectRatio(tpl.aspectRatio);
                      setChangelogOpen(false);
                      setActionToast(`Loaded template: ${tpl.label}`);
                      setTimeout(() => setActionToast(null), 2200);
                    }}
                    className="p-2 rounded-lg bg-[#0E1013] hover:bg-white/[0.08] border border-white/[0.08] text-left space-y-0.5"
                  >
                    <div className="text-[10px] font-mono text-amber-300">{tpl.badge}</div>
                    <div className="text-[11px] font-semibold text-white leading-tight">{tpl.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Changelog list */}
            <div className="space-y-2.5">
              {STUDIO_CHANGELOG.map((rel) => (
                <div key={rel.version} className="p-3 rounded-lg bg-[#0E1013] border border-white/[0.06] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{rel.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px]">
                      {rel.version}
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-[11px] text-[#CBD5E1] space-y-0.5">
                    {rel.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* 99. Two-Step Global Reset-to-Defaults Safeguard */}
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#9CA3AF]">Reset local presets &amp; cached settings</span>
              {resetConfirmStep === 0 ? (
                <button
                  type="button"
                  onClick={() => setResetConfirmStep(1)}
                  className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-[11px] text-rose-200"
                >
                  Reset to Defaults...
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setResetConfirmStep(0)}
                    className="px-2 py-1 rounded bg-white/[0.08] text-[11px] text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const count = resetStudioLocalStorage();
                      setResetConfirmStep(0);
                      setChangelogOpen(false);
                      setActionToast(`Cleared ${count} saved setting(s).`);
                      setTimeout(() => setActionToast(null), 2500);
                    }}
                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white"
                  >
                    Confirm Reset
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {qaReport && (
        <PreExportQaDialog
          report={qaReport}
          onCancel={() => setQaReport(null)}
          onExportAnyway={() => {
            setQaReport(null);
            void handleExportVideo();
          }}
        />
      )}
    </div>
  );
}
