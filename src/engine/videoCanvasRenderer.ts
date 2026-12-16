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
  drawCinematicFallbackStage,
  drawCinematicPostProcess,
  drawEditorialNameplate,
  getCachedBlurredBackdrop,
} from './cinematicEffects';
import { renderNarratorAvatar } from './narratorAvatarRenderer';
import { getStickmanPalette, renderStickmanPanel } from './stickmanRenderer';
import { renderStoryMotionScene } from './storyMotionRenderer';
import { renderSubtitles } from './subtitleRenderer';

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  resolution: ExportResolution = '720p',
): { width: number; height: number } {
  const isFullHd = resolution === '1080p';
  switch (aspectRatio) {
    case '9:16':
      return isFullHd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '16:9':
    default:
      return isFullHd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
}

function getCameraTransform(
  motion: CameraMotion,
  progress: number,
): { scale: number; tx: number; ty: number } {
  const clamped = Math.max(0, Math.min(1, progress));
  // Smooth cinematic easing blended with subtle continuous drift (never abrupt or robotic)
  const smooth = 0.5 - 0.5 * Math.cos(clamped * Math.PI);
  const ease = clamped * 0.45 + smooth * 0.55;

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
  const mood: CinematicMood = scene.cinematicMood || (mode === 'cinematic' ? 'teal-amber' : 'golden-epic');
  const focalBiasY = mode === 'celebrity' ? 0.24 : 0.44;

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
    const cam = getCameraTransform(scene.cameraMotion, progress);

    // Prevent blurry upscaling: if aspect mismatch is extreme OR the source photo would be
    // stretched >1.5x to cover the frame, present it in a razor-sharp cinema studio frame over bokeh
    const severeMismatch =
      mode === 'celebrity'
        ? imgRatio / boxRatio < 0.65 || imgRatio / boxRatio > 1.8
        : imgRatio / boxRatio < 0.52 || imgRatio / boxRatio > 2.15;
    const wouldBlurFullBleed =
      Math.max(w / img.naturalWidth, h / img.naturalHeight) > 1.52;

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

      // Framed crisp portrait/shot in center capped near native sharpness (exact aspect ratio, never fuzzy!)
      const pad = Math.min(w, h) * 0.08;
      const availW = w - pad * 2;
      const availH = h - pad * 2;
      const maxScaleForBox = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      const minScaleForPresence = Math.min(
        maxScaleForBox,
        Math.max((w * 0.38) / img.naturalWidth, (h * 0.56) / img.naturalHeight),
      );
      const cardScale = Math.min(maxScaleForBox, Math.max(minScaleForPresence, Math.min(1.25, maxScaleForBox)));
      const fw = img.naturalWidth * cardScale;
      const fh = img.naturalHeight * cardScale;
      const fx = x + (w - fw) / 2;
      const fy = y + (h - fh) / 2 - h * 0.025;

      // Soft cinema drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
      drawRoundedRectPath(ctx, fx, fy, fw, fh, 12);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, fx, fy, fw, fh, 12);
      ctx.clip();
      drawSeamlessCoverImage(ctx, img, fx, fy, fw, fh, cam, focalBiasY);
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, fx, fy, fw, fh, 12);
      ctx.stroke();
    } else {
      drawSeamlessCoverImage(ctx, img, x, y, w, h, cam, focalBiasY);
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
    drawCinematicCallout(ctx, rect, scene.calloutStat, localTime, mood, false);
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

  ctx.save();
  // Rich moody foundation with optional subtle background photo wash
  ctx.fillStyle = '#0A0D12';
  ctx.fillRect(0, 0, width, height);

  if (img && img.complete && img.naturalWidth > 0) {
    const blurred = getCachedBlurredBackdrop(img);
    if (blurred) {
      ctx.save();
      ctx.globalAlpha = 0.34;
      const cam = getCameraTransform(scene.cameraMotion || 'zoom-in', progress);
      drawSeamlessCoverImage(ctx, img, 0, 0, width, height, cam, 0.45);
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
  ctx.lineWidth = 1;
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
  const cardY = (height - cardH) * (isVertical ? 0.36 : 0.43) + (1 - easeOut) * 26 + floatY;

  ctx.save();
  ctx.globalAlpha = easeOut;

  // Card shadow + glass backdrop
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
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

  while (heroSize > Math.round(minDim * 0.04)) {
    ctx.font = `800 ${heroSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
    const testLines = wrapLines(heroMetric, ctx.font, maxTextW, 2);
    const widest = Math.max(...testLines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxTextW) break;
    heroSize -= 3;
  }

  const heroFont = `800 ${heroSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
  const heroLines = wrapLines(heroMetric, heroFont, maxTextW, 2);
  ctx.font = heroFont;
  const heroLineHeight = heroSize * 1.15;
  const heroStartY = cardY + cardH * 0.39 - ((heroLines.length - 1) * heroLineHeight) / 2;

  ctx.fillStyle = '#FBBF24';
  heroLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, heroStartY + idx * heroLineHeight);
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
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  drawRoundedRectPath(ctx, trackX, trackY, trackW, 4, 2);
  ctx.fill();
  ctx.fillStyle = '#F59E0B';
  drawRoundedRectPath(ctx, trackX, trackY, Math.max(8, trackW * clamp(progress, 0.04, 1)), 4, 2);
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
) {
  const duration = Math.max(0.5, scene.duration);
  const progress = Math.max(0, Math.min(1, localTime / duration));
  const img = scene.selectedPhotoUrl ? imageCache.get(scene.selectedPhotoUrl) ?? null : null;
  const mood: CinematicMood = scene.cinematicMood || 'teal-amber';

  if (scene.visualType === 'stat-card') {
    drawStatCardPanel(ctx, width, height, scene, img, progress, localTime);
  } else if (scene.visualType === 'ai-art') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, progress, localTime, 'cinematic');
  } else if (scene.visualType === 'motion-story') {
    renderStoryMotionScene(ctx, width, height, scene, progress, localTime, imageCache);
    drawCinematicPostProcess(ctx, { x: 0, y: 0, w: width, h: height }, mood, localTime, {
      intensity: 0.68,
    });
  } else if (scene.visualType === 'cinematic') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, progress, localTime, 'cinematic');
  } else if (scene.visualType === 'celebrity') {
    drawPhotoPanel(ctx, { x: 0, y: 0, w: width, h: height }, img, scene, progress, localTime, 'celebrity');
  } else if (scene.visualType === 'stickman') {
    const pal = getStickmanPalette(scene.bgTheme);
    renderStickmanPanel(
      ctx,
      { x: 0, y: 0, w: width, h: height },
      scene.stickman,
      scene.bgTheme,
      localTime,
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
      );
    }
  } else {
    // Split composition: cinematic portrait/B-roll + animated stickman commentator
    const isVertical = height > width;
    const pal = getStickmanPalette(scene.bgTheme);

    if (isVertical) {
      const topH = Math.round(height * 0.52);
      drawPhotoPanel(
        ctx,
        { x: 0, y: 0, w: width, h: topH },
        img,
        scene,
        progress,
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
        { hideLabel: true },
      );
      // Sleek luminous cinema divider seam
      const divGrad = ctx.createLinearGradient(0, topH - 14, 0, topH + 14);
      divGrad.addColorStop(0, 'rgba(0,0,0,0)');
      divGrad.addColorStop(0.5, 'rgba(0,0,0,0.65)');
      divGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = divGrad;
      ctx.fillRect(0, topH - 14, width, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, topH - 1, width, 2);
    } else {
      const leftW = Math.round(width * 0.54);
      drawPhotoPanel(
        ctx,
        { x: 0, y: 0, w: leftW, h: height },
        img,
        scene,
        progress,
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
        { facing: -1, hideLabel: true },
      );
      drawCinematicPostProcess(
        ctx,
        { x: leftW, y: 0, w: width - leftW, h: height },
        mood,
        localTime,
        { isLightScene: pal.isLight, intensity: pal.isLight ? 0.45 : 0.65 },
      );

      // Soft split seam shadow + crisp 1.5px divider
      const seamShadow = ctx.createLinearGradient(leftW - 18, 0, leftW + 18, 0);
      seamShadow.addColorStop(0, 'rgba(0,0,0,0)');
      seamShadow.addColorStop(0.5, 'rgba(0,0,0,0.58)');
      seamShadow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = seamShadow;
      ctx.fillRect(leftW - 18, 0, 36, height);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(leftW - 1, 0, 2, height);

      if (scene.calloutStat) {
        drawCinematicCallout(
          ctx,
          { x: 0, y: 0, w: width, h: height },
          scene.calloutStat,
          localTime,
          mood,
          pal.isLight,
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
      const seam = ctx.createLinearGradient(seamX - 24, 0, seamX + 24, 0);
      seam.addColorStop(0, 'rgba(0,0,0,0)');
      seam.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      seam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = seam;
      ctx.fillRect(seamX - 24, 0, 48, height);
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
      ctx.lineWidth = 2;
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

  if (scenes.length === 0) {
    ctx.fillStyle = '#0B0E13';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // Locate active scene & local time
  let elapsed = 0;
  let activeIdx = scenes.length - 1;
  let localTime = 0;

  for (let i = 0; i < scenes.length; i++) {
    const dur = Math.max(0.5, scenes[i].duration);
    if (currentTime < elapsed + dur || i === scenes.length - 1) {
      activeIdx = i;
      localTime = Math.max(0, Math.min(dur, currentTime - elapsed));
      break;
    }
    elapsed += dur;
  }

  const activeScene = scenes[activeIdx];
  const transitionType: SceneTransition = activeScene.transition || 'crossfade';
  const transitionDur = transitionType === 'whip-pan' ? 0.28 : 0.36;
  const totalDur = scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0);

  // Clean offscreen-composited scene transitions (eliminates alpha ghosting & pop-jump glitches!)
  if (activeIdx > 0 && localTime < transitionDur) {
    const prevScene = scenes[activeIdx - 1];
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
          Math.max(0, prevScene.duration - 0.03),
          imageCache,
        );
        renderSceneVisualOnly(nCtx, width, height, activeScene, localTime, imageCache);
        compositeTransition(
          ctx,
          buffers.prevC,
          buffers.nextC,
          width,
          height,
          Math.max(0, Math.min(1, localTime / transitionDur)),
          transitionType,
        );
      } else {
        renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache);
      }
    } else {
      renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache);
    }
  } else {
    renderSceneVisualOnly(ctx, width, height, activeScene, localTime, imageCache);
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
  );

  // Subtle top retention progress hairline across full video
  if (totalDur > 0) {
    const overallPct = Math.max(0, Math.min(1, currentTime / totalDur));
    const barH = Math.max(3, Math.round(height * 0.005));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillStyle = subtitles.accentColor || '#E85D2A';
    ctx.fillRect(0, 0, Math.round(width * overallPct), barH);
  }
}
