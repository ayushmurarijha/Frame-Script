import type { SceneItem } from '../types/video.ts';

/**
 * The scene-breakdown AI sometimes writes a number on a stat card that the narrator never says
 * ("Rs 64 CR / MATCH" while the voice says 118 crore). That is a factual error on screen, so
 * every number on a card is checked against the narration of the same scene and its neighbours.
 */

export type StatField = 'headline' | 'photoCaption' | 'calloutStat' | 'metric';

export interface StatIssue {
  sceneId: string;
  index: number;
  field: StatField;
  text: string;
  badNumbers: string[];
  /** Number phrase taken from the narration, or '' when the narration has none. */
  suggestion: string;
}

const NUMBER_RE = /\d[\d,]*(?:\.\d+)?/g;

const normalize = (raw: string): string => raw.replace(/,/g, '').replace(/^0+(?=\d)/, '');

function numbersIn(text: string): string[] {
  return (text.match(NUMBER_RE) ?? []).map(normalize);
}

/** Small whole numbers (1, 2, 3 ... 9) are labels like "JAWAB 3", not claims. */
function isSignificant(token: string, followedByPercent: boolean): boolean {
  if (followedByPercent) return true;
  if (token.includes('.')) return true;
  return Number(token) >= 10;
}

function significantNumbers(text: string): string[] {
  const out: string[] = [];
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(%)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const token = normalize(m[1]);
    if (isSignificant(token, !!m[2])) out.push(token);
  }
  return out;
}

const UNIT_PHRASE_RE =
  /((?:₹|\$|Rs\.?\s?)\s?)?(\d[\d,]*(?:\.\d+)?)\s?(crore|billion|million|trillion|lakh|percent|%|cr)?/i;

export function suggestStatFromNarration(narration: string): string {
  const all = narration.match(new RegExp(UNIT_PHRASE_RE.source, 'gi')) ?? [];
  // Prefer a number that carries a unit; fall back to any number of two or more digits.
  const withUnit = all.find((p) => /crore|billion|million|trillion|lakh|percent|%|cr/i.test(p));
  const pick = withUnit ?? all.find((p) => /\d{2,}|\./.test(p)) ?? '';
  return pick.replace(/\s+/g, ' ').replace(/\s*percent/i, '%').trim().toUpperCase();
}

function fieldsOf(scene: SceneItem): Array<{ field: StatField; text: string }> {
  const out: Array<{ field: StatField; text: string }> = [];
  if (scene.storyMotion?.headline) out.push({ field: 'headline', text: scene.storyMotion.headline });
  if (scene.photoCaption) out.push({ field: 'photoCaption', text: scene.photoCaption });
  if (scene.calloutStat) out.push({ field: 'calloutStat', text: scene.calloutStat });
  const metric = [scene.storyMotion?.metricStart, scene.storyMotion?.metricEnd].filter(Boolean).join(' ');
  if (metric) out.push({ field: 'metric', text: metric });
  return out;
}

export function findStatMismatches(scenes: SceneItem[]): StatIssue[] {
  const issues: StatIssue[] = [];
  scenes.forEach((scene, index) => {
    const spoken = new Set<string>();
    for (const j of [index - 1, index, index + 1]) {
      const n = scenes[j]?.narration;
      if (n) numbersIn(n).forEach((x) => spoken.add(x));
    }
    for (const { field, text } of fieldsOf(scene)) {
      const bad = significantNumbers(text).filter((n) => !spoken.has(n));
      if (bad.length > 0) {
        issues.push({
          sceneId: scene.id,
          index,
          field,
          text,
          badNumbers: [...new Set(bad)],
          suggestion: suggestStatFromNarration(scene.narration),
        });
      }
    }
  });
  return issues;
}

/** Replaces each wrong card text with the number the narrator actually says (or clears it). */
export function applyStatFixes(scenes: SceneItem[]): { scenes: SceneItem[]; fixedCount: number } {
  const issues = findStatMismatches(scenes);
  if (issues.length === 0) return { scenes, fixedCount: 0 };
  const byScene = new Map<string, StatIssue[]>();
  issues.forEach((i) => byScene.set(i.sceneId, [...(byScene.get(i.sceneId) ?? []), i]));
  let fixedCount = 0;
  const next = scenes.map((scene) => {
    const list = byScene.get(scene.id);
    if (!list) return scene;
    const fixed: SceneItem = { ...scene, storyMotion: scene.storyMotion ? { ...scene.storyMotion } : undefined };
    for (const issue of list) {
      fixedCount++;
      if (issue.field === 'headline' && fixed.storyMotion) fixed.storyMotion.headline = issue.suggestion;
      else if (issue.field === 'photoCaption') fixed.photoCaption = issue.suggestion;
      else if (issue.field === 'calloutStat') fixed.calloutStat = issue.suggestion;
      else if (issue.field === 'metric' && fixed.storyMotion) {
        fixed.storyMotion.metricStart = undefined;
        fixed.storyMotion.metricEnd = undefined;
      }
    }
    return fixed;
  });
  return { scenes: next, fixedCount };
}
