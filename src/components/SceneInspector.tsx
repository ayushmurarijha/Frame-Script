import { EASING_PRESETS, type EasingPresetId } from '../engine/keyframeEasing';
import { COLOR_GRADE_PRESETS, type ColorGradePresetId } from '../engine/webglColorGrading';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Plus, RefreshCw, Search, Sparkles, Trash2, Upload, User } from 'lucide-react';
import { inferStoryMotionConfig } from '../engine/storyMotionRenderer';
import { VOICE_OPTIONS } from '../data/sampleScripts';
import { parseJsonResponse } from '../utils/apiClient';
import type {
  AspectRatio,
  CameraMotion,
  CelebrityPhotoCandidate,
  CinematicMood,
  DioramaSetting,
  MotionIntensity,
  SceneBgTheme,
  SceneItem,
  SceneTransition,
  StickmanAction,
  StickmanMood,
  StickmanProp,
  StoryMotionConfig,
  StoryMotionTemplate,
  VisualStylePresetId,
  VisualType,
} from '../types/video';

interface SceneInspectorProps {
  scene: SceneItem | null;
  sceneIndex: number;
  totalScenes: number;
  aspectRatio: AspectRatio;
  visualStylePreset: VisualStylePresetId;
  customStylePrompt: string;
  onUpdateScene: (sceneId: string, updater: (prev: SceneItem) => SceneItem) => void;
  onRegenerateVoice: (sceneId: string) => void;
  onSelectVoiceTake?: (sceneId: string, takeId: string) => void;
  onRecordOwnVoice?: (sceneId: string, blob: Blob) => void;
  onSplitScene?: (sceneId: string, cursorPos?: number) => void;
  onMergeWithNext?: (sceneId: string) => void;
  onLog?: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

const STICKMAN_ACTIONS: Array<{ id: StickmanAction; label: string }> = [
  { id: 'explaining', label: 'Explaining' },
  { id: 'pointing', label: 'Pointing' },
  { id: 'presenting', label: 'Presenting' },
  { id: 'walking', label: 'Walking' },
  { id: 'running', label: 'Running' },
  { id: 'celebrating', label: 'Celebrating' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'working', label: 'Working at Desk' },
  { id: 'duel', label: 'Two-Person Debate' },
];

const STICKMAN_PROPS: Array<{ id: StickmanProp; label: string }> = [
  { id: 'none', label: 'No Prop' },
  { id: 'lightbulb', label: 'Lightbulb' },
  { id: 'chart', label: 'Rising Chart' },
  { id: 'trophy', label: 'Trophy' },
  { id: 'rocket', label: 'Rocket' },
  { id: 'megaphone', label: 'Megaphone' },
  { id: 'money', label: 'Cash Bill' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'heart', label: 'Heart' },
  { id: 'question', label: 'Question Mark' },
];

const STICKMAN_MOODS: Array<{ id: StickmanMood; label: string }> = [
  { id: 'happy', label: 'Happy' },
  { id: 'serious', label: 'Serious' },
  { id: 'excited', label: 'Excited' },
  { id: 'confused', label: 'Confused' },
  { id: 'determined', label: 'Determined' },
];

const BG_THEMES: Array<{ id: SceneBgTheme; label: string }> = [
  { id: 'cinema-noir', label: 'Cinema Noir' },
  { id: 'studio-dark', label: 'Dark Studio' },
  { id: 'paper-sketch', label: 'Whiteboard Paper' },
  { id: 'chalkboard', label: 'Chalkboard' },
  { id: 'editorial-warm', label: 'Warm Editorial' },
  { id: 'blueprint', label: 'Blueprint Grid' },
];

const CAMERA_MOTIONS: Array<{ id: CameraMotion; label: string }> = [
  { id: 'ken-burns', label: 'Ken Burns Drift' },
  { id: 'zoom-in', label: 'Slow Zoom In' },
  { id: 'zoom-out', label: 'Slow Zoom Out' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'static', label: 'Static Frame' },
];

const CINEMATIC_MOODS: Array<{ id: CinematicMood; label: string }> = [
  { id: 'teal-amber', label: 'Teal & Amber' },
  { id: 'golden-epic', label: 'Golden Epic' },
  { id: 'noir-drama', label: 'Noir Drama' },
  { id: 'vintage-doc', label: 'Archival Film' },
  { id: 'neon-tech', label: 'Midnight Tech' },
  { id: 'crimson-tension', label: 'Crimson Tension' },
];

const SCENE_TRANSITIONS: Array<{ id: SceneTransition; label: string }> = [
  { id: 'crossfade', label: 'Smooth Dissolve' },
  { id: 'zoom-cut', label: 'Cinema Zoom Cut' },
  { id: 'film-dissolve', label: 'Warm Film Bloom' },
  { id: 'whip-pan', label: 'Whip Pan' },
  { id: 'wipe-reveal', label: 'Diagonal Wipe' },
];

const STORY_TEMPLATES: Array<{ id: StoryMotionTemplate; label: string }> = [
  { id: 'parallax-diorama', label: '2.5D Moving World' },
  { id: 'journey-map', label: 'Animated Journey Map' },
  { id: 'growth-curve', label: 'Live Growth Curve' },
  { id: 'bar-line-chart', label: 'Animated Bar & Line Chart' },
  { id: 'pie-donut', label: 'Pie / Donut Breakdown' },
  { id: 'timeline-reel', label: 'Scrolling Timeline Reel' },
  { id: 'news-clipping', label: 'Newspaper Headline Clipping' },
  { id: 'before-after-wipe', label: 'Before vs After Wipe' },
  { id: 'social-quote', label: 'Social / Tweet Quote Card' },
  { id: 'bullet-reveal', label: 'Animated Bullet-List Reveal' },
  { id: 'kinetic-beats', label: 'Kinetic Story Beats' },
  { id: 'versus-clash', label: 'Split Showdown (VS)' },
  { id: 'photo-collage-drift', label: 'Multi-Photo Drift' },
  { id: 'spotlight-reveal', label: 'Investigative Spotlight' },
];

const DIORAMA_SETTINGS: Array<{ id: DioramaSetting; label: string }> = [
  { id: 'cityscape', label: 'City Skyline' },
  { id: 'industrial', label: 'Industrial & Refinery' },
  { id: 'stadium', label: 'Stadium Floodlights' },
  { id: 'space', label: 'Space & Launch' },
  { id: 'network', label: 'Telecom & Fiber Grid' },
  { id: 'ocean', label: 'Ocean & Horizon' },
];

export function SceneInspector({
  scene,
  sceneIndex,
  totalScenes,
  aspectRatio,
  visualStylePreset,
  customStylePrompt,
  onUpdateScene,
  onRegenerateVoice,
  onSelectVoiceTake,
  onRecordOwnVoice,
  onSplitScene,
  onMergeWithNext,
  onLog,
}: SceneInspectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingPhotos, setSearchingPhotos] = useState(false);
  const [regeneratingVisual, setRegeneratingVisual] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [visualStatusMsg, setVisualStatusMsg] = useState<string | null>(null);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const narrationRef = useRef<HTMLTextAreaElement | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  const toggleMicRecord = async () => {
    if (!scene || !onRecordOwnVoice) return;
    if (isRecordingMic && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) onRecordOwnVoice(scene.id, blob);
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingMic(true);
    } catch {
      onLog?.('Mic Record', 'Microphone permission denied or unavailable.', 'error');
    }
  };

  // Reset search input whenever user selects a different scene
  useEffect(() => {
    setSearchQuery('');
    setSearchError(null);
    setVisualStatusMsg(null);
  }, [scene?.id]);

  if (!scene) {
    return (
      <div className="p-6 text-sm text-[#8B93A1]">
        Generate a storyboard from the Script tab or add a scene to inspect and customize visuals.
      </div>
    );
  }

  const isMotionStoryMode = scene.visualType === 'motion-story';
  const isStatCardMode = scene.visualType === 'stat-card';
  const isCinematicMode =
    scene.visualType === 'cinematic' ||
    scene.visualType === 'ai-art' ||
    isMotionStoryMode ||
    isStatCardMode;
  const activeStoryMotion = inferStoryMotionConfig(scene);

  const updateStoryMotion = (patch: Partial<StoryMotionConfig>) => {
    onUpdateScene(scene.id, (prev) => ({
      ...prev,
      storyMotion: {
        ...inferStoryMotionConfig(prev),
        ...patch,
      },
    }));
  };

  const defaultQuery = isCinematicMode
    ? scene.brollQuery || scene.celebrityName
    : scene.celebrityName || scene.brollQuery || '';

  const handleRegenerateVisual = async () => {
    const prompt = (
      scene.aiPrompt ||
      scene.brollQuery ||
      scene.photoCaption ||
      scene.celebrityName ||
      scene.narration
    ).trim();
    if (!prompt || regeneratingVisual) return;

    setRegeneratingVisual(true);
    setVisualStatusMsg(null);
    setSearchError(null);
    try {
      const resp = await fetch('/api/ai-art', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          visualStylePreset,
          customStylePrompt,
          aspectRatio,
          fallbackQuery: scene.brollQuery || scene.celebrityName || prompt,
          mode: scene.visualType === 'celebrity' ? 'portrait' : 'broll',
        }),
      });
      const data = await parseJsonResponse<{
        imageUrl?: string;
        source?: 'ai' | 'wikimedia-fallback' | 'motion-fallback';
        fallbackReason?: string;
        candidates?: CelebrityPhotoCandidate[];
        error?: string;
      }>(resp);

      if (!resp.ok) {
        throw new Error(data.error || 'Could not regenerate scene visual.');
      }

      if (data.imageUrl) {
        const candidate: CelebrityPhotoCandidate = {
          url: data.imageUrl,
          proxyUrl: data.imageUrl,
          thumbProxyUrl: data.imageUrl,
          title: prompt.slice(0, 48),
          credit: data.source === 'ai' ? 'Generated Studio Art' : 'Verified Photography',
          width: 1280,
          height: 720,
        };
        const mergedCandidates = [
          candidate,
          ...(data.candidates || []),
          ...scene.photoCandidates.filter((c) => c.proxyUrl !== data.imageUrl),
        ].slice(0, 8);

        onUpdateScene(scene.id, (prev) => ({
          ...prev,
          selectedPhotoUrl: data.imageUrl!,
          imageSource: data.source === 'ai' ? 'ai' : 'wikimedia',
          photoCandidates: mergedCandidates,
        }));
      }

      const infoMsg =
        data.source === 'ai'
          ? 'Generated fresh AI scene visual.'
          : data.fallbackReason || 'Matched verified documentary photograph.';
      setVisualStatusMsg(infoMsg);
      onLog?.(`Scene ${sceneIndex + 1}`, infoMsg, data.source === 'ai' ? 'success' : 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed regenerating visual.';
      setSearchError(msg);
      onLog?.(`Scene ${sceneIndex + 1}`, msg, 'error');
    } finally {
      setRegeneratingVisual(false);
    }
  };

  const handlePhotoSearch = async () => {
    const query = (searchQuery || defaultQuery).trim();
    if (!query) return;
    setSearchingPhotos(true);
    setSearchError(null);
    try {
      const mode = isCinematicMode ? 'broll' : 'portrait';
      const resp = await fetch(
        `/api/celebrity-photos?q=${encodeURIComponent(query)}&mode=${mode}`,
      );
      const data = await parseJsonResponse<{
        photos?: CelebrityPhotoCandidate[];
        error?: string;
      }>(resp);
      if (!resp.ok) {
        throw new Error(data.error || 'Could not search photos.');
      }
      const photos = data.photos ?? [];
      onUpdateScene(scene.id, (prev) => ({
        ...prev,
        ...(isCinematicMode ? { brollQuery: query } : { celebrityName: query }),
        photoCaption: prev.photoCaption || query,
        photoCandidates: photos,
        selectedPhotoUrl: photos[0]?.proxyUrl || prev.selectedPhotoUrl,
        imageSource: photos[0] ? 'wikimedia' : prev.imageSource,
      }));
      if (photos.length === 0) {
        setSearchError(
          `No Wikimedia photos found for "${query}". Try a broader English keyword or upload a photo.`,
        );
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Photo search failed.');
    } finally {
      setSearchingPhotos(false);
    }
  };

  const handleUploadPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const customCandidate: CelebrityPhotoCandidate = {
        url: dataUrl,
        proxyUrl: dataUrl,
        thumbProxyUrl: dataUrl,
        title: file.name,
        credit: 'Uploaded photo',
        width: 1280,
        height: 720,
      };
      onUpdateScene(scene.id, (prev) => ({
        ...prev,
        selectedPhotoUrl: dataUrl,
        imageSource: 'upload',
        photoCandidates: [customCandidate, ...prev.photoCandidates],
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const usesPhotoMedia =
    scene.visualType === 'motion-story' ||
    scene.visualType === 'cinematic' ||
    scene.visualType === 'celebrity' ||
    scene.visualType === 'split' ||
    scene.visualType === 'stat-card' ||
    scene.visualType === 'ai-art';

  return (
    <div className="flex flex-col gap-5 p-5">
      {/* Scene header metadata (zero-pill unboxed) */}
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Scene {String(sceneIndex + 1).padStart(2, '0')}
          </h2>
          <div className="text-xs text-[#8B93A1] font-mono tabular-nums mt-0.5">
            {sceneIndex + 1} / {totalScenes} · {scene.duration.toFixed(1)}s ·{' '}
            {scene.audioStatus === 'ready'
              ? 'Voiceover ready'
              : scene.audioStatus === 'generating'
                ? 'Generating voice...'
                : scene.audioStatus === 'error'
                  ? 'Voice error'
                  : 'No voiceover yet'}
          </div>
        </div>
      </div>

      {/* Visual Mode */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-[#9CA3AF]">Visual Layout</span>
          {scene.imageSource && (
            <span className="text-[11px] font-mono text-[#8B93A1]">
              {scene.imageSource === 'ai'
                ? 'Source: Studio Art'
                : scene.imageSource === 'upload'
                  ? 'Source: Uploaded'
                  : 'Source: Verified Photo'}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'motion-story', label: 'Moving Story' },
                { id: 'cinematic', label: 'Photo B-Roll' },
                { id: 'stat-card', label: 'Stat Card' },
              ] as Array<{ id: VisualType; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    visualType: mode.id,
                    storyMotion:
                      mode.id === 'motion-story'
                        ? prev.storyMotion || inferStoryMotionConfig(prev)
                        : prev.storyMotion,
                  }))
                }
                className={`py-1.5 px-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scene.visualType === mode.id
                    ? 'bg-[#252B36] text-white'
                    : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'ai-art', label: 'Hybrid Art' },
                { id: 'celebrity', label: 'Celebrity' },
                { id: 'split', label: 'Split' },
                { id: 'stickman', label: 'Stickman' },
              ] as Array<{ id: VisualType; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateScene(scene.id, (prev) => ({ ...prev, visualType: mode.id }))
                }
                className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  scene.visualType === mode.id
                    ? 'bg-[#252B36] text-white'
                    : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Narration & Subtitle Text */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="scene-narration" className="text-xs font-medium text-[#9CA3AF]">
            Narration & Subtitles
          </label>
          <button
            type="button"
            onClick={() => onRegenerateVoice(scene.id)}
            disabled={scene.audioStatus === 'generating' || !scene.narration.trim()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] hover:text-[#FBBF24] disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            {scene.audioStatus === 'generating' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            <span>{scene.audioStatus === 'ready' ? 'Re-record Voice' : 'Generate Voice'}</span>
          </button>
        </div>
        <textarea
          id="scene-narration"
          ref={narrationRef}
          rows={3}
          value={scene.narration}
          onChange={(e) => {
            const val = e.target.value;
            onUpdateScene(scene.id, (prev) => ({
              ...prev,
              narration: val,
              subtitleText: val,
            }));
          }}
          className="w-full px-3 py-2 text-xs leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
        />
        {scene.audioError && (
          <div className="mt-1.5 text-[11px] text-red-300">{scene.audioError}</div>
        )}

        {/* Manual Split Scene & Merge with Next */}
        {(onSplitScene || onMergeWithNext) && (
          <div className="mt-2 flex items-center gap-1.5">
            {onSplitScene && (
              <button
                type="button"
                onClick={() => onSplitScene(scene.id, narrationRef.current?.selectionStart ?? undefined)}
                className="flex-1 py-1.5 px-2.5 rounded-md border border-white/[0.1] bg-[#191D24] hover:bg-[#252B36] text-xs font-medium text-[#E5E7EB] transition-colors"
                title="Split this scene at cursor position or midpoint sentence"
              >
                Split Scene
              </button>
            )}
            {onMergeWithNext && sceneIndex < totalScenes - 1 && (
              <button
                type="button"
                onClick={() => onMergeWithNext(scene.id)}
                className="flex-1 py-1.5 px-2.5 rounded-md border border-white/[0.1] bg-[#191D24] hover:bg-[#252B36] text-xs font-medium text-[#E5E7EB] transition-colors"
                title="Merge this scene with the next scene"
              >
                Merge with Next
              </button>
            )}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-3">
          <label htmlFor="scene-duration" className="text-xs text-[#9CA3AF] whitespace-nowrap">
            Duration
          </label>
          <input
            id="scene-duration"
            type="range"
            min={1.5}
            max={Math.max(25, Math.ceil(scene.duration + 5))}
            step={0.2}
            value={scene.duration}
            onChange={(e) =>
              onUpdateScene(scene.id, (prev) => ({
                ...prev,
                duration: Number(e.target.value),
              }))
            }
            className="flex-1"
          />
          <span className="text-xs font-mono tabular-nums text-[#E5E7EB] w-10 text-right">
            {scene.duration.toFixed(1)}s
          </span>
        </div>

        {/* Per-Scene Speaking Speed Slider */}
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <label htmlFor="scene-speed" className="text-xs text-[#9CA3AF] whitespace-nowrap">
            Voice Speed
          </label>
          <input
            id="scene-speed"
            type="range"
            min={0.85}
            max={1.25}
            step={0.01}
            value={scene.speechRate ?? 1.0}
            onChange={(e) =>
              onUpdateScene(scene.id, (prev) => ({
                ...prev,
                speechRate: Number(e.target.value),
              }))
            }
            className="flex-1"
          />
          <span className="text-xs font-mono tabular-nums text-[#E5E7EB] w-10 text-right">
            {(scene.speechRate ?? 1.0).toFixed(2)}x
          </span>
        </div>

        {/* Multi-Speaker Override + Mic Record Override */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="scene-speaker" className="block text-[11px] text-[#9CA3AF] mb-1">
              Speaker Voice
            </label>
            <select
              id="scene-speaker"
              value={scene.voiceNameOverride || ''}
              onChange={(e) =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  voiceNameOverride: (e.target.value || undefined) as SceneItem['voiceNameOverride'],
                }))
              }
              className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5]"
            >
              <option value="">Project Default</option>
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.tone})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col justify-end">
            {onRecordOwnVoice && (
              <button
                type="button"
                onClick={() => void toggleMicRecord()}
                className={`w-full py-1.5 px-2.5 rounded-md text-xs font-medium border transition-colors ${
                  isRecordingMic
                    ? 'bg-red-500/20 border-red-500 text-red-200 animate-pulse'
                    : 'bg-[#191D24] border-white/[0.12] text-[#E5E7EB] hover:bg-[#252B36]'
                }`}
              >
                {isRecordingMic ? 'Stop Mic Recording' : 'Record Own Voice'}
              </button>
            )}
          </div>
        </div>

        {/* Voiceover Take History (last 3 takes) */}
        {scene.voiceTakes && scene.voiceTakes.length > 1 && onSelectVoiceTake && (
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-[#9CA3AF]">Takes:</span>
            {scene.voiceTakes.map((tk, idx) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => onSelectVoiceTake(scene.id, tk.id)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  scene.audioBase64 === tk.audioBase64
                    ? 'border-[#E85D2A] bg-[#E85D2A]/20 text-white'
                    : 'border-white/[0.1] bg-[#0E1013] text-[#9CA3AF] hover:text-white'
                }`}
              >
                Take {idx + 1} ({tk.duration.toFixed(1)}s)
              </button>
            ))}
          </div>
        )}
        <p className="mt-1.5 text-[10px] text-[#6B7280]">
          Tip: Use <code className="text-[#9CA3AF]">[pause 0.5s]</code> or <code className="text-[#9CA3AF]">*emphasis*</code> inline in narration.
        </p>

        {/* Word-Timing Nudge Editor (+/-100ms per word) */}
        {scene.wordTimings && scene.wordTimings.length > 0 && (
          <div className="mt-2.5 rounded-md border border-white/[0.08] bg-[#0E1013] p-2 space-y-1.5">
            <div className="text-[10px] font-medium text-[#9CA3AF]">
              Word-Timing Nudge (±100ms)
            </div>
            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
              {scene.wordTimings.slice(0, 20).map((wt, wi) => (
                <div
                  key={`${wt.word}-${wi}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#181C24] border border-white/[0.08] text-[10px] font-mono text-[#E5E7EB]"
                >
                  <button
                    type="button"
                    title="Shift word -100ms earlier"
                    onClick={() =>
                      onUpdateScene(scene.id, (prev) => ({
                        ...prev,
                        wordTimings: (prev.wordTimings || []).map((item, idx) =>
                          idx === wi
                            ? {
                                ...item,
                                startSec: Math.max(0, Number((item.startSec - 0.1).toFixed(3))),
                                endSec: Math.max(0.05, Number((item.endSec - 0.1).toFixed(3))),
                              }
                            : item,
                        ),
                      }))
                    }
                    className="text-[#9CA3AF] hover:text-amber-300"
                  >
                    −
                  </button>
                  <span>{wt.word}</span>
                  <button
                    type="button"
                    title="Shift word +100ms later"
                    onClick={() =>
                      onUpdateScene(scene.id, (prev) => ({
                        ...prev,
                        wordTimings: (prev.wordTimings || []).map((item, idx) =>
                          idx === wi
                            ? {
                                ...item,
                                startSec: Number((item.startSec + 0.1).toFixed(3)),
                                endSec: Number((item.endSec + 0.1).toFixed(3)),
                              }
                            : item,
                        ),
                      }))
                    }
                    className="text-[#9CA3AF] hover:text-emerald-300"
                  >
                    +
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Cinematography & Motion Graphics */}
      <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-3">
        <span className="text-xs font-medium text-[#E5E7EB]">Cinematography & Graphics</span>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="cinematic-mood" className="block text-[11px] text-[#9CA3AF] mb-1">
              Film Color Grade
            </label>
            <select
              id="cinematic-mood"
              value={scene.cinematicMood || 'teal-amber'}
              onChange={(e) =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  cinematicMood: e.target.value as CinematicMood,
                }))
              }
              className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            >
              {CINEMATIC_MOODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="scene-transition" className="block text-[11px] text-[#9CA3AF] mb-1">
              Cut Transition
            </label>
            <select
              id="scene-transition"
              value={scene.transition || 'crossfade'}
              onChange={(e) =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  transition: e.target.value as SceneTransition,
                }))
              }
              className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            >
              {SCENE_TRANSITIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="scene-sfx" className="block text-[11px] text-[#9CA3AF] mb-1">
            Sound effects at scene start (comma separated, e.g. whoosh, ding)
          </label>
          <input
            id="scene-sfx"
            key={scene.id}
            type="text"
            defaultValue={(scene.sfxCues ?? []).join(', ')}
            onBlur={(e) => {
              const cues = e.target.value
                .split(',')
                .map((c) => c.trim())
                .filter(Boolean)
                .slice(0, 6);
              onUpdateScene(scene.id, (prev) => ({ ...prev, sfxCues: cues.length > 0 ? cues : undefined }));
            }}
            className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
          />
        </div>

        <div>
          <label htmlFor="callout-stat" className="block text-[11px] text-[#9CA3AF] mb-1">
            Stat / Year Overlay (optional, e.g. 1996 · JAMNAGAR)
          </label>
          <input
            id="callout-stat"
            type="text"
            value={scene.calloutStat || ''}
            onChange={(e) =>
              onUpdateScene(scene.id, (prev) => ({ ...prev, calloutStat: e.target.value }))
            }
            placeholder="e.g. 36 MONTHS · WORLD RECORD"
            className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
          />
        </div>
      </div>

      {/* Moving Visual Storytelling Choreography */}
      {isMotionStoryMode && (
        <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">Moving Visual Story</span>
            <span className="text-[11px] text-[#8B93A1]">Synced to narration</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="story-template" className="block text-[11px] text-[#9CA3AF] mb-1">
                Motion Template
              </label>
              <select
                id="story-template"
                value={activeStoryMotion.template}
                onChange={(e) =>
                  updateStoryMotion({ template: e.target.value as StoryMotionTemplate })
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {STORY_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {activeStoryMotion.template === 'parallax-diorama' ? (
              <div>
                <label htmlFor="diorama-setting" className="block text-[11px] text-[#9CA3AF] mb-1">
                  Animated World
                </label>
                <select
                  id="diorama-setting"
                  value={activeStoryMotion.setting || 'cityscape'}
                  onChange={(e) =>
                    updateStoryMotion({ setting: e.target.value as DioramaSetting })
                  }
                  className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                >
                  {DIORAMA_SETTINGS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <div className="text-[11px] text-[#9CA3AF] mb-1">Motion Energy</div>
                <div className="grid grid-cols-3 gap-0.5 p-0.5 bg-[#0E1013] rounded-md border border-white/[0.08]">
                  {(
                    [
                      { id: 'subtle', label: 'Calm' },
                      { id: 'dynamic', label: 'Live' },
                      { id: 'epic', label: 'Epic' },
                    ] as Array<{ id: MotionIntensity; label: string }>
                  ).map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => updateStoryMotion({ intensity: lvl.id })}
                      className={`py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                        (activeStoryMotion.intensity || 'dynamic') === lvl.id
                          ? 'bg-[#252B36] text-white'
                          : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="story-headline" className="block text-[11px] text-[#9CA3AF] mb-1">
              Visual Story Headline
            </label>
            <input
              id="story-headline"
              type="text"
              value={activeStoryMotion.headline}
              onChange={(e) => updateStoryMotion({ headline: e.target.value })}
              placeholder="e.g. The Jamnagar Turning Point"
              className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            />
          </div>

          {(activeStoryMotion.template === 'bar-line-chart' || activeStoryMotion.template === 'pie-donut') && (
            <div>
              <label htmlFor="story-chart-data" className="block text-[11px] text-[#9CA3AF] mb-1">
                Chart Data (JSON or &quot;2021: 20, 2022: 45, 2023: 80&quot;)
              </label>
              <input
                id="story-chart-data"
                type="text"
                value={activeStoryMotion.chartData || ''}
                onChange={(e) => updateStoryMotion({ chartData: e.target.value })}
                placeholder="e.g. Digital: 58, TV: 42"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              />
            </div>
          )}

          {activeStoryMotion.template === 'social-quote' && (
            <div>
              <label htmlFor="story-quote-author" className="block text-[11px] text-[#9CA3AF] mb-1">
                Quote Author &amp; Handle
              </label>
              <input
                id="story-quote-author"
                type="text"
                value={activeStoryMotion.quoteAuthor || ''}
                onChange={(e) => updateStoryMotion({ quoteAuthor: e.target.value })}
                placeholder="e.g. Mukesh Ambani · @reliance"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              />
            </div>
          )}

          {activeStoryMotion.template === 'journey-map' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="story-route-from" className="block text-[11px] text-[#9CA3AF] mb-1">
                  Origin Point
                </label>
                <input
                  id="story-route-from"
                  type="text"
                  value={activeStoryMotion.routeFrom || ''}
                  onChange={(e) => updateStoryMotion({ routeFrom: e.target.value })}
                  placeholder="e.g. Jamnagar"
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
              <div>
                <label htmlFor="story-route-to" className="block text-[11px] text-[#9CA3AF] mb-1">
                  Destination
                </label>
                <input
                  id="story-route-to"
                  type="text"
                  value={activeStoryMotion.routeTo || ''}
                  onChange={(e) => updateStoryMotion({ routeTo: e.target.value })}
                  placeholder="e.g. Global Scale"
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
            </div>
          )}

          {(activeStoryMotion.template === 'growth-curve' ||
            activeStoryMotion.template === 'versus-clash' ||
            activeStoryMotion.template === 'timeline-reel' ||
            activeStoryMotion.template === 'spotlight-reveal') && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="story-metric-start" className="block text-[11px] text-[#9CA3AF] mb-1">
                  {activeStoryMotion.template === 'versus-clash'
                    ? 'Left / Before Side'
                    : 'Start Value / Year'}
                </label>
                <input
                  id="story-metric-start"
                  type="text"
                  value={activeStoryMotion.metricStart || ''}
                  onChange={(e) => updateStoryMotion({ metricStart: e.target.value })}
                  placeholder={activeStoryMotion.template === 'versus-clash' ? 'e.g. 2G / 3G Era' : 'e.g. 1996'}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
              <div>
                <label htmlFor="story-metric-end" className="block text-[11px] text-[#9CA3AF] mb-1">
                  {activeStoryMotion.template === 'versus-clash'
                    ? 'Right / Winner Side'
                    : 'Target / Peak Value'}
                </label>
                <input
                  id="story-metric-end"
                  type="text"
                  value={activeStoryMotion.metricEnd || ''}
                  onChange={(e) => updateStoryMotion({ metricEnd: e.target.value })}
                  placeholder={activeStoryMotion.template === 'versus-clash' ? 'e.g. 4G Revolution' : 'e.g. 400M+'}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] text-[#9CA3AF]">Animated Story Beats</span>
              {activeStoryMotion.beats.length < 4 && (
                <button
                  type="button"
                  onClick={() =>
                    updateStoryMotion({
                      beats: [...activeStoryMotion.beats, 'Next Story Beat'],
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-[#F59E0B] hover:text-[#FBBF24] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Beat</span>
                </button>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {activeStoryMotion.beats.map((beat, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono tabular-nums text-[#6B7280] w-5 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={beat}
                    onChange={(e) => {
                      const nextBeats = [...activeStoryMotion.beats];
                      nextBeats[idx] = e.target.value;
                      updateStoryMotion({ beats: nextBeats });
                    }}
                    placeholder={`Beat ${idx + 1}`}
                    className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                  />
                  {activeStoryMotion.beats.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove beat ${idx + 1}`}
                      onClick={() => {
                        const nextBeats = activeStoryMotion.beats.filter((_, bIdx) => bIdx !== idx);
                        updateStoryMotion({ beats: nextBeats });
                      }}
                      className="p-1 text-[#6B7280] hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Cinematic B-Roll / Celebrity Photo / Hybrid Art Section */}
      {usesPhotoMedia && (
        <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">
              {isStatCardMode
                ? 'Backdrop Photo (Optional)'
                : isMotionStoryMode
                  ? 'Story Photo / Collage Media'
                  : isCinematicMode
                    ? 'Scene Visual & Photo'
                    : 'Celebrity Photo'}
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs text-[#9CA3AF] hover:text-white transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Photo</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadPhoto}
              className="hidden"
            />
          </div>

          {/* Prompt + 1-click Regenerate Visual (with automatic free Wikimedia fallback) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="scene-ai-prompt" className="text-[11px] text-[#9CA3AF]">
              Visual Scene Prompt
            </label>
            <div className="flex gap-1.5">
              <input
                id="scene-ai-prompt"
                type="text"
                value={scene.aiPrompt || ''}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({ ...prev, aiPrompt: e.target.value }))
                }
                placeholder="Describe visual setting or subject..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              />
              <button
                type="button"
                onClick={() => void handleRegenerateVisual()}
                disabled={regeneratingVisual}
                className="px-2.5 py-1.5 rounded-md bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
              >
                {regeneratingVisual ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Regenerate</span>
              </button>
            </div>
            {visualStatusMsg && (
              <div className="text-[11px] text-[#9CA3AF]">{visualStatusMsg}</div>
            )}
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={searchQuery || defaultQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handlePhotoSearch();
                }
              }}
              placeholder={
                isCinematicMode
                  ? 'Search place, landmark, event (e.g. Mumbai skyline)...'
                  : 'Search celebrity name...'
              }
              className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            />
            <button
              type="button"
              onClick={() => void handlePhotoSearch()}
              disabled={searchingPhotos}
              className="px-3 py-1.5 rounded-md bg-[#252B36] hover:bg-[#2F3745] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              {searchingPhotos ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Find</span>
            </button>
          </div>

          {searchError && <div className="text-[11px] text-amber-300">{searchError}</div>}

          {scene.photoCandidates.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {scene.photoCandidates.map((cand, idx) => {
                const isSelected = scene.selectedPhotoUrl === cand.proxyUrl;
                const failed = failedThumbs[cand.proxyUrl];
                return (
                  <button
                    key={`${cand.proxyUrl}-${idx}`}
                    type="button"
                    onClick={() =>
                      onUpdateScene(scene.id, (prev) => ({
                        ...prev,
                        selectedPhotoUrl: cand.proxyUrl,
                      }))
                    }
                    className={`relative aspect-[4/3] rounded overflow-hidden border transition-all bg-[#0E1013] ${
                      isSelected
                        ? 'border-[#E85D2A] ring-1 ring-[#E85D2A]'
                        : 'border-white/[0.1] hover:border-white/[0.3]'
                    }`}
                    title={cand.title}
                  >
                    {!failed ? (
                      <img
                        src={cand.thumbProxyUrl}
                        alt={cand.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbs((prev) => ({ ...prev, [cand.proxyUrl]: true }))
                        }
                        className={`w-full h-full object-cover ${isCinematicMode ? 'object-center' : 'object-top'}`}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#6B7280] p-1">
                        <User className="w-4 h-4 mb-1" />
                        <span className="text-[10px] truncate w-full text-center">
                          {cand.title}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[#6B7280] py-2">
              Search any landmark, scene, or public figure above, or upload a local image.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="photo-caption" className="block text-[11px] text-[#9CA3AF] mb-1">
                Nameplate Caption
              </label>
              <input
                id="photo-caption"
                type="text"
                value={scene.photoCaption}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({ ...prev, photoCaption: e.target.value }))
                }
                placeholder="e.g. Jamnagar · 1996"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              />
            </div>
            <div>
              <label htmlFor="camera-motion" className="block text-[11px] text-[#9CA3AF] mb-1">
                Camera Motion
              </label>
              <select
                id="camera-motion"
                value={scene.cameraMotion}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    cameraMotion: e.target.value as CameraMotion,
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {CAMERA_MOTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="camera-easing" className="block text-[11px] text-[#9CA3AF] mb-1">
                Camera Easing
              </label>
              <select
                id="camera-easing"
                value={scene.cameraEasing ?? ''}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    cameraEasing: (e.target.value || undefined) as EasingPresetId | undefined,
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                <option value="">Default (smooth)</option>
                {(Object.keys(EASING_PRESETS) as EasingPresetId[]).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="color-grade" className="block text-[11px] text-[#9CA3AF] mb-1">
                Colour Grade
              </label>
              <select
                id="color-grade"
                value={scene.colorGrade ?? 'none'}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    colorGrade: e.target.value === 'none' ? undefined : (e.target.value as ColorGradePresetId),
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {(Object.keys(COLOR_GRADE_PRESETS) as ColorGradePresetId[]).map((id) => (
                  <option key={id} value={id}>
                    {id.replace(/-/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Stickman Choreography Section */}
      {(scene.visualType === 'stickman' || scene.visualType === 'split') && (
        <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">Stickman Animation</span>
            <button
              type="button"
              onClick={() =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  stickman: {
                    ...prev.stickman,
                    secondCharacter: !prev.stickman.secondCharacter,
                  },
                }))
              }
              className={`text-xs transition-colors ${
                scene.stickman.secondCharacter ? 'text-[#F59E0B] font-medium' : 'text-[#8B93A1] hover:text-white'
              }`}
            >
              {scene.stickman.secondCharacter ? '2 Characters Active' : '+ Add 2nd Character'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="stickman-action" className="block text-[11px] text-[#9CA3AF] mb-1">
                Action Pose
              </label>
              <select
                id="stickman-action"
                value={scene.stickman.action}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    stickman: { ...prev.stickman, action: e.target.value as StickmanAction },
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {STICKMAN_ACTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="stickman-prop" className="block text-[11px] text-[#9CA3AF] mb-1">
                Visual Prop
              </label>
              <select
                id="stickman-prop"
                value={scene.stickman.prop}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    stickman: { ...prev.stickman, prop: e.target.value as StickmanProp },
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {STICKMAN_PROPS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="stickman-mood" className="block text-[11px] text-[#9CA3AF] mb-1">
                Expression
              </label>
              <select
                id="stickman-mood"
                value={scene.stickman.mood}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    stickman: { ...prev.stickman, mood: e.target.value as StickmanMood },
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {STICKMAN_MOODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="stickman-theme" className="block text-[11px] text-[#9CA3AF] mb-1">
                Backdrop Theme
              </label>
              <select
                id="stickman-theme"
                value={scene.bgTheme}
                onChange={(e) =>
                  onUpdateScene(scene.id, (prev) => ({
                    ...prev,
                    bgTheme: e.target.value as SceneBgTheme,
                  }))
                }
                className="w-full px-2 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                {BG_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="stickman-bubble" className="block text-[11px] text-[#9CA3AF] mb-1">
              Speech Bubble (optional short punchline)
            </label>
            <input
              id="stickman-bubble"
              type="text"
              value={scene.stickman.speechBubble}
              onChange={(e) =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  stickman: { ...prev.stickman, speechBubble: e.target.value },
                }))
              }
              placeholder="e.g. Wait—really?!"
              className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            />
          </div>

          <div>
            <label htmlFor="stickman-label" className="block text-[11px] text-[#9CA3AF] mb-1">
              Scene Caption Label (optional)
            </label>
            <input
              id="stickman-label"
              type="text"
              value={scene.stickman.label}
              onChange={(e) =>
                onUpdateScene(scene.id, (prev) => ({
                  ...prev,
                  stickman: { ...prev.stickman, label: e.target.value },
                }))
              }
              placeholder="e.g. Patent Office · 1905"
              className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            />
          </div>
        </div>
      )}

      {/* Quick voice refresh action if needed */}
      {scene.audioStatus === 'error' && (
        <button
          type="button"
          onClick={() => onRegenerateVoice(scene.id)}
          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-white/[0.12] bg-[#191D24] hover:bg-[#232833] text-xs font-medium text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Scene Voiceover</span>
        </button>
      )}
    </div>
  );
}
