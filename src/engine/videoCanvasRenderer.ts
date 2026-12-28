import { getExportDimensions } from '../utils/exportQuality';
import type {
  AspectRatio,
  CameraMotion,
  CinematicMood,
  ExportResolution,
  NarratorAvatarSettings,
  SceneItem,
  SceneTransition,
  SubtitleSettings,
} from '../types/video';
import {
  drawCinematicCallout,
  drawSourceChip,
  drawCinematicFallbackStage,
  drawCinematicPostProcess,
  drawEditorialNameplate,
  getCachedBlurredBackdrop,
} from './cinematicEffects';
import { renderNarratorAvatar, sampleNarratorVoiceEnvelope } from './narratorAvatarRenderer';
import {
  computeCalloutTriggerTime,
  computeSpeechSyncedProgress,
  computeSpeechWindowBounds,
} from './speechMotionSync';
import { getStickmanPalette, renderStickmanPanel } from './stickmanRenderer';
import { renderStoryMotionScene } from './storyMotionRenderer';
import { renderSubtitles } from './subtitleRenderer';
import {
  extractDominantAccentColor,
  getLogoWithoutWhiteBox,
  getSmartFaceFocalPoint,
} from '../utils/visualIntelligence';
import { applyEasingPreset, type EasingPresetId } from './keyframeEasing';
import { buildCanvas2dFallbackFilter, getColorGradePreset } from './webglColorGrading';
import { resolveFirstAppearanceLowerThird } from '../utils/motionTemplatesData';
import { getCustomSceneTemplate } from './templatePluginLoader';
import { renderSubtitleSafeMarginGrid } from '../utils/subtitleTypographyV2';
import {
  renderGlitchRgbTransition,
  renderMotionGraphicsV2Template,
  renderPersistentWatermark,
  renderStockTickerOverlay,
} from './motionGraphicsV2';

// Offscreen looping muted <video> cache for Stock Video B-Roll playback on canvas
const videoElementCache = new Map<string, HTMLVideoElement>();

function getOrLoadVideoElement(url: string): HTMLVideoElement | null {
  if (typeof document === 'undefined' || !url) return null;
  let vid = videoElementCache.get(url);
  if (!vid) {
    vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.src = url;
    void vid.play().catch(() => {});
    videoElementCache.set(url, vid);
  } else if (vid.paused && vid.readyState >= 2) {
    void vid.play().catch(() => {});
  }
  return vid.readyState >= 2 && vid.videoWidth > 0 ? vid : null;
}

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  resolution: ExportResolution = '720p',
): { width: number; height: number } {
  return getExportDimensions(aspectRatio, resolution);
}

function getCameraTransform(
  motion: CameraMotion,
  progress: number,
  easing?: EasingPresetId,
): { scale: number; tx: number; ty: number } {
  const clamped = Math.max(0, Math.min(1, progress));
  // Smooth cinematic easing blended with subtle continuous drift (never abrupt or robotic)
  const smooth = 0.5 - 0.5 * Math.cos(clamped * Math.PI);
  // A chosen easing preset (cubic-bezier) overrides the default blend of linear drift and cosine.
  const ease = easing && easing !== 'linear' ? applyEasingPreset(clamped, easing) : easing === 'linear' ? clamped : clamped * 0.45 + smooth * 0.55;

  switch (motion) {
    case 'zoom-in':
      return { scale: 1.02 + ease * 0.13, tx: 0, ty: 0 };
    case 'zoom-out':
      return { scale: 1.15 - ease * 0.13, tx: 0, ty: 0 };
    case 'pan-left':
      return { scale: 1.12, tx: (0.5 - ease) * 0.065, ty: 0 };
    case 'pan-right':
      return { scale: 1.12, tx: (ease - 0.5) * 0.065, ty: 0 };
    case 'ken-burns':
      return {
        scale: 1.04 + ease * 0.11,
        tx: (ease - 0.5) * 0.045,
        ty: (0.5 - ease) * 0.025,
      };
    case 'static':
    default:
      return { scale: 1.02, tx: 0, ty: 0 };
  }
}

function drawRoundedRectPath(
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

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getResScale(ctx: CanvasRenderingContext2D, fallbackW: number, fallbackH: number): number {
  const cw = ctx.canvas?.width || fallbackW;
  const ch = ctx.canvas?.height || fallbackH;
  return Math.max(0.5, Math.min(cw, ch) / 720);
}

/**
 * Draws an image with guaranteed edge-to-edge coverage (ZERO black seam glitches on any pan/zoom)
 * and face-safe vertical focal bias for portraits or balanced horizon bias for wide B-roll.
 */
function drawSeamlessCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  cam: { scale: number; tx: number; ty: number },
  focalBiasY: number,
) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Guarantee enough zoom headroom so tx/ty panning NEVER exposes a black border at any edge
  const minSafeScale = 1.0 + 2 * Math.max(Math.abs(cam.tx), Math.abs(cam.ty)) + 0.02;
  const effScale = Math.max(cam.scale, minSafeScale);
  const coverScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * effScale;

  const dw = img.naturalWidth * coverScale;
  const dh = img.naturalHeight * coverScale;

  const rawDx = x + (w - dw) * 0.5 + cam.tx * w;
  const rawDy = y + (h - dh) * focalBiasY + cam.ty * h;

  const dx = clamp(rawDx, x + w - dw, x);
  const dy = clamp(rawDy, y + h - dh, y);

  ctx.drawImage(img, dx, dy, dw, dh);
}

/** Runs `draw` with the scene's colour grade applied as a canvas filter (no-op without a grade). */
function withColorGrade(ctx: CanvasRenderingContext2D, scene: SceneItem, draw: () => void) {
  const grade = scene.colorGrade;
  if (!grade || grade === 'none') {
    draw();
    return;
  }
  const previous = ctx.filter;
  ctx.filter = buildCanvas2dFallbackFilter(getColorGradePreset(grade));
  try {
    draw();
  } finally {
    ctx.filter = previous || 'none';
  }
}

function drawPhotoPanel(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  img: HTMLImageElement | null,
  scene: SceneItem,
  progress: number,
  localTime: number,
  mode: 'celebrity' | 'cinematic',
  options?: { showNameplate?: boolean; showCallout?: boolean },
) {
  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const mood: CinematicMood = scene.cinematicMood || (mode === 'cinematic' ? 'teal-amber' : 'golden-epic');
  const smartFocal = img ? getSmartFaceFocalPoint(img, mode) : { x: 0.5, y: mode === 'celebrity' ? 0.24 : 0.44, hasFace: false };
  const focalBiasY = smartFocal.y;
  const isLocalEntityLogo = Boolean(scene.selectedPhotoUrl && scene.selectedPhotoUrl.includes('/assets/entities/'));
  const cleanedLogo = img && isLocalEntityLogo ? getLogoWithoutWhiteBox(img) : null;
  const photoAccent = extractDominantAccentColor(img);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Studio dark foundation
  ctx.fillStyle = '#090C11';
  ctx.fillRect(x, y, w, h);

  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = w / h;
    const cam = getCameraTransform(scene.cameraMotion, progress, scene.cameraEasing);

    // Evaluate upscaling threshold in canonical 720p reference dimensions so 1080p export
    // never flips a full-bleed preview photo into a framed inset card.
    const refW = w / resScale;
    const refH = h / resScale;
    const isVerticalInLandscape = imgRatio < 0.95 && boxRatio > 1.25;
    const severeMismatch =
      isVerticalInLandscape ||
      (mode === 'celebrity'
        ? imgRatio / boxRatio < 0.65 || imgRatio / boxRatio > 1.8
        : imgRatio / boxRatio < 0.52 || imgRatio / boxRatio > 2.15);
    const wouldBlurFullBleed =
      Math.max(refW / img.naturalWidth, refH / img.naturalHeight) > 1.52;

    if (severeMismatch || wouldBlurFullBleed) {
      // Cached pre-blurred ambient backdrop (zero 60fps ctx.filter lag!)
      const blurred = getCachedBlurredBackdrop(img);
      if (blurred) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const bgScale = Math.max(w / blurred.width, h / blurred.height) * 1.12;
        const bw = blurred.width * bgScale;
        const bh = blurred.height * bgScale;
        ctx.drawImage(blurred, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh);
      }

      // Framed crisp portrait/shot in center scaled identically across 720p preview & 1080p export
      const pad = Math.min(w, h) * 0.08;
      const availW = w - pad * 2;
      const availH = h - pad * 2;
      const maxScaleForBox = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      const minScaleForPresence = Math.min(
        maxScaleForBox,
        Math.max((w * 0.38) / img.naturalWidth, (h * 0.56) / img.naturalHeight),
      );
      const cardScale = Math.min(
        maxScaleForBox,
        Math.max(minScaleForPresence, Math.min(1.25 * resScale, maxScaleForBox)),
      );
      const fw = img.naturalWidth * cardScale;
      const fh = img.naturalHeight * cardScale;
      const fx = x + (w - fw) / 2;
      const fy = y + (h - fh) / 2 - h * 0.025;
      const cornerR = 12 * resScale;

      // Soft cinema drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 36 * resScale;
      ctx.shadowOffsetY = 14 * resScale;
      drawRoundedRectPath(ctx, fx, fy, fw, fh, cornerR);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, fx, fy, fw, fh, cornerR);
      ctx.clip();
      withColorGrade(ctx, scene, () => drawSeamlessCoverImage(ctx, img, fx, fy, fw, fh, cam, focalBiasY));
      ctx.restore();

      if (cleanedLogo) {
        ctx.drawImage(cleanedLogo, fx, fy, fw, fh);
      }
      ctx.strokeStyle = photoAccent ? `${photoAccent}88` : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5 * resScale;
      drawRoundedRectPath(ctx, fx, fy, fw, fh, cornerR);
      ctx.stroke();
    } else {
      withColorGrade(ctx, scene, () => drawSeamlessCoverImage(ctx, img, x, y, w, h, cam, focalBiasY));
    }

    // Apply filmic color grading, volumetric light leak, subtle dust/bokeh, vignette & bottom scrim
    drawCinematicPostProcess(ctx, rect, mood, localTime, {
      intensity: mode === 'cinematic' ? 1.0 : 0.82,
    });
  } else {
    // Rich animated cinematic documentary stage (never a dull grey circle placeholder!)
    const subject =
      scene.photoCaption ||
      scene.celebrityName ||
      scene.brollQuery ||
      scene.stickman?.label ||
      '';
    drawCinematicFallbackStage(ctx, rect, subject, mood, localTime);
    drawCinematicPostProcess(ctx, rect, mood, localTime, { intensity: 0.9 });
  }

  // Animated editorial documentary nameplate in upper-left safe zone
  if (options?.showNameplate !== false) {
    const caption = (scene.photoCaption || scene.celebrityName || '').trim();
    if (caption) {
      drawEditorialNameplate(ctx, rect, caption, localTime, mood, false);
    }
  }

  // Animated kinetic documentary stat / milestone callout in upper-right safe zone
  if (options?.showCallout !== false && scene.calloutStat) {
    drawCinematicCallout(
      ctx,
      rect,
      scene.calloutStat,
      localTime,
      mood,
      false,
      computeCalloutTriggerTime(scene.calloutStat, scene),
    );
  }

  ctx.restore();
}

function drawStatCardPanel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  img: HTMLImageElement | null,
  progress: number,
  localTime: number,
) {
  const mood: CinematicMood = scene.cinematicMood || 'golden-epic';
  const rect = { x: 0, y: 0, w: width, h: height };
  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const resScale = getResScale(ctx, width, height);

  ctx.save();
  // Rich moody foundation with optional subtle background photo wash
  ctx.fillStyle = '#0A0D12';
  ctx.fillRect(0, 0, width, height);

  if (img && img.complete && img.naturalWidth > 0) {
    const blurred = getCachedBlurredBackdrop(img);
    if (blurred) {
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const cam = getCameraTransform(scene.cameraMotion || 'zoom-in', progress, scene.cameraEasing);
      const minSafeScale = 1.0 + 2 * Math.max(Math.abs(cam.tx), Math.abs(cam.ty)) + 0.04;
      const effScale = Math.max(cam.scale, minSafeScale);
      const bgScale = Math.max(width / blurred.width, height / blurred.height) * effScale;
      const bw = blurred.width * bgScale;
      const bh = blurred.height * bgScale;
      const dx = clamp((width - bw) * 0.5 + cam.tx * width, width - bw, 0);
      const dy = clamp((height - bh) * 0.45 + cam.ty * height, height - bh, 0);
      ctx.drawImage(blurred, dx, dy, bw, bh);
      ctx.restore();
    }
  } else {
    drawCinematicFallbackStage(
      ctx,
      rect,
      scene.storyMotion?.headline || scene.photoCaption || scene.calloutStat || '',
      mood,
      localTime,
    );
  }

  // Dark editorial vignette overlay so stat card typography stays razor sharp
  const scrim = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    minDim * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78,
  );
  scrim.addColorStop(0, 'rgba(11, 14, 20, 0.56)');
  scrim.addColorStop(1, 'rgba(7, 9, 13, 0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = Math.max(1, resScale);
  const step = Math.round(minDim * 0.085);
  for (let gx = step; gx < width; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = step; gy < height; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  const entrance = clamp(localTime / 0.42, 0, 1);
  const easeOut = 1 - Math.pow(1 - entrance, 3);
  const floatY = Math.sin(localTime * 1.4) * (minDim * 0.004);

  const cardW = isVertical ? width * 0.84 : Math.min(width * 0.74, height * 1.28);
  const cardH = isVertical ? height * 0.42 : height * 0.56;
  const cardX = (width - cardW) / 2;
  const cardY = (height - cardH) * (isVertical ? 0.36 : 0.43) + (1 - easeOut) * 26 * resScale + floatY;

  ctx.save();
  ctx.globalAlpha = easeOut;

  // Card shadow + glass backdrop
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 42 * resScale;
  ctx.shadowOffsetY = 18 * resScale;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, Math.round(minDim * 0.025));
  const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardGrad.addColorStop(0, 'rgba(21, 26, 35, 0.92)');
  cardGrad.addColorStop(1, 'rgba(13, 16, 23, 0.96)');
  ctx.fillStyle = cardGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = easeOut;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.38)';
  ctx.lineWidth = Math.max(1.5, minDim * 0.0025);
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, Math.round(minDim * 0.025));
  ctx.stroke();

  // Top amber accent bar inside card
  const barW = Math.min(cardW * 0.28, minDim * 0.18);
  const barH = Math.max(3, minDim * 0.0055);
  ctx.fillStyle = '#E85D2A';
  drawRoundedRectPath(ctx, cardX + (cardW - barW) / 2, cardY + cardH * 0.12, barW, barH, barH / 2);
  ctx.fill();

  // Extract main stat/quote & subtext cleanly
  const heroMetric = (
    scene.calloutStat ||
    scene.storyMotion?.metricEnd ||
    scene.storyMotion?.headline ||
    scene.photoCaption ||
    'KEY INSIGHT'
  ).trim();
  const secondaryLine = (
    scene.storyMotion?.headline && scene.storyMotion.headline !== heroMetric
      ? scene.storyMotion.headline
      : scene.photoCaption && scene.photoCaption !== heroMetric
        ? scene.photoCaption
        : scene.narration
  )
    .trim()
    .slice(0, 95);

  // Word-wrap hero text cleanly inside card width
  const padX = cardW * 0.09;
  const maxTextW = cardW - padX * 2;
  let heroSize = Math.round(minDim * (heroMetric.length > 18 ? 0.068 : 0.095));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const wrapLines = (text: string, font: string, maxW: number, maxLines: number): string[] => {
    ctx.font = font;
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxW || !cur) {
        cur = candidate;
      } else {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  };

  const heroStep = Math.max(2, Math.round(3 * resScale));
  while (heroSize > Math.round(minDim * 0.04)) {
    ctx.font = `800 ${heroSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
    const testLines = wrapLines(heroMetric, ctx.font, maxTextW, 2);
    const widest = Math.max(...testLines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxTextW) break;
    heroSize -= heroStep;
  }

  const heroFont = `800 ${heroSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
  const heroLines = wrapLines(heroMetric, heroFont, maxTextW, 2);
  ctx.font = heroFont;
  const heroLineHeight = heroSize * 1.15;
  const heroStartY = cardY + cardH * 0.39 - ((heroLines.length - 1) * heroLineHeight) / 2;

  // Count the hero number up from 0 over the first ~1.1s so the opening card is never a still frame.
  // Layout above is measured on the final text, so nothing jitters while the digits change.
  const countT = clamp(localTime / 1.1, 0, 1);
  const countEase = 1 - Math.pow(1 - countT, 3);
  const animateHeroLine = (line: string): string =>
    line.replace(/\d[\d,]*(?:\.\d+)?/, (token) => {
      if (/^(?:19|20)\d\d$/.test(token)) return token;
      const target = Number(token.replace(/,/g, ''));
      if (!Number.isFinite(target)) return token;
      const decimals = token.includes('.') ? token.split('.')[1].length : 0;
      const val = target * countEase;
      const text = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
      return token.includes(',') ? Number(text).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : text;
    });

  ctx.fillStyle = '#FBBF24';
  heroLines.forEach((line, idx) => {
    ctx.fillText(animateHeroLine(line), width / 2, heroStartY + idx * heroLineHeight);
  });

  // Supporting headline / context line
  if (secondaryLine) {
    const subSize = Math.round(minDim * 0.032);
    const subFont = `500 ${subSize}px "Inter", system-ui, sans-serif`;
    const subLines = wrapLines(secondaryLine, subFont, maxTextW, 2);
    ctx.font = subFont;
    ctx.fillStyle = '#E5E7EB';
    const subStartY = cardY + cardH * 0.7;
    subLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, subStartY + idx * (subSize * 1.32));
    });
  }

  // Animated progress underline sweep synced to scene duration
  const trackW = cardW * 0.42;
  const trackX = (width - trackW) / 2;
  const trackY = cardY + cardH * 0.88;
  const trackH = Math.max(3, Math.round(4 * resScale));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  drawRoundedRectPath(ctx, trackX, trackY, trackW, trackH, trackH / 2);
  ctx.fill();
  ctx.fillStyle = '#F59E0B';
  drawRoundedRectPath(
    ctx,
    trackX,
    trackY,
    Math.max(8 * resScale, trackW * clamp(progress, 0.04, 1)),
    trackH,
    trackH / 2,
  );
  ctx.fill();

  ctx.restore();
  drawCinematicPostProcess(ctx, rect, mood, localTime, { intensity: 0.72 });
  ctx.restore();
}

export function renderSceneVisualOnly(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
  voiceBuffer?: AudioBuffer,
  syncOffsetMs = 0,
) {
  renderSceneVisualBody(ctx, width, height, scene, localTime, imageCache, voiceBuffer, syncOffsetMs);
  // Credit chip sits on top of every scene type (photo, stat card, motion graphic, stickman).
  drawSourceChip(ctx, { x: 0, y: 0, w: width, h: height }, scene.source, localTime);
}

function renderSceneVisualBody(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
  voiceBuffer?: AudioBuffer,
  syncOffsetMs = 0,
) {
  // 1) Custom Template Plugin Hook (templates/ plugin loader)
  const customTplId = scene.storyMotion?.template;
  const customRenderer = getCustomSceneTemplate(customTplId);
  if (customRenderer) {
    customRenderer(ctx, width, height, scene, localTime, imageCache);
    return;
  }

  // 1b) Motion Graphics V2 Templates (Newspaper, Map, Timeline, Social, Share-Split, Split-Screen)
  if (renderMotionGraphicsV2Template(ctx, width, height, scene, localTime, imageCache)) {
    if (scene.tickerText) {
      renderStockTickerOverlay(ctx, width, height, scene.tickerText, localTime);
    }
    if (scene.transition === 'glitch-rgb') {
      renderGlitchRgbTransition(ctx, width, height, localTime);
    }
    return;
  }

  // 2) Looping Muted Stock Video B-Roll Playback on Canvas
  if (scene.videoUrl && (scene.visualType === 'cinematic' || scene.visualType === 'celebrity')) {
    const vid = getOrLoadVideoElement(scene.videoUrl);
    if (vid) {
      const boxRatio = width / Math.max(1, height);
      const vidRatio = vid.videoWidth / Math.max(1, vid.videoHeight);
      let dw = width;
      let dh = height;
      if (vidRatio > boxRatio) {
        dw = height * vidRatio;
      } else {
        dh = width / vidRatio;
      }
      ctx.save();
      ctx.drawImage(vid, (width - dw) / 2, (height - dh) / 2, dw, dh);
      const scrim = ctx.createLinearGradient(0, height * 0.55, 0, height);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }
  }
  const duration = Math.max(0.5, scene.duration);
  const speechProgress = computeSpeechSyncedProgress(scene, localTime, duration);
  const { firstVoicedSec } = computeSpeechWindowBounds(scene, duration);
  const cameraProgress = clamp(localTime / duration, 0, 1);
  const img = scene.selectedPhotoUrl ? imageCache.get(scene.selectedPhotoUrl) ?? null : null;
  const mood: CinematicMood = scene.cinematicMood || 'teal-amber';
  const calloutTriggerSec = scene.calloutStat
    ? computeCalloutTriggerTime(scene.calloutStat, scene)
    : firstVoicedSec;

  if (scene.visualType === 'stat-card') {
    drawStatCardPanel(ctx, width, height, scene, img, speechProgress, localTime);
  } else if (scene.visualType === 'ai-art') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, cameraProgress, localTime, 'cinematic');
  } else if (scene.visualType === 'motion-story') {
    renderStoryMotionScene(ctx, width, height, scene, speechProgress, localTime, imageCache);
    drawCinematicPostProcess(ctx, { x: 0, y: 0, w: width, h: height }, mood, localTime, {
      intensity: 0.68,
    });
  } else if (scene.visualType === 'cinematic') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, cameraProgress, localTime, 'cinematic');
  } else if (scene.visualType === 'celebrity') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, cameraProgress, localTime, 'celebrity');
  } else if (scene.visualType === 'stickman') {
    const pal = getStickmanPalette(scene.bgTheme);
    const voiceEnv = sampleNarratorVoiceEnvelope(voiceBuffer, localTime, scene, syncOffsetMs);
    renderStickmanPanel(
      ctx,
      { x: 0, y: 0, w: width, h: height },
      scene.stickman,
      scene.bgTheme,
      localTime,
      {
        voiceEnergy: voiceEnv.energy,
        isSpeaking: voiceEnv.isSpeaking,
        speechProgress,
        firstVoicedSec,
      },
    );
    drawCinematicPostProcess(ctx, { x: 0, y: 0, w: width, h: height }, mood, localTime, {
      isLightScene: pal.isLight,
      intensity: pal.isLight ? 0.55 : 0.72,
    });
    if (scene.calloutStat) {
      drawCinematicCallout(
        ctx,
        { x: 0, y: 0, w: width, h: height },
        scene.calloutStat,
        localTime,
        mood,
        pal.isLight,
        calloutTriggerSec,
      );
    }
  } else {
    // Split composition: cinematic portrait/B-roll + audio-synced stickman commentator
    const isVertical = height > width;
    const pal = getStickmanPalette(scene.bgTheme);
    const voiceEnv = sampleNarratorVoiceEnvelope(voiceBuffer, localTime, scene, syncOffsetMs);

    if (isVertical) {
      const topH = Math.round(height * 0.52);
      drawPhotoPanel(
        ctx,
        { x: 0, y: 0, w: width, h: topH },
        img,
        scene,
        cameraProgress,
        localTime,
        'celebrity',
        { showCallout: true },
      );
      renderStickmanPanel(
        ctx,
        { x: 0, y: topH, w: width, h: height - topH },
        scene.stickman,
        scene.bgTheme,
        localTime,
        {
          hideLabel: true,
          voiceEnergy: voiceEnv.energy,
          isSpeaking: voiceEnv.isSpeaking,
          speechProgress,
          firstVoicedSec,
        },
      );
      // Sleek luminous cinema divider seam
      const resScale = getResScale(ctx, width, height);
      const divHalf = 14 * resScale;
      const divGrad = ctx.createLinearGradient(0, topH - divHalf, 0, topH + divHalf);
      divGrad.addColorStop(0, 'rgba(0,0,0,0)');
      divGrad.addColorStop(0.5, 'rgba(0,0,0,0.65)');
      divGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = divGrad;
      ctx.fillRect(0, topH - divHalf, width, divHalf * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, topH - resScale, width, 2 * resScale);
    } else {
      const leftW = Math.round(width * 0.54);
      drawPhotoPanel(
        ctx,
        { x: 0, y: 0, w: leftW, h: height },
        img,
        scene,
        cameraProgress,
        localTime,
        'celebrity',
        { showCallout: false },
      );
      renderStickmanPanel(
        ctx,
        { x: leftW, y: 0, w: width - leftW, h: height },
        scene.stickman,
        scene.bgTheme,
        localTime,
        {
          facing: -1,
          hideLabel: true,
          voiceEnergy: voiceEnv.energy,
          isSpeaking: voiceEnv.isSpeaking,
          speechProgress,
          firstVoicedSec,
        },
      );
      drawCinematicPostProcess(
        ctx,
        { x: leftW, y: 0, w: width - leftW, h: height },
        mood,
        localTime,
        { isLightScene: pal.isLight, intensity: pal.isLight ? 0.45 : 0.65 },
      );

      // Soft split seam shadow + crisp divider scaled to export resolution
      const resScale = getResScale(ctx, width, height);
      const seamHalf = 18 * resScale;
      const seamShadow = ctx.createLinearGradient(leftW - seamHalf, 0, leftW + seamHalf, 0);
      seamShadow.addColorStop(0, 'rgba(0,0,0,0)');
      seamShadow.addColorStop(0.5, 'rgba(0,0,0,0.58)');
      seamShadow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = seamShadow;
      ctx.fillRect(leftW - seamHalf, 0, seamHalf * 2, height);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(leftW - resScale, 0, 2 * resScale, height);

      if (scene.calloutStat) {
        drawCinematicCallout(
          ctx,
          { x: 0, y: 0, w: width, h: height },
          scene.calloutStat,
          localTime,
          mood,
          pal.isLight,
          calloutTriggerSec,
        );
      }
    }
  }
}

// Reusable offscreen transition buffers (allocated once per dimension — zero per-frame GC, zero ghosting)
let prevBufferCanvas: HTMLCanvasElement | null = null;
let nextBufferCanvas: HTMLCanvasElement | null = null;

function ensureTransitionBuffers(
  width: number,
  height: number,
): { prevC: HTMLCanvasElement; nextC: HTMLCanvasElement } | null {
  if (typeof document === 'undefined') return null;
  if (!prevBufferCanvas) prevBufferCanvas = document.createElement('canvas');
  if (!nextBufferCanvas) nextBufferCanvas = document.createElement('canvas');

  if (prevBufferCanvas.width !== width || prevBufferCanvas.height !== height) {
    prevBufferCanvas.width = width;
    prevBufferCanvas.height = height;
  }
  if (nextBufferCanvas.width !== width || nextBufferCanvas.height !== height) {
    nextBufferCanvas.width = width;
    nextBufferCanvas.height = height;
  }
  return { prevC: prevBufferCanvas, nextC: nextBufferCanvas };
}

function compositeTransition(
  ctx: CanvasRenderingContext2D,
  prevC: HTMLCanvasElement,
  nextC: HTMLCanvasElement,
  width: number,
  height: number,
  t: number,
  transition: SceneTransition,
) {
  const resScale = getResScale(ctx, width, height);
  const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  switch (transition) {
    case 'zoom-cut': {
      // Previous zooms gently in & fades; next settles from 1.07 -> 1.0 with subtle cinema bloom
      ctx.save();
      const sPrev = 1 + ease * 0.08;
      ctx.translate(width / 2, height / 2);
      ctx.scale(sPrev, sPrev);
      ctx.drawImage(prevC, -width / 2, -height / 2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = ease;
      const sNext = 1.07 - ease * 0.07;
      ctx.translate(width / 2, height / 2);
      ctx.scale(sNext, sNext);
      ctx.drawImage(nextC, -width / 2, -height / 2);
      ctx.restore();

      // Subtle cinematic flash peak at mid-cut
      const flash = Math.sin(t * Math.PI) * 0.14;
      if (flash > 0.005) {
        ctx.fillStyle = `rgba(255, 245, 230, ${flash.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }

    case 'whip-pan': {
      // Smooth horizontal camera glide from right to left
      const shift = Math.round(width * ease);
      ctx.drawImage(prevC, -shift, 0);
      ctx.drawImage(nextC, width - shift, 0);
      // Soft motion seam blend
      const seamX = width - shift;
      const seamHalf = 24 * resScale;
      const seam = ctx.createLinearGradient(seamX - seamHalf, 0, seamX + seamHalf, 0);
      seam.addColorStop(0, 'rgba(0,0,0,0)');
      seam.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      seam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = seam;
      ctx.fillRect(seamX - seamHalf, 0, seamHalf * 2, height);
      break;
    }

    case 'film-dissolve': {
      // Warm optical dip-dissolve reminiscent of documentary celluloid splices
      ctx.drawImage(prevC, 0, 0);
      ctx.save();
      ctx.globalAlpha = ease;
      ctx.drawImage(nextC, 0, 0);
      ctx.restore();
      const bloom = Math.sin(t * Math.PI) * 0.24;
      if (bloom > 0.005) {
        const glow = ctx.createRadialGradient(
          width * 0.5,
          height * 0.5,
          width * 0.08,
          width * 0.5,
          height * 0.5,
          width * 0.72,
        );
        glow.addColorStop(0, `rgba(255, 212, 138, ${bloom.toFixed(3)})`);
        glow.addColorStop(1, `rgba(245, 158, 11, ${(bloom * 0.25).toFixed(3)})`);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      break;
    }

    case 'wipe-reveal': {
      // Diagonal cinema curtain reveal with subtle edge highlight
      ctx.drawImage(prevC, 0, 0);
      const skew = width * 0.14;
      const edgeX = -skew + (width + skew * 2) * ease;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(edgeX, 0);
      ctx.lineTo(edgeX - skew, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(nextC, 0, 0);
      ctx.restore();

      // Subtle glowing cut edge
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2 * resScale;
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX - skew, height);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'crossfade':
    default: {
      ctx.drawImage(prevC, 0, 0);
      ctx.save();
      ctx.globalAlpha = ease;
      ctx.drawImage(nextC, 0, 0);
      ctx.restore();
      break;
    }
  }
}

export function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scenes: SceneItem[],
  currentTime: number,
  subtitles: SubtitleSettings,
  imageCache: Map<string, HTMLImageElement>,
  narrator?: NarratorAvatarSettings,
  voiceBuffers?: Map<string, AudioBuffer>,
) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0B0E13';
  ctx.fillRect(0, 0, width, height);

  if (scenes.length === 0) {
    return;
  }

  // Locate active scene & local time (1e-4 epsilon prevents float accumulation picking previous scene on frame 0)
  let elapsed = 0;
  let activeIdx = scenes.length - 1;
  let localTime = 0;
  let activeDur = Math.max(0.5, scenes[activeIdx].duration);

  for (let i = 0; i < scenes.length; i++) {
    const dur = Math.max(0.5, scenes[i].duration);
    if (currentTime + 1e-4 < elapsed + dur || i === scenes.length - 1) {
      activeIdx = i;
      activeDur = dur;
      localTime = Math.max(0, Math.min(dur, currentTime - elapsed));
      break;
    }
    elapsed += dur;
  }

  const activeScene = scenes[activeIdx];
  const syncOffsetMs = subtitles.syncOffsetMs ?? 0;
  const activeVoiceBuffer = voiceBuffers?.get(activeScene.id);
  const transitionType: SceneTransition = activeScene.transition || 'crossfade';
  const prevBaseDur = transitionType === 'whip-pan' ? 0.22 : 0.26;
  const prevScene = activeIdx > 0 ? scenes[activeIdx - 1] : null;
  const cappedPrevDur = prevScene
    ? Math.min(prevBaseDur, Math.max(0.5, prevScene.duration) * 0.35, activeDur * 0.35)
    : 0;
  const halfPrev = cappedPrevDur * 0.5;

  const nextScene = activeIdx < scenes.length - 1 ? scenes[activeIdx + 1] : null;
  const nextType: SceneTransition = nextScene?.transition || 'crossfade';
  const nextBaseDur = nextType === 'whip-pan' ? 0.22 : 0.26;
  const cappedNextDur = nextScene
    ? Math.min(nextBaseDur, activeDur * 0.35, Math.max(0.5, nextScene.duration) * 0.35)
    : 0;
  const halfNext = cappedNextDur * 0.5;
  const remaining = activeDur - localTime;
  const totalDur = scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0);

  // Center scene transitions across inter-scene pauses so incoming visual is already dominant at word #1!
  if (prevScene && localTime < halfPrev) {
    const buffers = ensureTransitionBuffers(width, height);
    if (buffers) {
      const pCtx = buffers.prevC.getContext('2d');
      const nCtx = buffers.nextC.getContext('2d');
      if (pCtx && nCtx) {
        pCtx.clearRect(0, 0, width, height);
        nCtx.clearRect(0, 0, width, height);
        renderSceneVisualOnly(
          pCtx,
          width,
          height,
          prevScene,
          Math.max(0.5, prevScene.duration),
          imageCache,
          voiceBuffers?.get(prevScene.id),
          syncOffsetMs,
        );
        renderSceneVisualOnly(
          nCtx,
          width,
          height,
          activeScene,
          localTime,
          imageCache,
          activeVoiceBuffer,
          syncOffsetMs,
        );
        compositeTransition(
          ctx,
          buffers.prevC,
          buffers.nextC,
          width,
          height,
          clamp((halfPrev + localTime) / Math.max(0.08, cappedPrevDur), 0, 1),
          transitionType,
        );
      } else {
        renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache, activeVoiceBuffer, syncOffsetMs);
      }
    } else {
      renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache, activeVoiceBuffer, syncOffsetMs);
    }
  } else if (nextScene && remaining < halfNext) {
    const buffers = ensureTransitionBuffers(width, height);
    if (buffers) {
      const pCtx = buffers.prevC.getContext('2d');
      const nCtx = buffers.nextC.getContext('2d');
      if (pCtx && nCtx) {
        pCtx.clearRect(0, 0, width, height);
        nCtx.clearRect(0, 0, width, height);
        renderSceneVisualOnly(
          pCtx,
          width,
          height,
          activeScene,
          localTime,
          imageCache,
          activeVoiceBuffer,
          syncOffsetMs,
        );
        renderSceneVisualOnly(
          nCtx,
          width,
          height,
          nextScene,
          0,
          imageCache,
          voiceBuffers?.get(nextScene.id),
          syncOffsetMs,
        );
        compositeTransition(
          ctx,
          buffers.prevC,
          buffers.nextC,
          width,
          height,
          clamp((halfNext - remaining) / Math.max(0.08, cappedNextDur), 0, 1),
          nextType,
        );
      } else {
        renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache, activeVoiceBuffer, syncOffsetMs);
      }
    } else {
      renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache, activeVoiceBuffer, syncOffsetMs);
    }
  } else {
    renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache, activeVoiceBuffer, syncOffsetMs);
  }

  // Narrator avatar overlay (voice-reactive studio presenter)
  if (narrator?.enabled) {
    renderNarratorAvatar(ctx, width, height, narrator, {
      activeScene,
      localTime,
      globalTime: currentTime,
      subtitles,
      imageCache,
      voiceBuffer: voiceBuffers?.get(activeScene.id),
    });
  }

  // Subtitles overlay (locked to real speech word timestamps)
  const sceneDur = Math.max(0.5, activeScene.duration);
  const isLightBackdrop =
    activeScene.visualType === 'stickman' && getStickmanPalette(activeScene.bgTheme).isLight;

  renderSubtitles(
    ctx,
    width,
    height,
    activeScene.subtitleText || activeScene.narration,
    localTime,
    sceneDur,
    subtitles,
    isLightBackdrop,
    activeScene.wordTimings,
    totalDur > 25 && totalDur - currentTime <= 15,
  );

  // Auto 3-second Lower-Third Nameplate the first time a named person appears
  const lowerThird = resolveFirstAppearanceLowerThird(scenes, activeIdx);
  if (lowerThird && localTime >= 0.25 && localTime <= 3.45) {
    const ltIn = clamp((localTime - 0.25) / 0.28, 0, 1);
    const ltOut = localTime > 3.1 ? clamp((3.45 - localTime) / 0.35, 0, 1) : 1;
    const ltAlpha = Math.min(ltIn, ltOut);
    if (ltAlpha > 0.01) {
      ctx.save();
      const ltScale = Math.min(width, height) / 720;
      const padX = Math.round(28 * ltScale);
      const baseY = Math.round(height * 0.76);
      const nameSize = Math.round(20 * ltScale);
      const roleSize = Math.round(13 * ltScale);
      ctx.font = `700 ${nameSize}px "Bricolage Grotesque", sans-serif`;
      const nameW = ctx.measureText(lowerThird.name).width;
      ctx.font = `500 ${roleSize}px "Plus Jakarta Sans", sans-serif`;
      const roleW = ctx.measureText(lowerThird.role).width;
      const boxW = Math.max(nameW, roleW) + Math.round(34 * ltScale);
      const boxH = Math.round(52 * ltScale);
      const bx = padX - (1 - ltIn) * Math.round(24 * ltScale);

      ctx.globalAlpha = ltAlpha;
      ctx.fillStyle = 'rgba(10, 14, 20, 0.86)';
      drawRoundedRectPath(ctx, bx, baseY - boxH, boxW, boxH, Math.round(7 * ltScale));
      ctx.fill();
      ctx.fillStyle = subtitles.accentColor || '#F59E0B';
      ctx.fillRect(bx, baseY - boxH, Math.round(4 * ltScale), boxH);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${nameSize}px "Bricolage Grotesque", sans-serif`;
      ctx.fillText(lowerThird.name, bx + Math.round(14 * ltScale), baseY - boxH + Math.round(8 * ltScale));
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 ${roleSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(lowerThird.role, bx + Math.round(14 * ltScale), baseY - boxH + Math.round(31 * ltScale));
      ctx.restore();
    }
  }

  // Optional Subtle Film Grain & Vignette Toggle over stock photos
  if (subtitles.filmGrainVignette) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.56,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Optional subtle channel watermark / @handle (fades out in final 15s end-screen zone)
  const wmHandle = (subtitles.watermarkHandle || '').trim();
  const inEndScreen = totalDur > 25 && totalDur - currentTime <= 15;
  if (wmHandle && !inEndScreen) {
    ctx.save();
    const wmScale = Math.min(width, height) / 720;
    const wmFontSize = Math.max(12, Math.round(15 * wmScale));
    ctx.font = `600 ${wmFontSize}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = isLightBackdrop ? 'rgba(15, 23, 42, 0.34)' : 'rgba(255, 255, 255, 0.36)';
    ctx.shadowColor = isLightBackdrop ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 4 * wmScale;
    const padX = Math.round(20 * wmScale);
    const padY = Math.round(16 * wmScale);
    ctx.fillText(wmHandle, width - padX, padY);
    ctx.restore();
  }

  // Top retention & chapter progress bar across full video
  if (totalDur > 0) {
    const overallPct = Math.max(0, Math.min(1, currentTime / totalDur));
    const barH = Math.max(4, Math.round(height * 0.006));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillStyle = subtitles.accentColor || '#E85D2A';
    ctx.fillRect(0, 0, Math.round(width * overallPct), barH);
    // Subtle scene/chapter tick dividers along the progress bar
    if (scenes.length > 1) {
      let acc = 0;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.75)';
      for (let i = 0; i < scenes.length - 1; i++) {
        acc += Math.max(0.5, scenes[i].duration || 3);
        const tickX = Math.round((acc / totalDur) * width);
        ctx.fillRect(tickX, 0, 2, barH);
      }
    }
  }
}
