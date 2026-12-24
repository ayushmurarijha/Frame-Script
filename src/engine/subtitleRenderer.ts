import type { SubtitleSettings, WordTiming } from '../types/video';
import { computeFallbackWordTimings } from './subtitleSync';
import {
  balanceSubtitleLines,
  matchPopupEmojiForWord,
  parseWordColorOverride,
  resolveSubtitleFontStack,
} from '../utils/subtitleIntelligence';

interface SubtitleCue {
  words: WordTiming[];
  startSec: number;
  endSec: number;
}

export function buildTimedSubtitleCues(
  timings: WordTiming[],
  wordsPerCue: number,
): SubtitleCue[] {
  if (timings.length === 0) return [];

  const maxPerCue = Math.max(2, wordsPerCue);
  const cues: SubtitleCue[] = [];
  let bucket: WordTiming[] = [];

  for (let i = 0; i < timings.length; i++) {
    const item = timings[i];
    bucket.push(item);

    const endsSentence = /[.!?।]["'”’)]*$/.test(item.word.trim());
    const nextItem = timings[i + 1];
    const hasLongGapAfter = nextItem ? nextItem.startSec - item.endSec >= 0.24 : false;

    const shouldBreak =
      bucket.length >= maxPerCue ||
      (endsSentence && bucket.length >= Math.min(2, maxPerCue)) ||
      (hasLongGapAfter && bucket.length >= Math.max(2, Math.floor(maxPerCue * 0.6)));

    if (shouldBreak) {
      cues.push({
        words: bucket,
        startSec: bucket[0].startSec,
        endSec: bucket[bucket.length - 1].endSec,
      });
      bucket = [];
    }
  }

  if (bucket.length > 0) {
    cues.push({
      words: bucket,
      startSec: bucket[0].startSec,
      endSec: bucket[bucket.length - 1].endSec,
    });
  }

  return cues;
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

const KEY_NUMBER_RE = /(?:[$₹€£]\s*\d|\d[\d,.]*\s*(?:%|x|b|m|k|cr|crore|lakh|billion|million)\b|\b\d[\d,.]*\b)/i;

export function renderSubtitles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  localTimeSec: number,
  sceneDurationSec: number,
  settings: SubtitleSettings,
  isLightBackdrop: boolean,
  wordTimings?: WordTiming[],
  inEndScreenZone = false,
) {
  if (settings.preset === 'off' || !text.trim()) return;

  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return;

  // Use exact audio-locked wordTimings when available and word count matches; otherwise compute syllable fallback
  const resolvedTimings =
    wordTimings && wordTimings.length === rawWords.length
      ? wordTimings.map((t, idx) => ({ ...t, word: rawWords[idx] }))
      : computeFallbackWordTimings(text, sceneDurationSec);

  const cues = buildTimedSubtitleCues(resolvedTimings, settings.wordsPerCue);
  if (cues.length === 0) return;

  const offsetSec = (settings.syncOffsetMs ?? 0) / 1000;
  const effectiveTime = Math.max(0, localTimeSec + offsetSec);

  // Pick the cue currently being spoken (switch 35ms before next cue's first word speaks)
  let activeCue = cues[0];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const nextCue = cues[i + 1];
    const cueEndBoundary = nextCue
      ? Math.max(cue.startSec, nextCue.startSec - 0.035)
      : Infinity;
    if (effectiveTime <= cueEndBoundary) {
      activeCue = cue;
      break;
    }
    activeCue = cue;
  }

  // Pick active word inside the cue so next word always ignites immediately at startSec - 0.012
  let activeWordIdx = -1;
  for (let i = 0; i < activeCue.words.length; i++) {
    const w = activeCue.words[i];
    const nextW = activeCue.words[i + 1];
    const wordEnd = nextW ? nextW.startSec - 0.012 : w.endSec + 0.14;
    if (effectiveTime >= w.startSec - 0.012 && effectiveTime < wordEnd) {
      activeWordIdx = i;
      break;
    }
  }
  if (activeWordIdx === -1 && effectiveTime >= activeCue.startSec) {
    // Hold last spoken word during a brief pause at the end of the cue
    activeWordIdx = activeCue.words.length - 1;
  }

  const baseDim = Math.min(width, height);
  const resScale = Math.max(0.5, baseDim / 720);
  const isVertical = height > width;
  const sizeMul = settings.size === 'small' ? 0.044 : settings.size === 'large' ? 0.068 : 0.055;
  let fontSize = Math.round(Math.max(20 * resScale, baseDim * sizeMul));

  const fontWeight =
    settings.preset === 'creator-pop'
      ? 700
      : settings.preset === 'cinema-classic'
        ? 500
        : 600;
  const fontFamily = settings.fontFamily
    ? resolveSubtitleFontStack(settings.fontFamily, text)
    : resolveSubtitleFontStack(undefined, text);

  ctx.save();
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'middle';

  const maxLineWidth = isVertical ? width * 0.80 : width * 0.84;
  const displayWords = activeCue.words.map((w, idx) => {
    const parsedColor = parseWordColorOverride(w.word);
    return {
      ...w,
      label: settings.uppercase ? parsedColor.text.toUpperCase() : parsedColor.text,
      overrideColor: parsedColor.color,
      isActive: idx === activeWordIdx,
    };
  });

  // Auto-downscale fontSize if any single word exceeds maxLineWidth so long terms never clip off-screen
  const longestWordW = Math.max(
    0,
    ...displayWords.map((w) => ctx.measureText(w.label).width),
  );
  if (longestWordW > maxLineWidth && longestWordW > 0) {
    fontSize = Math.max(16 * resScale, Math.floor(fontSize * (maxLineWidth / longestWordW) * 0.94));
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  }

  // Wrap active cue into 1-2 balanced lines
  const lines: Array<typeof displayWords> = [];
  let currentLine: typeof displayWords = [];
  let currentWidth = 0;
  // creator-pop draws a thick outline and scales the active word, which visually eats the gap
  // between words at low resolutions, so it gets a wider space.
  const spaceW = ctx.measureText(' ').width + (settings.preset === 'creator-pop' ? fontSize * 0.16 : 0);

  for (const w of displayWords) {
    const ww = ctx.measureText(w.label).width;
    if (currentLine.length > 0 && currentWidth + spaceW + ww > maxLineWidth) {
      lines.push(currentLine);
      currentLine = [w];
      currentWidth = ww;
    } else {
      currentWidth += (currentLine.length > 0 ? spaceW : 0) + ww;
      currentLine.push(w);
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);
  const balancedLines = balanceSubtitleLines(lines);
  lines.length = 0;
  lines.push(...balancedLines);

  const lineHeight = fontSize * 1.32;
  const totalBlockH = lines.length * lineHeight;

  // Enforce YouTube Shorts / Reels safe zone on 9:16 and YouTube end-screen safe zone in final 15s
  let anchorY = isVertical ? height * 0.77 : height * 0.86;
  if (settings.position === 'top') anchorY = isVertical ? height * 0.16 : height * 0.14;
  else if (settings.position === 'middle') anchorY = height * 0.5;
  else if (inEndScreenZone) anchorY = isVertical ? height * 0.68 : height * 0.72;

  const startY = anchorY - totalBlockH / 2 + lineHeight / 2;

  // Compute max line width for broadcast box
  const lineWidths = lines.map(
    (ln) => ln.reduce((sum, w) => sum + ctx.measureText(w.label).width, 0) + Math.max(0, ln.length - 1) * spaceW,
  );
  const widest = Math.max(...lineWidths, 80);

  if (settings.preset === 'broadcast-box') {
    const padX = fontSize * 0.7;
    const padY = fontSize * 0.38;
    const bx = width / 2 - widest / 2 - padX;
    const by = startY - lineHeight / 2 - padY;
    const bw = widest + padX * 2;
    const bh = totalBlockH + padY * 2;
    ctx.save();
    if (settings.frostedGlass) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 18 * resScale;
      drawRoundedBox(ctx, bx, by, bw, bh, 12 * resScale);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = Math.max(1, resScale);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(11, 13, 18, 0.84)';
      drawRoundedBox(ctx, bx, by, bw, bh, 10 * resScale);
      ctx.fill();
    }
    ctx.restore();
  }

  // Render each line word by word so active word highlight is pixel-accurate
  lines.forEach((ln, lineIdx) => {
    const lw = lineWidths[lineIdx];
    let x = width / 2 - lw / 2;
    const y = startY + lineIdx * lineHeight;

    ln.forEach((word, wIdx) => {
      const wordW = ctx.measureText(word.label).width;
      const isActiveHighlight = settings.highlightActiveWord && word.isActive;
      const isKeyNumber = KEY_NUMBER_RE.test(word.label);
      const highlight = isActiveHighlight || isKeyNumber || Boolean(word.overrideColor);
      const activeFillColor = word.overrideColor || settings.accentColor;

      // Optional crisp Emoji Pop-Up above active key words in 9:16 Shorts mode
      if (settings.emojiPopups && isVertical && word.isActive) {
        const popEmoji = matchPopupEmojiForWord(word.label);
        if (popEmoji) {
          ctx.save();
          ctx.font = `${Math.round(fontSize * 1.15)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(popEmoji, x + wordW / 2, y - fontSize * 1.15);
          ctx.restore();
        }
      }

      if (settings.preset === 'creator-pop') {
        ctx.save();
        if (isActiveHighlight) {
          // Subtle pill highlight behind active word or vibrant accent fill
          ctx.translate(x + wordW / 2, y);
          ctx.scale(1.07, 1.07);
          ctx.translate(-(x + wordW / 2), -y);
        }
        ctx.lineWidth = Math.max(4 * resScale, fontSize * 0.13);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 12 * resScale;
        ctx.shadowOffsetY = 3 * resScale;
        ctx.strokeText(word.label, x, y);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = highlight ? activeFillColor : '#FFFFFF';
        ctx.fillText(word.label, x, y);
        ctx.restore();
      } else if (settings.preset === 'broadcast-box') {
        ctx.fillStyle = highlight ? activeFillColor : '#F8FAFC';
        ctx.fillText(word.label, x, y);
      } else if (settings.preset === 'cinema-classic') {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 14 * resScale;
        ctx.shadowOffsetY = 2 * resScale;
        ctx.fillStyle = highlight ? activeFillColor : '#FBF9F5';
        ctx.fillText(word.label, x, y);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else if (settings.preset === 'minimal-ink') {
        if (isLightBackdrop) {
          ctx.fillStyle = highlight ? activeFillColor : '#15171C';
          ctx.fillText(word.label, x, y);
        } else {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
          ctx.shadowBlur = 10 * resScale;
          ctx.fillStyle = highlight ? activeFillColor : '#F4F6F8';
          ctx.fillText(word.label, x, y);
          ctx.shadowBlur = 0;
        }
      }

      x += wordW + (wIdx < ln.length - 1 ? spaceW : 0);
    });
  });

  ctx.restore();
}
