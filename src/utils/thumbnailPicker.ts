import type { SceneItem } from '../types/video';

export interface ThumbnailCandidate {
  sceneId: string;
  index: number;
  /** Time inside the scene to capture, in seconds. */
  timeSec: number;
  score: number;
  reasons: string[];
}

const TENSION = /\b(gamble|loss|crash|gir|ghata|nuksan|barbaad|war|jung|fight|secret|raaz|shock|billion|crore|lakh|trillion|collapse|ban|scam|fraud)\b/i;

/**
 * Scores a scene as a thumbnail frame. High-CTR thumbnails usually have one sharp real photo
 * (ideally a face), one big number or a short phrase, and a tense subject. Scenes without a
 * loaded photo, stickman scenes and plain motion graphics rank low.
 */
export function scoreThumbnailScene(
  scene: SceneItem,
  index: number,
  total: number,
  hasLoadedPhoto: boolean,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  const photoType = scene.visualType === 'celebrity' || scene.visualType === 'cinematic' || scene.visualType === 'ai-art';

  if (photoType) {
    if (hasLoadedPhoto) {
      score += 40;
      reasons.push('real photo loaded');
      if (scene.visualType === 'celebrity') {
        score += 12;
        reasons.push('face / person');
      }
    } else {
      score -= 40;
      reasons.push('photo missing');
    }
  } else if (scene.visualType === 'stat-card') {
    score += 14;
    reasons.push('big number card');
  } else if (scene.visualType === 'stickman') {
    score -= 25;
  } else if (scene.visualType === 'motion-story') {
    score -= 8;
  }

  const stat = (scene.calloutStat || '').trim();
  if (stat) {
    const short = stat.length <= 22;
    score += /\d/.test(stat) ? (short ? 26 : 14) : 8;
    reasons.push(short ? 'short stat callout' : 'stat callout');
  }

  if (TENSION.test(`${scene.narration} ${scene.photoCaption}`)) {
    score += 10;
    reasons.push('tension words');
  }

  // The opening scenes carry the video's promise.
  const early = total > 0 ? index / total : 1;
  if (index < 5) {
    score += 12;
    reasons.push('from the hook');
  } else if (early < 0.2) score += 4;

  if (scene.duration < 2) score -= 10;
  return { score, reasons };
}

function captureTime(scene: SceneItem, statTriggerSec: number): number {
  const dur = Math.max(1, scene.duration);
  // After the callout has animated in, but never past the scene.
  const wanted = scene.calloutStat ? statTriggerSec + 1.0 : Math.min(1.4, dur * 0.4);
  return Math.max(0.3, Math.min(wanted, dur * 0.85));
}

export function pickThumbnailCandidates(
  scenes: SceneItem[],
  isPhotoLoaded: (scene: SceneItem) => boolean,
  statTrigger: (scene: SceneItem) => number,
  limit = 6,
): ThumbnailCandidate[] {
  const all = scenes.map((scene, index) => {
    const { score, reasons } = scoreThumbnailScene(scene, index, scenes.length, isPhotoLoaded(scene));
    return {
      sceneId: scene.id,
      index,
      timeSec: captureTime(scene, scene.calloutStat ? statTrigger(scene) : 0),
      score,
      reasons,
    };
  });
  // Avoid six near-identical neighbours: at most one pick per photo.
  const seenPhoto = new Set<string>();
  const picked: ThumbnailCandidate[] = [];
  for (const c of all.sort((a, b) => b.score - a.score)) {
    const key = scenes[c.index].selectedPhotoUrl || c.sceneId;
    if (seenPhoto.has(key)) continue;
    seenPhoto.add(key);
    picked.push(c);
    if (picked.length >= limit) break;
  }
  return picked;
}
