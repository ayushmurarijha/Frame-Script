export type AspectRatio = '16:9' | '9:16' | '1:1';

export type ExportResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '2160p';

export type ExportFps = 24 | 30 | 60;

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
  | 'timeline-reel'
  | 'kinetic-beats'
  | 'versus-clash'
  | 'photo-collage-drift'
  | 'spotlight-reveal';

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
  | 'wipe-reveal';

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
  photoCandidates: CelebrityPhotoCandidate[];
  stickman: StickmanConfig;
  cameraMotion: CameraMotion;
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
}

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
