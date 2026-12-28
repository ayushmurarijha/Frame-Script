/**
 * Pre-export quality gate. Catches the mistakes that have actually shipped in published videos:
 * leaked script tags, a big number the voice may mispronounce or say twice, a title that gets cut
 * off on phones or repeats the thumbnail, a greeting in the first seconds, a stickman or missing
 * photo on scene 1, and the same photo reused across scenes.
 *
 * Pure functions only, so the same checks run in the app and in tests.
 */
import type { SceneItem } from '../types/video.ts';
import { checkHook } from './hookCheck.ts';

export type QaSeverity = 'block' | 'warn' | 'info';
export type QaCategory = 'photos' | 'numbers' | 'packaging' | 'audio' | 'script' | 'intro';

export interface QaIssue {
  id: string;
  severity: QaSeverity;
  category: QaCategory;
  /** 0-based scene index when the issue belongs to one scene. */
  sceneIndex?: number;
  message: string;
}

export interface QaReport {
  issues: QaIssue[];
  blockers: number;
  warnings: number;
  /** Big numbers found in narration, to listen to once before publishing. */
  numbersToVerify: Array<{ sceneIndex: number; text: string }>;
}

export interface QaInput {
  scenes: Array<Pick<SceneItem, 'id' | 'narration' | 'subtitleText' | 'visualType' | 'selectedPhotoUrl'> & { duration?: number }>;
  title: string;
  /** Headline printed on the thumbnail, if known. */
  thumbnailText?: string;
  /** Returns true when the scene has a recorded voiceover. Omit to skip the voice check. */
  hasVoice?: (sceneId: string) => boolean;
}

const MOBILE_TITLE_LIMIT = 50;
const MAX_WORDS_PER_LINE = 22;

const LEAKED_TAG = /\[(?:chapter|sfx|music|visual|b-?roll|pause|beat|cue|note)[^\]]*\]|\bsource\s*:|\{\{|\}\}|\bundefined\b|\bNaN\b|\bTODO\b|lorem ipsum/i;

const BIG_NUMBER =
  /(?:[$₹€£]\s?\d[\d,]*(?:\.\d+)?\s?(?:b|bn|m|mn|k|cr|crore|lakh|billion|million|trillion|thousand)?\b)|(?:\b\d[\d,]*(?:\.\d+)?\s?(?:%|(?:percent|b|bn|m|mn|cr|crore|lakh|billion|million|trillion)\b))|(?:\b\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\b)/gi;

const tokens = (text: string): string[] => text.toLowerCase().replace(/[^\p{L}\p{N}%$₹.\s]/gu, ' ').split(/\s+/).filter(Boolean);
const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Numbers like "13 billion" or "$20.6B" written out of the narration, in order. */
export function extractBigNumbers(text: string): string[] {
  return Array.from(text.matchAll(BIG_NUMBER), (m) => m[0].trim());
}

const numberKey = (n: string): string => n.toLowerCase().replace(/[\s,]/g, '');

function repeatedNumberInScene(text: string): string | null {
  const seen = new Set<string>();
  for (const n of extractBigNumbers(text)) {
    const key = numberKey(n);
    if (seen.has(key)) return n;
    seen.add(key);
  }
  return null;
}

function repeatedAdjacentWords(text: string): string | null {
  const t = tokens(text);
  for (let n = 3; n >= 1; n--) {
    for (let i = 0; i + 2 * n <= t.length; i++) {
      const a = t.slice(i, i + n).join(' ');
      const b = t.slice(i + n, i + 2 * n).join(' ');
      // single short words repeat legitimately ("had had"); require 2+ words or a long word
      if (a === b && (n > 1 || a.length > 3)) return a;
    }
  }
  return null;
}

/** Same number spoken at the end of one scene and again at the start of the next. */
function numberRepeatedAcrossBoundary(prev: string, next: string): string | null {
  const tail = extractBigNumbers(prev.split(/\s+/).slice(-12).join(' ')).map(numberKey);
  const head = extractBigNumbers(next.split(/\s+/).slice(0, 12).join(' '));
  return head.find((h) => tail.includes(numberKey(h))) ?? null;
}

function significantWords(text: string): Set<string> {
  return new Set(tokens(text).filter((w) => w.length >= 4 && !/^\d+$/.test(w)));
}

export function checkPackaging(title: string, thumbnailText = ''): QaIssue[] {
  const issues: QaIssue[] = [];
  const cleanTitle = title.trim();
  if (cleanTitle.length > MOBILE_TITLE_LIMIT) {
    issues.push({
      id: 'title-length',
      severity: 'warn',
      category: 'packaging',
      message: `Title is ${cleanTitle.length} characters; phones cut it near ${MOBILE_TITLE_LIMIT}. Put the key words first or shorten it.`,
    });
  }
  const thumb = thumbnailText.trim();
  if (thumb) {
    const sharedNumbers = extractBigNumbers(cleanTitle).map(numberKey).filter((n) => extractBigNumbers(thumb).map(numberKey).includes(n));
    const titleBare = (cleanTitle.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,]/g, ''));
    const thumbBare = (thumb.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,]/g, ''));
    const sameDigits = titleBare.filter((n) => thumbBare.includes(n));
    if (sharedNumbers.length > 0 || sameDigits.length > 0) {
      issues.push({
        id: 'packaging-number-repeat',
        severity: 'warn',
        category: 'packaging',
        message: 'Title and thumbnail show the same number. Use the thumbnail for a different hook so they add up instead of repeating.',
      });
    }
    const titleWords = significantWords(cleanTitle);
    const sharedWords = [...significantWords(thumb)].filter((w) => titleWords.has(w));
    if (sharedWords.length > 0) {
      issues.push({
        id: 'packaging-word-repeat',
        severity: 'info',
        category: 'packaging',
        message: `Thumbnail repeats title word${sharedWords.length > 1 ? 's' : ''}: ${sharedWords.slice(0, 3).join(', ')}.`,
      });
    }
    if (wordCount(thumb) > 3) {
      issues.push({
        id: 'thumbnail-words',
        severity: 'warn',
        category: 'packaging',
        message: `Thumbnail text has ${wordCount(thumb)} words. One or two bold words read best on a phone.`,
      });
    }
  }
  return issues;
}

export function runPreExportQa(input: QaInput): QaReport {
  const issues: QaIssue[] = [];
  const numbersToVerify: QaReport['numbersToVerify'] = [];
  const { scenes } = input;

  scenes.forEach((scene, i) => {
    const spoken = scene.narration || '';
    const shown = scene.subtitleText || '';
    const n = i + 1;

    if (input.hasVoice && spoken.trim() && !input.hasVoice(scene.id)) {
      issues.push({ id: `no-voice-${i}`, severity: 'block', category: 'audio', sceneIndex: i, message: `Scene ${n} has no voiceover.` });
    }
    if ((scene.visualType === 'cinematic') && !scene.selectedPhotoUrl) {
      issues.push({ id: `no-photo-${i}`, severity: 'block', category: 'photos', sceneIndex: i, message: `Scene ${n} is a photo scene but has no photo selected.` });
    }
    if (LEAKED_TAG.test(spoken) || LEAKED_TAG.test(shown)) {
      issues.push({ id: `leak-${i}`, severity: 'block', category: 'script', sceneIndex: i, message: `Scene ${n} contains a script tag or placeholder text that would be spoken or shown (for example [SFX], Source:, undefined).` });
    }

    for (const num of extractBigNumbers(spoken)) {
      numbersToVerify.push({ sceneIndex: i, text: num });
    }
    const dup = repeatedNumberInScene(spoken);
    if (dup) {
      issues.push({ id: `dup-number-${i}`, severity: 'warn', category: 'numbers', sceneIndex: i, message: `Scene ${n} says "${dup}" more than once. Listen for a doubled number.` });
    }
    const repeated = repeatedAdjacentWords(spoken);
    if (repeated) {
      issues.push({ id: `repeat-${i}`, severity: 'warn', category: 'script', sceneIndex: i, message: `Scene ${n} repeats "${repeated}" back to back.` });
    }
    if (wordCount(spoken) > MAX_WORDS_PER_LINE * 2) {
      issues.push({ id: `long-${i}`, severity: 'info', category: 'script', sceneIndex: i, message: `Scene ${n} has ${wordCount(spoken)} words. Consider splitting it.` });
    }
    if (i > 0) {
      const boundary = numberRepeatedAcrossBoundary(scenes[i - 1].narration || '', spoken);
      if (boundary) {
        issues.push({ id: `boundary-${i}`, severity: 'warn', category: 'numbers', sceneIndex: i, message: `"${boundary}" is spoken at the end of scene ${i} and again at the start of scene ${n}.` });
      }
    }
  });

  // Same photo in several scenes
  const byPhoto = new Map<string, number[]>();
  scenes.forEach((s, i) => {
    if (s.selectedPhotoUrl && s.visualType === 'cinematic') {
      byPhoto.set(s.selectedPhotoUrl, [...(byPhoto.get(s.selectedPhotoUrl) ?? []), i]);
    }
  });
  for (const [, idxs] of byPhoto) {
    if (idxs.length > 1) {
      issues.push({
        id: `dup-photo-${idxs[0]}`,
        severity: 'info',
        category: 'photos',
        sceneIndex: idxs[1],
        message: `Scenes ${idxs.map((x) => x + 1).join(', ')} use the same photo.`,
      });
    }
  }

  // First seconds
  if (scenes.length > 0) {
    const first = scenes[0];
    if (first.visualType === 'stickman' || (first.visualType === 'cinematic' && !first.selectedPhotoUrl)) {
      issues.push({ id: 'intro-visual', severity: 'warn', category: 'intro', sceneIndex: 0, message: 'Scene 1 should open on a real documentary photo, not a stickman or empty frame.' });
    }
    const opening = scenes.slice(0, 3).map((s) => s.narration || '').join(' ');
    const hook = checkHook(opening);
    if (hook.findings.some((f) => f.severity === 'bad')) {
      issues.push({ id: 'intro-greeting', severity: 'warn', category: 'intro', sceneIndex: 0, message: 'The opening starts with a greeting or filler ("Namaskar", "Aaj ke video mein"). Start with the biggest fact instead.' });
    }
  }

  issues.push(...checkPackaging(input.title || '', input.thumbnailText));

  const blockers = issues.filter((i) => i.severity === 'block').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  return { issues, blockers, warnings, numbersToVerify };
}
