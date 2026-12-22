import type { SceneItem } from '../types/video';

export interface StoryboardCoverage {
  scriptWords: number;
  narratedWords: number;
  /** narratedWords / scriptWords (1 = every spoken word appears in a scene). */
  ratio: number;
  /** Human-readable warning, or null when the storyboard matches the script. */
  warning: string | null;
}

const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * Compares the spoken script with the generated scenes. Long scripts are split into
 * chapters, and a chapter that comes back short (or repeats lines) used to go unnoticed,
 * leaving a video that no longer matches the script.
 */
export function checkStoryboardCoverage(spokenScript: string, scenes: SceneItem[]): StoryboardCoverage {
  const scriptWords = countWords(spokenScript);
  const narratedWords = scenes.reduce((sum, s) => sum + countWords(s.narration || ''), 0);
  const ratio = scriptWords > 0 ? narratedWords / scriptWords : 1;

  let warning: string | null = null;
  if (scriptWords >= 60) {
    if (ratio < 0.9) {
      const missing = scriptWords - narratedWords;
      warning = `The storyboard covers about ${Math.round(ratio * 100)}% of your script (roughly ${missing} words are missing). Review the scenes, or regenerate the storyboard.`;
    } else if (ratio > 1.12) {
      warning = `The storyboard has about ${Math.round((ratio - 1) * 100)}% more narration than your script, so some lines may be repeated. Review the scenes.`;
    }
  }
  return { scriptWords, narratedWords, ratio, warning };
}

/** Scenes that still have no voiceover after generation. */
export function scenesMissingVoice(scenes: SceneItem[], hasAudio: (id: string) => boolean): SceneItem[] {
  return scenes.filter((s) => s.narration.trim().length > 0 && !hasAudio(s.id));
}
