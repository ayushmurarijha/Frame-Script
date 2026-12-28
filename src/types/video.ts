export type AspectRatio = '16:9' | '9:16' | '1:1';

export type ExportResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '2160p';

export type ExportFps = 15 | 24 | 30 | 60;

/** Encoder quality preset: trades render time and file size for fidelity. */
export type ExportQuality = 'draft' | 'low' | 'standard' | 'high' | 'max';

export type VisualType =
  | 'motion-story'
  | 'cinematic'
  | 'celebrity'
  | 'stickman'
  | 'split'
  | 'stat-card'
  | 'ai-art';

export type StoryboardTonePreset =
  | 'documentary'
  | 'fast-explainer'
  | 'finance-breakdown'
  | 'sports-drama';

export type VisualStylePresetId =
  | 'auto'
  | 'stickman-explainer'
  | '3d-storybook'
  | 'documentary'
  | 'anime'
  | 'noir-editorial'
  | 'custom';

export type VisualMix =
  | 'motion-story'
  | 'cinematic-doc'
  | 'balanced'
  | 'celebrity-heavy'
  | 'stickman-heavy';

export type StoryMotionTemplate =
  | 'parallax-diorama'
  | 'journey-map'
  | 'growth-curve'
  | 'bar-line-chart'
  | 'pie-donut'
  | 'timeline-reel'
  | 'news-clipping'
  | 'before-after-wipe'
  | 'social-quote'
  | 'bullet-reveal'
  | 'kinetic-beats'
  | 'versus-clash'
  | 'photo-collage-drift'
  | 'spotlight-reveal'
  | 'newspaper-cutout'
  | 'annotated-map'
  | 'timeline-scrubber'
  | 'social-post'
  | 'share-split'
  | 'split-screen';

export type DioramaSetting =
  | 'cityscape'
  | 'industrial'
  | 'stadium'
  | 'space'
  | 'network'
  | 'ocean';

export type MotionIntensity = 'subtle' | 'dynamic' | 'epic';

export interface StoryMotionConfig {
  template: StoryMotionTemplate;
  setting?: DioramaSetting;
  headline: string;
  beats: string[];
  metricStart?: string;
  metricEnd?: string;
  routeFrom?: string;
  routeTo?: string;
  chartData?: string; // JSON array or "2021: 20, 2022: 45, 2023: 80"
  quoteAuthor?: string; // e.g. "@mukeshambani · Chairman, Reliance"
  intensity?: MotionIntensity;
}

export type CameraMotion =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'ken-burns'
  | 'static';

export type CinematicMood =
  | 'golden-epic'
  | 'noir-drama'
  | 'teal-amber'
  | 'vintage-doc'
  | 'neon-tech'
  | 'crimson-tension';

export type SceneTransition =
  | 'crossfade'
  | 'zoom-cut'
  | 'whip-pan'
  | 'film-dissolve'
  | 'wipe-reveal'
  | 'glitch-rgb';

export type StickmanAction =
  | 'explaining'
  | 'walking'
  | 'running'
  | 'celebrating'
  | 'thinking'
  | 'pointing'
  | 'shocked'
  | 'working'
  | 'presenting'
  | 'duel';

export type StickmanProp =
  | 'none'
  | 'lightbulb'
  | 'chart'
  | 'trophy'
  | 'megaphone'
  | 'laptop'
  | 'money'
  | 'rocket'
  | 'heart'
  | 'question';

export type StickmanMood = 'happy' | 'serious' | 'excited' | 'confused' | 'determined';

export type SceneBgTheme =
  | 'cinema-noir'
  | 'studio-dark'
  | 'paper-sketch'
  | 'chalkboard'
  | 'editorial-warm'
  | 'blueprint';

export type MusicMood =
  | 'desi-beat'
  | 'viral-hype'
  | 'cinematic'
  | 'lofi'
  | 'upbeat'
  | 'documentary'
  | 'suspense'
  | 'comedy'
  | 'ambient'
  | 'none';

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type SubtitlePreset = 'creator-pop' | 'broadcast-box' | 'cinema-classic' | 'minimal-ink' | 'off';

export type SubtitlePosition = 'bottom' | 'middle' | 'top';

export type SubtitleSize = 'small' | 'medium' | 'large';
export type SubtitleFontFamily =
  | 'Plus Jakarta Sans'
  | 'Montserrat'
  | 'Poppins'
  | 'Inter'
  | 'Bebas Neue'
  | 'Noto Sans Devanagari';

export interface CelebrityPhotoCandidate {
  url: string;
  proxyUrl: string;
  thumbProxyUrl: string;
  title: string;
  credit: string;
  width: number;
  height: number;
}

export interface StickmanConfig {
  action: StickmanAction;
  prop: StickmanProp;
  speechBubble: string;
  secondCharacter: boolean;
  mood: StickmanMood;
  label: string;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptChunk {
  startSec: number;
  text: string;
}

import type { EasingPresetId } from '../engine/keyframeEasing';
import type { ColorGradePresetId } from '../engine/webglColorGrading';

export interface SceneItem {
  id: string;
  /** Sound effects (from '''triple quotes''' in the script) played at the start of this scene. */
  sfxCues?: string[];
  /** Credit shown as a small on-screen chip while this scene plays (from "Source: ..." in a visual hint). */
  source?: string;
  narration: string;
  subtitleText: string;
  visualType: VisualType;
  celebrityName: string;
  brollQuery?: string;
  aiPrompt?: string;
  imageSource?: 'ai' | 'wikimedia' | 'upload';
  photoCaption: string;
  selectedPhotoUrl: string;
  videoUrl?: string; // optional looping muted .mp4 stock B-roll clip
  photoCandidates: CelebrityPhotoCandidate[];
  stickman: StickmanConfig;
  cameraMotion: CameraMotion;
  /** Optional cubic-bezier easing for the camera move (default is the built-in smooth blend). */
  cameraEasing?: EasingPresetId;
  /** Optional per-scene colour grade applied to the scene photo. */
  colorGrade?: ColorGradePresetId;
  bgTheme: SceneBgTheme;
  cinematicMood?: CinematicMood;
  calloutStat?: string;
  warnings?: string[];
  transition?: SceneTransition;
  storyMotion?: StoryMotionConfig;
  duration: number; // seconds (updated to exact voiceover duration when TTS generated)
  audioBase64?: string; // WAV base64 from Gemini TTS
  audioStatus: 'idle' | 'generating' | 'ready' | 'error';
  audioError?: string;
  wordTimings?: WordTiming[]; // exact speech-locked word timestamps in seconds
  transcriptChunks?: TranscriptChunk[]; // real-time model output transcription anchors
  speechRate?: number; // per-scene speaking speed multiplier (0.85..1.25, default 1.0)
  voiceNameOverride?: VoiceName; // optional second speaker voice for dialogue/quotes
  waveformPeaks?: number[]; // compact 24-bar audio waveform peaks for timeline card preview
  isSponsorSlot?: boolean; // mid-roll sponsor/ad-read card
  excludeFromChapters?: boolean; // skip this scene in YouTube chapter timestamps
  focalPoint?: { x: number; y: number }; // 0..1 Ken Burns face/subject anchor
  secondaryPhotoUrl?: string; // second image for Dual-Image Split-Screen
  tickerText?: string; // optional scrolling stock/market ticker overlay
  voiceGainDb?: number; // per-scene gain trim (-12..+6 dB)
  voiceFadeInSec?: number; // per-scene fade-in (0..1.5s)
  voiceFadeOutSec?: number; // per-scene fade-out (0..1.5s)
  stereoPan?: number; // -1..+1 stereo pan (auto -0.25/+0.25 for dual stickman)
  colorTag?: 'hook' | 'data' | 'story' | 'quote' | 'cta' | 'none'; // scene color label
  locked?: boolean; // lock finalized scene against accidental bulk edits
  easingPreset?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'snappy' | 'cinematic' | 'overshoot';
  keyframes?: Array<{
    timeSec: number;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    opacity?: number;
    rotationDeg?: number;
    easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'snappy' | 'cinematic' | 'overshoot';
    bezier?: [number, number, number, number];
  }>;
  voiceTakes?: Array<{
    id: string;
    audioBase64: string;
    duration: number;
    createdAt: string;
    label: string;
  }>;
}

export interface SubtitleSettings {
  preset: SubtitlePreset;
  position: SubtitlePosition;
  size: SubtitleSize;
  wordsPerCue: number; // 3, 4, 6, 10, or 24 (full)
  highlightActiveWord: boolean;
  accentColor: string;
  uppercase: boolean;
  syncOffsetMs: number; // fine-tune audio/subtitle offset in ms (-400..+400)
  watermarkHandle?: string; // optional subtle corner @handle overlay
  watermarkCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  watermarkOpacity?: number; // 0.1 to 1.0
  watermarkScale?: number; // 0.7 to 1.5
  watermarkHideOnOutro?: boolean; // auto-hide during final 15s end-screen
  filmGrainVignette?: boolean; // toggle subtle 35mm grain & vignette over stock photos
  fontFamily?: SubtitleFontFamily; // curated Google Font family
  frostedGlass?: boolean; // optional blurred frosted-glass backdrop behind broadcast-box
  emojiPopups?: boolean; // optional vector emoji pop-ups above key words in 9:16 Shorts
  karaokePillTracking?: boolean; // smoothly sliding rounded background pill on active word
  showSafeMarginGrid?: boolean; // vertical/horizontal safe-margin overlay guides
  outlineWidth?: number; // custom text stroke width (0..8)
  shadowBlur?: number; // custom text shadow blur (0..24)
  shadowOffsetY?: number; // custom text shadow vertical offset (0..10)
  textDirection?: 'ltr' | 'rtl' | 'auto'; // RTL support for Urdu/Arabic
  numberFormatStyle?: 'indian' | 'international'; // ₹10 Crore vs $12M formatting
  keywordAutoBold?: string[]; // high-impact words rendered bold +12%
  maxCharsPerLine?: number; // caption line-width character cap (18..45)
  cueAnimation?: 'instant' | 'slide-up' | 'pop-bounce' | 'typewriter'; // cue entrance animation
  exportMode?: 'burned-in' | 'soft-track'; // burned-in captions vs textless MP4 + SRT/ASS
}

export type AmbiencePreset = 'none' | 'stadium' | 'office' | 'rain';
export type VoiceEqPreset = 'none' | 'podcast-warmth' | 'crisp-documentary' | 'broadcast-punch';

export interface AudioSettings {
  voicePersonaId: string;
  voiceName: VoiceName;
  voiceStyle: string;
  voiceVolume: number; // 0 to 1.2
  musicMood: MusicMood;
  musicVolume: number; // 0 to 1
  autoDucking: boolean;
  trimDeadAir: boolean;
  sfxEnabled: boolean;
  sfxVolume: number; // 0 to 1
  customMusicName: string | null;
  chapterMoodsEnabled?: boolean;
  chapterMoods?: [MusicMood, MusicMood, MusicMood];
  beatSyncCuts?: boolean;
  ambiencePreset?: AmbiencePreset;
  silenceBetweenScenesMs?: number; // 0 to 400ms global breathing room between scenes
  voiceEqPreset?: VoiceEqPreset;
  declickDeesser?: boolean; // gentle FFmpeg adeclick + deesser pass
  silenceTrimDb?: number; // adjustable dead-air trim threshold (-55..-20 dB)
  mobileSpeakerEq?: boolean; // live WebAudio high-pass preview simulating phone speakers
  musicBpm?: number; // BPM for timeline beat-grid visualizer (default 110)
  showBeatGrid?: boolean; // toggle BPM beat-grid ticks on timeline
}

export type NarratorAvatarPresetId = 'aarav' | 'meera' | 'devon' | 'illustrated' | 'custom';

export type NarratorAvatarPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export type NarratorAvatarShape = 'circle' | 'rounded-card' | 'studio-pip';

export type NarratorAvatarSize = 'compact' | 'medium' | 'large';

export interface NarratorAvatarSettings {
  enabled: boolean;
  presetId: NarratorAvatarPresetId;
  customImageUrl: string;
  displayName: string;
  roleLabel: string;
  position: NarratorAvatarPosition;
  shape: NarratorAvatarShape;
  size: NarratorAvatarSize;
  showNameplate: boolean;
  showAudioWave: boolean;
}

export interface YouTubeKitResult {
  titles: string[];
  description: string;
  chapters: Array<{ timestamp: string; label: string }>;
  tags: string[];
  thumbnailPrompt: string;
  /** Short headline options suggested for the thumbnail. */
  thumbnailTexts?: string[];
  thumbnailPreviewUrl?: string;
}

export interface DebugLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  message: string;
  level: 'info' | 'success' | 'warn' | 'error';
}

export interface ProjectState {
  title: string;
  script: string;
  aspectRatio: AspectRatio;
  visualMix: VisualMix;
  scenes: SceneItem[];
  subtitles: SubtitleSettings;
  audio: AudioSettings;
  narrator: NarratorAvatarSettings;
}

export interface StoryboardApiResponse {
  title: string;
  suggestedMusicMood: MusicMood;
  suggestedVoiceStyle: string;
  scenes: Array<{
    narration: string;
    subtitleText: string;
    visualType: VisualType;
    celebrityName: string;
    brollQuery?: string;
    aiPrompt?: string;
    imageSource?: 'ai' | 'wikimedia' | 'upload';
    photoCaption: string;
    selectedPhotoUrl: string;
    photoCandidates: CelebrityPhotoCandidate[];
    stickman: StickmanConfig;
    cameraMotion: CameraMotion;
    bgTheme: SceneBgTheme;
    cinematicMood?: CinematicMood;
    calloutStat?: string;
    transition?: SceneTransition;
    storyMotion?: StoryMotionConfig;
    estimatedDuration: number;
  }>;
}
