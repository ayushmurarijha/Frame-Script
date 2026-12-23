import { splitCalloutParts } from './metricText.ts';
import type { CinematicMood } from '../types/video.ts';

export interface CinematicGradeProfile {
  baseDark: string;
  baseMid: string;
  highlightTint: string;
  shadowTint: string;
  rayColor: string;
  accent: string;
  particleColor: string;
  particleStyle: 'bokeh' | 'dust' | 'ember' | 'spark';
  vignetteStrength: number;
  grainOpacity: number;
}

export function getCinematicGrade(mood: CinematicMood = 'teal-amber'): CinematicGradeProfile {
  switch (mood) {
    case 'golden-epic':
      return {
        baseDark: '#120D08',
        baseMid: '#261A0E',
        highlightTint: 'rgba(255, 196, 98, 0.17)',
        shadowTint: 'rgba(18, 12, 8, 0.32)',
        rayColor: 'rgba(255, 210, 128, 0.16)',
        accent: '#F59E0B',
        particleColor: 'rgba(255, 224, 150, 0.45)',
        particleStyle: 'bokeh',
        vignetteStrength: 0.62,
        grainOpacity: 0.045,
      };
    case 'noir-drama':
      return {
        baseDark: '#0A0D12',
        baseMid: '#18202B',
        highlightTint: 'rgba(195, 215, 240, 0.11)',
        shadowTint: 'rgba(6, 9, 14, 0.44)',
        rayColor: 'rgba(205, 224, 248, 0.13)',
        accent: '#E2E8F0',
        particleColor: 'rgba(220, 232, 248, 0.34)',
        particleStyle: 'dust',
        vignetteStrength: 0.72,
        grainOpacity: 0.055,
      };
    case 'vintage-doc':
      return {
        baseDark: '#16110C',
        baseMid: '#2C2117',
        highlightTint: 'rgba(244, 198, 134, 0.18)',
        shadowTint: 'rgba(28, 19, 12, 0.34)',
        rayColor: 'rgba(255, 214, 153, 0.13)',
        accent: '#D97706',
        particleColor: 'rgba(250, 222, 178, 0.35)',
        particleStyle: 'dust',
        vignetteStrength: 0.68,
        grainOpacity: 0.068,
      };
    case 'neon-tech':
      return {
        baseDark: '#070E19',
        baseMid: '#10233B',
        highlightTint: 'rgba(56, 189, 248, 0.14)',
        shadowTint: 'rgba(7, 15, 28, 0.38)',
        rayColor: 'rgba(56, 189, 248, 0.15)',
        accent: '#38BDF8',
        particleColor: 'rgba(125, 211, 252, 0.48)',
        particleStyle: 'spark',
        vignetteStrength: 0.64,
        grainOpacity: 0.035,
      };
    case 'crimson-tension':
      return {
        baseDark: '#13080A',
        baseMid: '#2A1014',
        highlightTint: 'rgba(244, 63, 94, 0.14)',
        shadowTint: 'rgba(16, 6, 8, 0.42)',
        rayColor: 'rgba(251, 113, 133, 0.14)',
        accent: '#FB7185',
        particleColor: 'rgba(253, 164, 102, 0.52)',
        particleStyle: 'ember',
        vignetteStrength: 0.7,
        grainOpacity: 0.05,
      };
    case 'teal-amber':
    default:
      return {
        baseDark: '#0A1218',
        baseMid: '#14242E',
        highlightTint: 'rgba(245, 158, 11, 0.14)',
        shadowTint: 'rgba(10, 32, 42, 0.36)',
        rayColor: 'rgba(251, 191, 36, 0.13)',
        accent: '#F59E0B',
        particleColor: 'rgba(255, 214, 145, 0.42)',
        particleStyle: 'bokeh',
        vignetteStrength: 0.62,
        grainOpacity: 0.045,
      };
  }
}

// Cache pre-blurred ambient backdrop per HTMLImageElement so we NEVER run ctx.filter='blur()' at 60fps
const blurredBackdropCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

export function getCachedBlurredBackdrop(img: HTMLImageElement): HTMLCanvasElement | null {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return null;
  const existing = blurredBackdropCache.get(img);
  if (existing) return existing;

  try {
    // Render downscaled 144px wide copy with soft blur once — hardware upscaling gives silky smooth bokeh at 0ms/frame!
    const targetW = 144;
    const aspect = img.naturalHeight / img.naturalWidth;
    const targetH = Math.max(80, Math.min(240, Math.round(targetW * aspect)));
    const off = document.createElement('canvas');
    off.width = targetW;
    off.height = targetH;
    const octx = off.getContext('2d');
    if (!octx) return null;

    octx.filter = 'blur(7px) brightness(0.42) saturate(1.18)';
    octx.drawImage(img, -10, -10, targetW + 20, targetH + 20);
    octx.filter = 'none';

    blurredBackdropCache.set(img, off);
    return off;
  } catch {
    return null;
  }
}

// Pre-baked organic 35mm film grain tile (created once, zero per-frame allocation)
let cachedGrainCanvas: HTMLCanvasElement | null = null;

function getFilmGrainTile(): HTMLCanvasElement | null {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  if (typeof document === 'undefined') return null;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return null;

  const imgData = gctx.createImageData(size, size);
  const data = imgData.data;
  // Deterministic LCG PRNG for crisp fine grain
  let seed = 133791;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  gctx.putImageData(imgData, 0, 0);
  cachedGrainCanvas = c;
  return c;
}

function getResScale(ctx: CanvasRenderingContext2D, w: number, h: number): number {
  const cw = ctx.canvas?.width || w;
  const ch = ctx.canvas?.height || h;
  return Math.max(0.5, Math.min(cw, ch) / 720);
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

/**
 * Rich procedural documentary backdrop used whenever a cinematic/celebrity photo is still loading
 * or unavailable — guarantees zero dull grey boxes or broken placeholders.
 */
export function drawCinematicFallbackStage(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  subjectLabel: string,
  mood: CinematicMood,
  timeSec: number,
) {
  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const grade = getCinematicGrade(mood);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Deep atmospheric base gradient
  const bgGrad = ctx.createRadialGradient(
    x + w * (0.52 + Math.sin(timeSec * 0.25) * 0.06),
    y + h * 0.36,
    Math.min(w, h) * 0.06,
    x + w * 0.5,
    y + h * 0.5,
    Math.max(w, h) * 0.82,
  );
  bgGrad.addColorStop(0, grade.baseMid);
  bgGrad.addColorStop(1, grade.baseDark);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(x, y, w, h);

  // Subtle architectural / horizon depth silhouettes with slow parallax drift
  const drift = Math.sin(timeSec * 0.35) * w * 0.025;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  for (let i = 0; i <= 14; i++) {
    const px = x + (w * i) / 14 + drift * 0.4;
    const ridge = Math.sin(i * 1.35 + 0.7) * h * 0.06 + Math.cos(i * 2.1) * h * 0.035;
    ctx.lineTo(px, y + h * 0.66 + ridge);
  }
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  // Subtle geometric documentary grid lines at lower horizon
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = Math.max(1, resScale);
  const horizonY = y + h * 0.68;
  for (let r = 0; r < 5; r++) {
    const ry = horizonY + r * r * (h * 0.015);
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x + w, ry);
    ctx.stroke();
  }

  // Sweeping volumetric spotlight beams
  for (let b = 0; b < 2; b++) {
    const sweep = Math.sin(timeSec * (0.4 + b * 0.18) + b * 2.2) * w * 0.14;
    const topX = x + w * (0.28 + b * 0.44) + sweep;
    const beamGrad = ctx.createLinearGradient(topX, y, topX + w * 0.12, y + h * 0.88);
    beamGrad.addColorStop(0, grade.rayColor);
    beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(topX - w * 0.04, y);
    ctx.lineTo(topX + w * 0.05, y);
    ctx.lineTo(topX + w * 0.24, y + h);
    ctx.lineTo(topX - w * 0.12, y + h);
    ctx.closePath();
    ctx.fill();
  }

  // Editorial subject centerpiece (when caption/name is provided)
  const cleanLabel = subjectLabel.trim();
  if (cleanLabel) {
    const minDim = Math.min(w, h);
    const fontSize = Math.round(Math.max(22 * resScale, Math.min(48 * resScale, minDim * 0.072)));
    ctx.font = `700 ${fontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Subtle horizontal editorial accent rule above subject
    const ruleW = Math.min(w * 0.22, 96 * resScale);
    ctx.fillStyle = grade.accent;
    ctx.fillRect(x + w / 2 - ruleW / 2, y + h * 0.39, ruleW, Math.max(2, Math.round(3 * resScale)));

    // Wrap up to 2 lines cleanly
    const words = cleanLabel.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > w * 0.76 && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    const showLines = lines.slice(0, 2);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 22 * resScale;
    ctx.fillStyle = '#F8FAFC';
    const lh = fontSize * 1.18;
    const startY = y + h * 0.47 - ((showLines.length - 1) * lh) / 2;
    showLines.forEach((ln, idx) => {
      ctx.fillText(ln, x + w / 2, startY + idx * lh);
    });
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

/**
 * Applies authentic filmic post-processing over a photo or cinematic panel:
 * - Split-tone color grading (highlights + shadows)
 * - Slow animated volumetric light leak / god-ray
 * - Atmospheric depth-of-field dust / bokeh / embers
 * - Radial optical lens vignette + bottom subtitle contrast scrim
 * - Subtle animated 35mm film grain
 */
export function drawCinematicPostProcess(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  mood: CinematicMood,
  timeSec: number,
  options?: { isLightScene?: boolean; intensity?: number },
) {
  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const grade = getCinematicGrade(mood);
  const intensity = options?.intensity ?? 1;
  const isLight = options?.isLightScene ?? false;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 1. Filmic split-tone lighting wash (warm/cool diagonal key light)
  if (!isLight) {
    const keyGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    keyGrad.addColorStop(0, grade.highlightTint);
    keyGrad.addColorStop(0.52, 'rgba(0, 0, 0, 0)');
    keyGrad.addColorStop(1, grade.shadowTint);
    ctx.fillStyle = keyGrad;
    ctx.fillRect(x, y, w, h);

    // 2. Subtle animated volumetric light leak sweeping near upper corner
    const leakX = x + w * (0.18 + Math.sin(timeSec * 0.45) * 0.12);
    const leakY = y + h * 0.14;
    const leakR = Math.max(w, h) * 0.52;
    const leakGrad = ctx.createRadialGradient(leakX, leakY, 0, leakX, leakY, leakR);
    leakGrad.addColorStop(0, grade.rayColor);
    leakGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.75 * intensity;
    ctx.fillStyle = leakGrad;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  // 3. Atmospheric depth-of-field particles (bokeh / dust / embers / sparks)
  const refW = w / resScale;
  const particleCount = Math.round((refW > 640 ? 18 : 11) * intensity);
  if (particleCount > 0 && !isLight) {
    ctx.save();
    ctx.fillStyle = grade.particleColor;
    for (let i = 0; i < particleCount; i++) {
      const seed1 = ((i * 73.137) % 1 + 1) % 1;
      const seed2 = ((i * 41.893 + 0.37) % 1 + 1) % 1;
      const depth = 0.35 + ((i * 19.7) % 1) * 0.65;

      let px: number;
      let py: number;
      if (grade.particleStyle === 'ember' || grade.particleStyle === 'spark') {
        px = x + ((seed1 * w + Math.sin(timeSec * (0.9 + depth) + i) * 24 * resScale) % w + w) % w;
        py = y + ((seed2 * h - timeSec * (26 + depth * 32) * resScale) % h + h) % h;
      } else {
        px = x + ((seed1 * w + timeSec * (8 + depth * 12) * resScale) % w + w) % w;
        py = y + ((seed2 * h + Math.sin(timeSec * 0.7 + i * 1.4) * 18 * resScale) % h + h) % h;
      }

      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * (1.2 + seed1 * 1.5) + i));
      const baseR =
        grade.particleStyle === 'bokeh'
          ? (3.2 + depth * 6.5) * resScale
          : (1.2 + depth * 2.1) * resScale;

      ctx.globalAlpha =
        (grade.particleStyle === 'bokeh' ? 0.18 : 0.42) * twinkle * intensity;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1 * resScale, baseR), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Measured optical lens vignette + bottom subtitle contrast scrim
  if (!isLight) {
    const cx = x + w * 0.5;
    const cy = y + h * 0.46;
    const innerR = Math.min(w, h) * 0.34;
    const outerR = Math.hypot(w, h) * 0.58;
    const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, `rgba(0, 0, 0, ${(0.14 * grade.vignetteStrength * intensity).toFixed(3)})`);
    vig.addColorStop(1, `rgba(0, 0, 0, ${(0.72 * grade.vignetteStrength * intensity).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(x, y, w, h);

    // Bottom contrast scrim so subtitles always achieve WCAG AA+ legibility
    const scrim = ctx.createLinearGradient(0, y + h * 0.62, 0, y + h);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    scrim.addColorStop(0.55, 'rgba(0, 0, 0, 0.44)');
    scrim.addColorStop(1, 'rgba(0, 0, 0, 0.84)');
    ctx.fillStyle = scrim;
    ctx.fillRect(x, y + h * 0.62, w, h * 0.38);
  }

  // 5. Subtle 35mm organic film grain (phase shifts ~12fps like real celluloid)
  const grain = getFilmGrainTile();
  if (grain && intensity > 0.25) {
    const phase = Math.floor(timeSec * 12);
    const tileW = grain.width * resScale;
    const tileH = grain.height * resScale;
    const ox = -((phase * 53) % 128) * resScale;
    const oy = -((phase * 97) % 128) * resScale;
    ctx.save();
    ctx.globalAlpha = grade.grainOpacity * (isLight ? 0.55 : 1) * intensity;
    ctx.globalCompositeOperation = isLight ? 'multiply' : 'overlay';
    for (let gx = x + ox; gx < x + w; gx += tileW) {
      for (let gy = y + oy; gy < y + h; gy += tileH) {
        ctx.drawImage(grain, gx, gy, tileW, tileH);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Clean editorial documentary nameplate in upper-left safe zone with smooth entrance animation.
 */
export function drawEditorialNameplate(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  caption: string,
  localTime: number,
  mood: CinematicMood,
  isLight = false,
) {
  const clean = caption.trim();
  if (!clean) return;

  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const grade = getCinematicGrade(mood);

  // Crisp 0.26s slide-in + fade entrance locked to scene onset
  const enterT = Math.max(0, Math.min(1, localTime / 0.26));
  const ease = 1 - Math.pow(1 - enterT, 3);
  const slideOffset = (1 - ease) * -16 * resScale;

  ctx.save();
  ctx.globalAlpha = ease;
  const fontSize = Math.round(
    Math.max(12 * resScale, Math.min(20 * resScale, Math.min(w, h) * 0.026)),
  );
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;

  // Truncate cleanly if caption is unusually long for split panels
  const maxTextW = w * 0.56;
  let display = clean;
  while (display.length > 6 && ctx.measureText(display).width > maxTextW) {
    display = `${display.slice(0, -2)}…`;
  }

  const textW = ctx.measureText(display).width;
  const padX = fontSize * 0.8;
  const padY = fontSize * 0.48;
  const boxH = fontSize + padY * 2;
  const boxW = textW + padX * 2 + 6 * resScale;
  const bx = x + Math.round(w * 0.036) + slideOffset;
  const by = y + Math.round(h * 0.048);

  ctx.fillStyle = isLight ? 'rgba(20, 23, 29, 0.84)' : 'rgba(9, 12, 17, 0.72)';
  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 5 * resScale);
  ctx.fill();

  // Subtle top-to-bottom 1px crisp glass border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, resScale);
  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 5 * resScale);
  ctx.stroke();

  // Thin editorial accent key bar inside documentary broadcast lower-third style
  ctx.fillStyle = grade.accent;
  ctx.fillRect(
    bx + 1 * resScale,
    by + 5 * resScale,
    3 * resScale,
    boxH - 10 * resScale,
  );

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, bx + padX + 4 * resScale, by + boxH / 2);

  ctx.restore();
}

/**
 * Kinetic documentary stat / year / milestone callout in the upper-right safe zone
 * (never overlaps upper-left nameplate or bottom subtitles).
 */
export function drawCinematicCallout(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  calloutStat: string | undefined,
  localTime: number,
  mood: CinematicMood,
  isLight = false,
  triggerTimeSec = 0.04,
) {
  const clean = (calloutStat || '').trim();
  if (!clean) return;

  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const grade = getCinematicGrade(mood);

  // Triggered right when the stat/year/keyword is spoken (with crisp 0.24s entrance)
  const enterT = Math.max(0, Math.min(1, (localTime - Math.max(0, triggerTimeSec)) / 0.24));
  if (enterT <= 0.01) return;
  const ease = 1 - Math.pow(1 - enterT, 3);
  const slideX = (1 - ease) * 20 * resScale;

  // Split "1996 · JAMNAGAR" or "36 MONTHS" into primary value + optional kicker.
  // A bare hyphen is NOT a separator (it is a minus sign or a range dash inside "(-8%)" or
  // "1996-2005"); only a spaced hyphen/en dash, an em dash, "·" or "|" splits the label.
  // Anything inside parentheses always stays attached to the primary value.
  const parts = splitCalloutParts(clean);
  const primary = parts[0] || clean;
  const secondary = parts.length > 1 ? parts.slice(1).join(' · ') : '';

  ctx.save();
  ctx.globalAlpha = ease;

  const minDim = Math.min(w, h);
  const mainSize = Math.round(
    Math.max(18 * resScale, Math.min(34 * resScale, minDim * 0.044)),
  );
  const subSize = Math.round(Math.max(11 * resScale, mainSize * 0.42));

  ctx.font = `700 ${mainSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  const mainW = ctx.measureText(primary).width;
  ctx.font = `600 ${subSize}px "Plus Jakarta Sans", sans-serif`;
  const subW = secondary ? ctx.measureText(secondary).width : 0;

  const maxAllowedW = w * 0.38;
  const contentW = Math.min(maxAllowedW, Math.max(mainW, subW));
  const padX = mainSize * 0.6;
  const padY = mainSize * 0.36;
  const boxW = contentW + padX * 2;
  const boxH = mainSize + (secondary ? subSize * 1.45 : 0) + padY * 2;

  const bx = x + w - Math.round(w * 0.036) - boxW + slideX;
  const by = y + Math.round(h * 0.048);

  // Dark translucent cinema glass plate
  ctx.fillStyle = isLight ? 'rgba(18, 21, 26, 0.88)' : 'rgba(9, 12, 17, 0.74)';
  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 7 * resScale);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, resScale);
  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 7 * resScale);
  ctx.stroke();

  // Animated top accent underline reveal
  const accentW = (boxW - padX * 2) * ease;
  ctx.fillStyle = grade.accent;
  ctx.fillRect(bx + padX, by + 2 * resScale, accentW, 2.5 * resScale);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';

  ctx.font = `700 ${mainSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(primary, bx + boxW - padX, by + padY, contentW);

  if (secondary) {
    ctx.font = `600 ${subSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
    ctx.fillText(secondary, bx + boxW - padX, by + padY + mainSize * 1.12, contentW);
  }

  ctx.restore();
}

/**
 * Small "Source: ..." credit chip, lower-left above the subtitle zone. It slides in shortly
 * after the scene starts so the credit appears while the claim is being spoken.
 */
export function drawSourceChip(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  source: string | undefined,
  localTime: number,
  triggerTimeSec = 0.5,
) {
  const label = (source || '').trim();
  if (!label) return;
  const { x, y, w, h } = rect;
  const resScale = getResScale(ctx, w, h);
  const t = Math.max(0, Math.min(1, (localTime - triggerTimeSec) / 0.3));
  if (t <= 0.01) return;
  const ease = 1 - Math.pow(1 - t, 3);

  ctx.save();
  ctx.globalAlpha = ease;
  const fontPx = Math.round(15 * resScale);
  const padX = 12 * resScale;
  const padY = 7 * resScale;
  const kicker = 'SOURCE';
  const kickerPx = Math.round(10 * resScale);
  ctx.font = `700 ${kickerPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  const kickerW = ctx.measureText(kicker).width;
  ctx.font = `600 ${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  const maxTextW = Math.max(120 * resScale, w * 0.55 - kickerW - padX * 3);
  let text = label;
  while (text.length > 4 && ctx.measureText(text).width > maxTextW) text = text.slice(0, -2).trimEnd() + '…';
  const textW = ctx.measureText(text).width;

  const boxW = padX * 3 + kickerW + textW;
  const boxH = fontPx + padY * 2;
  const bx = x + w * 0.04 - (1 - ease) * 16 * resScale;
  const by = y + h * 0.78 - boxH;

  ctx.fillStyle = 'rgba(8,10,14,0.78)';
  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 6 * resScale);
  ctx.fill();
  ctx.fillStyle = '#F5B63A';
  ctx.fillRect(bx, by + 5 * resScale, 3 * resScale, boxH - 10 * resScale);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F5B63A';
  ctx.font = `700 ${kickerPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillText(kicker, bx + padX, by + boxH / 2);
  ctx.fillStyle = '#F3F4F6';
  ctx.font = `600 ${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillText(text, bx + padX * 2 + kickerW, by + boxH / 2);
  ctx.restore();
}
