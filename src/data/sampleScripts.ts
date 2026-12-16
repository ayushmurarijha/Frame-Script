import type {
  AudioSettings,
  MusicMood,
  NarratorAvatarPresetId,
  NarratorAvatarSettings,
  SubtitleSettings,
  VisualStylePresetId,
  VoiceName,
} from '../types/video';

export interface SampleScript {
  id: string;
  label: string;
  category: string;
  script: string;
}

export interface VoicePersona {
  id: string;
  name: string;
  regionTag: string;
  voiceName: VoiceName;
  style: string;
}

export interface VisualStylePresetOption {
  id: VisualStylePresetId;
  name: string;
  description: string;
}

export const VISUAL_STYLE_PRESETS: VisualStylePresetOption[] = [
  { id: 'auto', name: 'Studio Hybrid', description: 'Balanced real photos, stat cards, and motion scenes' },
  { id: 'documentary', name: 'Documentary Film', description: 'Archival & real-world photography with analytical cards' },
  { id: 'stickman-explainer', name: 'Stickman Explainer', description: 'Crisp minimalist character sketches & stat callouts' },
  { id: '3d-storybook', name: '3D Storybook', description: 'Warm volumetric diorama & miniature storytelling worlds' },
  { id: 'anime', name: 'Anime Cinema', description: 'High-contrast rim lighting and dynamic kinetic framing' },
  { id: 'noir-editorial', name: 'Archival Noir', description: 'Monochrome shadows with amber spotlight highlights' },
  { id: 'custom', name: 'Custom Theme Prompt', description: 'Direct every scene using your own visual style prompt' },
];

export const SAMPLE_SCRIPTS: SampleScript[] = [
  {
    id: 'virat-kohli-comeback',
    label: "Virat Kohli's Comeback Mindset",
    category: 'Cricket & Mindset',
    script: `Everyone wrote off Virat Kohli when the centuries stopped coming for over a thousand days.
Critics on every channel said his peak was finished, while trolls flooded social media after every single low score.
Instead of arguing online, Virat locked in — rebuilding his fitness, cutting out distractions, and trusting the exact discipline that made him a modern legend.
Then came that unforgettable Melbourne night against Pakistan, when he chased the impossible under pressure and reminded the entire world who owns the big stage.
The lesson hits hard: form is temporary, noise fades fast, but relentless self-belief always writes the loudest comeback.`,
  },
  {
    id: 'ratan-tata-indica',
    label: 'Ratan Tata & The Ford Moment',
    category: 'Business & Leadership',
    script: `In 1999, Ratan Tata flew to Detroit hoping to sell his struggling car division to Ford executives.
During the meeting, Ford's leadership humiliated the team, asking why Tata even entered the passenger car business without knowing how it works.
Ratan Tata didn't raise his voice once — he flew straight back to Mumbai and poured every ounce of focus into turning Tata Motors around.
Nine years later, the tables flipped completely: Ford was on the edge of bankruptcy, and Ratan Tata bought Jaguar and Land Rover from them with dignity and class.
True power doesn't shout in the room — it builds quietly until results speak for themselves.`,
  },
  {
    id: 'kalam-isro-dream',
    label: 'Dr. A. P. J. Abdul Kalam & ISRO',
    category: 'Science & Inspiration',
    script: `Back in the 1960s, Indian scientists carried rocket parts on bicycles and bullock carts while the world laughed at their ambitions.
At the heart of that mission stood Dr. A. P. J. Abdul Kalam — a boat owner's son from Rameswaram who dreamed of putting India into space.
Even when the first satellite launch crashed into the Bay of Bengal, Kalam didn't hide from failure; he owned it, learned from it, and launched again to succeed.
Decades later, that exact spirit carried ISRO all the way to Mars and the Moon's south pole on a fraction of global budgets.
Small beginnings never limit huge destinies when courage and curiosity refuse to quit.`,
  },
  {
    id: 'einstein-curie',
    label: 'Einstein & Marie Curie',
    category: 'Global Science Story',
    script: `In 1905, a twenty-six-year-old patent clerk named Albert Einstein rewrote the laws of physics in a single year.
While everyone else thought time ticked the same everywhere, Einstein pictured chasing a beam of light and discovered relativity.
Around the same era, Marie Curie worked tirelessly in a freezing shed, isolating radium and becoming the first person ever to win two Nobel Prizes.
When people mocked her ideas, she never slowed down — she proved that relentless curiosity beats comfort every single time.
Two legends, two different worlds, one timeless lesson: big breakthroughs begin when you question what everyone else accepts.`,
  },
];

export const VOICE_PERSONAS: VoicePersona[] = [
  {
    id: 'indian-energetic',
    name: 'Indian Energetic Creator',
    regionTag: 'Indian English · High Energy',
    voiceName: 'Puck',
    style:
      'High-energy young Indian male YouTube creator speaking crisp Indian English with enthusiastic, punchy storytelling rhythm, lively emphasis on key hooks, and infectious confidence',
  },
  {
    id: 'hinglish-viral',
    name: 'Hinglish Viral Storyteller',
    regionTag: 'Indian / Hinglish · Fast Reels',
    voiceName: 'Puck',
    style:
      'Fast-paced, charismatic young Indian creator with authentic Hinglish cadence, crisp Indian accent, expressive pitch shifts, and gripping short-form reel energy',
  },
  {
    id: 'indian-documentary',
    name: 'Indian Documentary Host',
    regionTag: 'Indian English · Deep & Sharp',
    voiceName: 'Charon',
    style:
      'Commanding, articulate Indian documentary narrator speaking clear Indian English with dramatic build-ups, punchy pauses, and captivating authority',
  },
  {
    id: 'indian-female-energetic',
    name: 'Indian Female Explainer',
    regionTag: 'Indian English · Bright & Crisp',
    voiceName: 'Kore',
    style:
      'Energetic, bright young Indian female creator speaking crisp Indian English with warm enthusiasm, clear articulation, and high-retention explainer pacing',
  },
  {
    id: 'global-creator',
    name: 'Global Viral Creator',
    regionTag: 'International · Punchy',
    voiceName: 'Puck',
    style:
      'Energetic modern short-form video creator with punchy hook delivery and upbeat conversational rhythm',
  },
  {
    id: 'cinematic-trailer',
    name: 'Bold Cinematic Narrator',
    regionTag: 'International · Dramatic',
    voiceName: 'Fenrir',
    style:
      'Bold, resonant cinematic storyteller with intense dramatic emphasis and measured theatrical pacing',
  },
  {
    id: 'warm-storyteller',
    name: 'Warm Studio Storyteller',
    regionTag: 'International · Smooth',
    voiceName: 'Zephyr',
    style:
      'Warm, engaging documentary storyteller with smooth natural cadence and clear diction',
  },
];

export const VOICE_OPTIONS: Array<{
  id: VoiceName;
  name: string;
  tone: string;
}> = [
  { id: 'Puck', name: 'Puck', tone: 'Energetic Creator' },
  { id: 'Kore', name: 'Kore', tone: 'Bright & Crisp' },
  { id: 'Charon', name: 'Charon', tone: 'Deep Narrator' },
  { id: 'Fenrir', name: 'Fenrir', tone: 'Bold Dramatic' },
  { id: 'Zephyr', name: 'Zephyr', tone: 'Warm Storyteller' },
];

export const VOICE_STYLE_PRESETS = VOICE_PERSONAS.map((p) => p.style);

export const MUSIC_MOOD_OPTIONS: Array<{
  id: MusicMood;
  name: string;
  description: string;
}> = [
  { id: 'desi-beat', name: 'Desi Energetic Groove', description: 'Pentatonic plucks & crisp tabla bounce' },
  { id: 'viral-hype', name: 'Viral Creator Hype', description: 'Punchy bass pulse & fast creator drums' },
  { id: 'documentary', name: 'Documentary Pulse', description: 'Warm felt piano & subtle string bed' },
  { id: 'cinematic', name: 'Cinematic Rise', description: 'Lush minor chords & orchestral swell' },
  { id: 'upbeat', name: 'Upbeat Creator', description: 'Bright acoustic plucks & crisp rhythm' },
  { id: 'lofi', name: 'Lo-Fi Study', description: 'Jazzy electric piano & mellow groove' },
  { id: 'suspense', name: 'Investigative Tension', description: 'Pulsing bass & ticking percussion' },
  { id: 'comedy', name: 'Playful Stickman', description: 'Bouncy pizzicato & marimba groove' },
  { id: 'ambient', name: 'Minimal Ambient', description: 'Clean atmospheric harmonic wash' },
  { id: 'none', name: 'No Music', description: 'Voiceover only' },
];

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  preset: 'creator-pop',
  position: 'bottom',
  size: 'medium',
  wordsPerCue: 4,
  highlightActiveWord: true,
  accentColor: '#F59E0B',
  uppercase: false,
  syncOffsetMs: 0,
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  voicePersonaId: VOICE_PERSONAS[0].id,
  voiceName: VOICE_PERSONAS[0].voiceName,
  voiceStyle: VOICE_PERSONAS[0].style,
  voiceVolume: 1.05,
  musicMood: 'desi-beat',
  musicVolume: 0.28,
  autoDucking: true,
  trimDeadAir: true,
  sfxEnabled: true,
  sfxVolume: 0.45,
  customMusicName: null,
};

export interface NarratorAvatarPreset {
  id: Exclude<NarratorAvatarPresetId, 'custom'>;
  name: string;
  roleLabel: string;
  subtitle: string;
  imageUrl: string | null; // null = procedural animated studio host
}

export const NARRATOR_AVATAR_PRESETS: NarratorAvatarPreset[] = [
  {
    id: 'aarav',
    name: 'Aarav',
    roleLabel: 'Host',
    subtitle: 'Indian Creator Studio',
    imageUrl: '/src/assets/images/narrator_aarav_1797283966896.jpg',
  },
  {
    id: 'meera',
    name: 'Meera',
    roleLabel: 'Anchor',
    subtitle: 'Documentary Desk',
    imageUrl: '/src/assets/images/narrator_meera_1797283927354.jpg',
  },
  {
    id: 'devon',
    name: 'Devon',
    roleLabel: 'Narrator',
    subtitle: 'Global Cinema Host',
    imageUrl: '/src/assets/images/narrator_devon_1797283892650.jpg',
  },
  {
    id: 'illustrated',
    name: 'Studio Host',
    roleLabel: 'Lip-Sync',
    subtitle: 'Animated Presenter',
    imageUrl: null,
  },
];

export const DEFAULT_NARRATOR_SETTINGS: NarratorAvatarSettings = {
  enabled: true,
  presetId: 'aarav',
  customImageUrl: '',
  displayName: 'Aarav',
  roleLabel: 'Host',
  position: 'bottom-right',
  shape: 'circle',
  size: 'medium',
  showNameplate: true,
  showAudioWave: true,
};

export function getNarratorPresetById(
  presetId: NarratorAvatarPresetId,
): NarratorAvatarPreset | undefined {
  return NARRATOR_AVATAR_PRESETS.find((p) => p.id === presetId);
}

export function getNarratorAvatarImageUrl(settings: NarratorAvatarSettings): string {
  if (settings.presetId === 'custom') {
    return settings.customImageUrl || '';
  }
  return getNarratorPresetById(settings.presetId)?.imageUrl || '';
}

export function getRecommendedAvatarForPersona(
  voicePersonaId: string,
): Exclude<NarratorAvatarPresetId, 'custom' | 'illustrated'> {
  if (voicePersonaId === 'indian-female-energetic') {
    return 'meera';
  }
  if (
    voicePersonaId === 'global-creator' ||
    voicePersonaId === 'cinematic-trailer' ||
    voicePersonaId === 'warm-storyteller'
  ) {
    return 'devon';
  }
  return 'aarav';
}
