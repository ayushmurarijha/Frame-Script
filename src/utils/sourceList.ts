import type { SceneItem } from '../types/video';

/** Unique on-screen sources in the order they first appear. */
export function listSources(scenes: Array<Pick<SceneItem, 'source'>>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of scenes) {
    const label = (s.source || '').trim();
    const key = label.toLowerCase();
    if (label && !seen.has(key)) {
      seen.add(key);
      out.push(label);
    }
  }
  return out;
}

/** "Sources:" block for the YouTube description. Empty string when no scene has a source. */
export function buildSourcesBlock(scenes: Array<Pick<SceneItem, 'source'>>): string {
  const sources = listSources(scenes);
  return sources.length === 0 ? '' : `Sources:\n${sources.map((s) => `- ${s}`).join('\n')}`;
}

/** Adds or refreshes the Sources block at the end of a description. */
export function withSourcesBlock(description: string, scenes: Array<Pick<SceneItem, 'source'>>): string {
  const block = buildSourcesBlock(scenes);
  const base = (description || '').replace(/\n*Sources:\n(?:- .*(?:\n|$))+/g, '\n').trimEnd();
  return block ? `${base}\n\n${block}` : base;
}

export interface UnsourcedClaim {
  index: number;
  sceneId: string;
  stat: string;
}

/**
 * Scenes that show a headline number (stat card or callout) with no source on that scene
 * or on either of the two scenes before it. A source chip usually covers the next few lines.
 */
export function findUnsourcedNumbers(scenes: SceneItem[]): UnsourcedClaim[] {
  const out: UnsourcedClaim[] = [];
  scenes.forEach((s, index) => {
    const stat = (s.calloutStat || '').trim();
    const isNumberScene = s.visualType === 'stat-card' || /\d/.test(stat);
    if (!isNumberScene) return;
    const covered = [s, scenes[index - 1], scenes[index - 2]].some((x) => x && (x.source || '').trim());
    if (!covered) out.push({ index, sceneId: s.id, stat: stat || s.photoCaption || s.narration.slice(0, 40) });
  });
  return out;
}
