import type {
  CinematicMood,
  DioramaSetting,
  MotionIntensity,
  SceneItem,
  StoryMotionConfig,
  StoryMotionTemplate,
} from '../types/video.ts';
import { resolveMetricTrend } from './metricText.ts';
import { getCachedBlurredBackdrop, getCinematicGrade } from './cinematicEffects.ts';
import { computeSpeechMotionState, type SpeechMotionState } from './speechMotionSync.ts';
import { parseChartDataPoints, parsePieSlices } from '../utils/motionTemplatesData.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const c = clamp(t, 0, 1);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = word;
      if (lines.length >= maxLines - 1) break;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  // Truncate final line cleanly if still wider
  const lastIdx = lines.length - 1;
  if (lastIdx >= 0 && ctx.measureText(lines[lastIdx]).width > maxW) {
    let trimmed = lines[lastIdx];
    while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxW) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[lastIdx] = `${trimmed}…`;
  }
  return lines.slice(0, maxLines);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1.04,
  panX = 0,
  panY = 0,
  focalY = 0.38,
) {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const minScale = 1 + 2 * Math.max(Math.abs(panX), Math.abs(panY)) + 0.02;
  const effZoom = Math.max(zoom, minScale);
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * effZoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = clamp(x + (w - dw) * 0.5 + panX * w, x + w - dw, x);
  const dy = clamp(y + (h - dh) * focalY + panY * h, y + h - dh, y);
  ctx.drawImage(img, dx, dy, dw, dh);
}

function intensityFactor(intensity?: MotionIntensity): number {
  if (intensity === 'subtle') return 0.72;
  if (intensity === 'epic') return 1.32;
  return 1.0;
}

function getResScale(w: number, h: number): number {
  return Math.max(0.5, Math.min(w, h) / 720);
}

/**
 * Smartly infers a ready-to-render StoryMotionConfig when a scene is switched to
 * "motion-story" without pre-generated storyMotion metadata.
 */
export function inferStoryMotionConfig(scene: SceneItem): StoryMotionConfig {
  if (scene.storyMotion && scene.storyMotion.template) {
    return {
      template: scene.storyMotion.template,
      setting: scene.storyMotion.setting || 'cityscape',
      headline:
        scene.storyMotion.headline?.trim() ||
        scene.photoCaption ||
        scene.celebrityName ||
        'Story Beat',
      beats:
        scene.storyMotion.beats && scene.storyMotion.beats.filter(Boolean).length > 0
          ? scene.storyMotion.beats.filter(Boolean).slice(0, 4)
          : deriveBeatsFromNarration(scene.narration),
      metricStart: scene.storyMotion.metricStart || '',
      metricEnd: scene.storyMotion.metricEnd || scene.calloutStat || '',
      routeFrom: scene.storyMotion.routeFrom || '',
      routeTo: scene.storyMotion.routeTo || '',
      intensity: scene.storyMotion.intensity || 'dynamic',
    };
  }

  const text = `${scene.narration} ${scene.calloutStat || ''} ${scene.brollQuery || ''}`.toLowerCase();
  const beats = deriveBeatsFromNarration(scene.narration);

  let template: StoryMotionTemplate = 'parallax-diorama';
  let setting: DioramaSetting = 'cityscape';

  if (/\bvs\b|versus|against|rivals?|critics?|clash|2g|3g|4g|before|after|ford|batwara/.test(text)) {
    template = 'versus-clash';
  } else if (/\b\d+\s*(%|million|billion|crore|lakh|km|months?|days?|x|times)\b|record|growth|scale|revenue|profit|rise|surge/.test(text)) {
    template = 'growth-curve';
  } else if (/journey|map|route|from|to|city|india|global|world|jamnagar|mumbai|london|melbourne|detroit/.test(text)) {
    template = 'journey-map';
  } else if (/\b(19\d\d|20\d\d)\b/.test(text)) {
    template = 'timeline-reel';
  } else if ((scene.photoCandidates?.length ?? 0) >= 2) {
    template = 'photo-collage-drift';
  }

  if (/rocket|space|isro|mars|moon|orbit|launch|satellite|missile/.test(text)) {
    setting = 'space';
  } else if (/cricket|stadium|world cup|match|century|kohli|dhoni|crowd|goal|olympic/.test(text)) {
    setting = 'stadium';
  } else if (/refinery|factory|steel|oil|plant|industrial|manufactur|car|auto/.test(text)) {
    setting = 'industrial';
  } else if (/4g|5g|jio|fiber|telecom|internet|digital|network|ai|tech|data/.test(text)) {
    setting = 'network';
  } else if (/ocean|sea|ship|port|coast|harbor|island|wave/.test(text)) {
    setting = 'ocean';
  }

  const years = scene.narration.match(/\b(19\d\d|20\d\d)\b/g);

  return {
    template,
    setting,
    headline: scene.photoCaption || scene.celebrityName || scene.calloutStat || 'Turning Point',
    beats,
    metricStart: years?.[0] || 'START',
    metricEnd: scene.calloutStat || years?.[1] || 'BREAKTHROUGH',
    routeFrom: scene.photoCaption?.split(/[·,-]/)[0]?.trim() || 'Origin',
    routeTo: 'Global Impact',
    intensity: 'dynamic',
  };
}

function deriveBeatsFromNarration(narration: string): string[] {
  const clean = (narration || '').replace(/\s+/g, ' ').trim();
  if (!clean) return ['The Spark', 'The Turning Point', 'The Breakthrough'];
  const clauses = clean
    .split(/[!?;।]+|(?<!\d)[.,]+|[.,]+(?!\d)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  if (clauses.length >= 2) {
    return clauses.slice(0, 3).map((c) => {
      const words = c.split(/\s+/);
      return words.length > 6 ? `${words.slice(0, 6).join(' ')}…` : c;
    });
  }

  const words = clean.split(/\s+/);
  const chunkSize = Math.max(2, Math.ceil(words.length / 3));
  const out: string[] = [];
  for (let i = 0; i < words.length && out.length < 3; i += chunkSize) {
    out.push(words.slice(i, i + chunkSize).join(' '));
  }
  return out.length > 0 ? out : [clean];
}

/**
 * Draws the shared atmospheric canvas backdrop for motion storytelling templates.
 */
function drawStoryBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mood: CinematicMood,
  timeSec: number,
  ambientImg: HTMLImageElement | null,
  ambientOpacity = 0.24,
) {
  const grade = getCinematicGrade(mood);

  // Rich radial studio depth gradient
  const gx = w * (0.5 + Math.sin(timeSec * 0.28) * 0.08);
  const gy = h * 0.34;
  const bg = ctx.createRadialGradient(gx, gy, Math.min(w, h) * 0.04, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
  bg.addColorStop(0, grade.baseMid);
  bg.addColorStop(1, grade.baseDark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Optional softly blurred moving photo wash for documentary richness
  if (ambientImg && ambientOpacity > 0.01) {
    const blurred = getCachedBlurredBackdrop(ambientImg);
    if (blurred) {
      ctx.save();
      ctx.globalAlpha = ambientOpacity;
      const scale = Math.max(w / blurred.width, h / blurred.height) * 1.15;
      const bw = blurred.width * scale;
      const bh = blurred.height * scale;
      const driftX = Math.sin(timeSec * 0.32) * w * 0.03;
      ctx.drawImage(blurred, (w - bw) / 2 + driftX, (h - bh) / 2, bw, bh);
      ctx.restore();
    }
  }
}

/**
 * Draws a sleek animated bottom-above-subtitle beat ribbon showing progressive visual story beats.
 */
function drawProgressiveBeatRail(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  beats: string[],
  localTime: number,
  sync: SpeechMotionState,
  accent: string,
  yFraction = 0.71,
) {
  if (beats.length === 0) return;
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const count = Math.min(4, beats.length);
  const activeIdx = Math.min(count - 1, sync.activeBeatIdx);

  const marginX = w * 0.06;
  const totalW = w - marginX * 2;
  const gap = Math.max(sc(10), w * 0.014);
  const cardW = (totalW - gap * (count - 1)) / count;
  const cardH = Math.max(sc(46), Math.min(sc(68), h * 0.095));
  const y = h * yFraction - cardH / 2;

  const fontSize = Math.round(Math.max(sc(11), Math.min(sc(16), cardW * 0.062, h * 0.022)));

  for (let i = 0; i < count; i++) {
    const win = sync.beatWindows[Math.min(i, sync.beatWindows.length - 1)];
    const revealStart = win ? Math.max(0, win.startSec - 0.05) : 0;
    const localT = clamp((localTime - revealStart) / 0.16, 0, 1);
    const enter = easeOutCubic(localT);
    const isCurrent = i === activeIdx;
    const isPast = i < activeIdx;

    const cx = marginX + i * (cardW + gap);
    const cy = y + (1 - enter) * sc(14);

    ctx.save();
    ctx.globalAlpha = 0.24 + enter * (isCurrent ? 0.76 : isPast ? 0.62 : 0.45);

    // Glass slate container
    ctx.fillStyle = isCurrent ? 'rgba(15, 20, 29, 0.88)' : 'rgba(11, 14, 20, 0.72)';
    drawRoundedRectPath(ctx, cx, cy, cardW, cardH, sc(8));
    ctx.fill();

    ctx.strokeStyle = isCurrent ? accent : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = isCurrent ? sc(1.8) : sc(1);
    drawRoundedRectPath(ctx, cx, cy, cardW, cardH, sc(8));
    ctx.stroke();

    // Animated top progress bar inside active card locked to spoken beat window
    if (isCurrent || isPast) {
      const segSpan = win ? Math.max(0.12, win.endSec - win.startSec) : 1;
      const segProgress = isPast
        ? 1
        : win
          ? clamp((localTime - win.startSec) / segSpan, 0, 1)
          : sync.beatLocalProgress;
      ctx.fillStyle = accent;
      ctx.fillRect(cx + sc(8), cy + sc(2), Math.max(0, (cardW - sc(16)) * segProgress), sc(2.5));
    }

    // Editorial step index + beat text
    ctx.font = `700 ${Math.max(Math.round(sc(9)), fontSize - Math.round(sc(3)))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = isCurrent ? accent : 'rgba(203, 213, 225, 0.55)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(i + 1).padStart(2, '0'), cx + sc(11), cy + sc(9));

    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = isCurrent ? '#FFFFFF' : '#CBD5E1';
    const lines = wrapLines(ctx, beats[i], cardW - sc(38), 2);
    const lineH = fontSize * 1.18;
    const textStartY = lines.length === 1 ? cy + cardH * 0.5 - fontSize * 0.5 : cy + sc(12);
    lines.forEach((ln, li) => {
      ctx.fillText(ln, cx + sc(32), textStartY + li * lineH);
    });

    ctx.restore();
  }
}

/* ============================================================================
 * 1. PARALLAX DIORAMA — True Multi-Plane 2.5D Moving Illustrated World
 * ========================================================================== */
function renderParallaxDiorama(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const progress = sync.speechProgress;
  const grade = getCinematicGrade(mood);
  const speed = intensityFactor(cfg.intensity);
  const setting: DioramaSetting = cfg.setting || 'cityscape';
  const cameraPan = (progress - 0.5) * w * 0.16 * speed;

  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.16);

  // Sky glow / rising sun or horizon beacon
  const sunX = w * (0.64 - progress * 0.12 * speed);
  const sunY = h * (setting === 'space' ? 0.52 : 0.42);
  const sunR = Math.min(w, h) * 0.34;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, sc(4), sunX, sunY, sunR);
  sunGrad.addColorStop(0, grade.rayColor);
  sunGrad.addColorStop(0.55, grade.highlightTint);
  sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  const horizonY = h * 0.64;

  // Distant parallax layer 1 (mountains / clouds / starfield)
  if (setting === 'space') {
    // Deep parallax starfield + curved planet horizon
    ctx.save();
    for (let i = 0; i < 65; i++) {
      const sx = (((sc(i * 197.3)) % w) - cameraPan * (0.12 + (i % 4) * 0.08) + w * 2) % w;
      const sy = ((sc(i * 89.7)) % (h * 0.68));
      const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(timeSec * 1.8 + i));
      ctx.fillStyle = `rgba(240, 248, 255, ${(twinkle * 0.78).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sc(i % 3 === 0 ? 2 : 1.1), 0, Math.PI * 2);
      ctx.fill();
    }
    // Curved luminous earth limb
    ctx.beginPath();
    ctx.arc(w * 0.5 - cameraPan * 0.2, h * 1.52, h * 0.96, Math.PI * 1.15, Math.PI * 1.85);
    ctx.strokeStyle = grade.accent;
    ctx.lineWidth = sc(4);
    ctx.shadowColor = grade.accent;
    ctx.shadowBlur = sc(24);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Ascending rocket + glowing exhaust trail
    const rProg = easeInOutCubic(progress);
    const rx = lerp(w * 0.24, w * 0.72, rProg);
    const ry = lerp(h * 0.62, h * 0.2, Math.pow(rProg, 0.85));
    const angle = -Math.atan2(h * 0.42, w * 0.48) + Math.PI * 0.5;

    // Exhaust plume arc
    ctx.beginPath();
    ctx.moveTo(w * 0.24, h * 0.62);
    ctx.quadraticCurveTo(w * 0.44, h * 0.44, rx, ry);
    const trailGrad = ctx.createLinearGradient(w * 0.24, h * 0.62, rx, ry);
    trailGrad.addColorStop(0, 'rgba(255, 180, 70, 0)');
    trailGrad.addColorStop(0.7, grade.highlightTint);
    trailGrad.addColorStop(1, '#FFFFFF');
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = sc(6);
    ctx.stroke();

    // Stylized vector rocket silhouette
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle);
    ctx.scale(resScale, resScale);
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(9, -6, 8, 12);
    ctx.lineTo(-8, 12);
    ctx.quadraticCurveTo(-9, -6, 0, -22);
    ctx.fill();
    ctx.fillStyle = grade.accent;
    ctx.beginPath();
    ctx.moveTo(-8, 4);
    ctx.lineTo(-16, 15);
    ctx.lineTo(-7, 13);
    ctx.moveTo(8, 4);
    ctx.lineTo(16, 15);
    ctx.lineTo(7, 13);
    ctx.fill();
    // Flickering thruster flame
    const flameH = 14 + Math.sin(timeSec * 36) * 5;
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.moveTo(-5, 12);
    ctx.lineTo(0, 12 + flameH);
    ctx.lineTo(5, 12);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  } else if (setting === 'network') {
    // Glowing fiber-optic topology with zipping data packets & pulsing towers
    ctx.save();
    const nodes: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < 12; i++) {
      const nx = w * (0.08 + ((i * 0.083 + (i % 3) * 0.04) % 0.84)) - cameraPan * (0.25 + (i % 3) * 0.14);
      const ny = h * (0.22 + ((i * 0.19) % 0.42));
      nodes.push({ x: nx, y: ny, r: sc(4 + (i % 3) * 2.2) });
    }
    // Connecting arcs + traveling light packets
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      const c = nodes[(i + 3) % nodes.length];
      [b, c].forEach((target, linkIdx) => {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.lineWidth = sc(1.2);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();

        // Moving data pulse packet
        const pt = ((timeSec * (0.55 + linkIdx * 0.2) * speed + i * 0.23) % 1 + 1) % 1;
        const px = lerp(a.x, target.x, pt);
        const py = lerp(a.y, target.y, pt);
        ctx.fillStyle = grade.accent;
        ctx.beginPath();
        ctx.arc(px, py, sc(3.2), 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Pulsing tower rings
    nodes.forEach((n, idx) => {
      const pulse = ((timeSec * 0.9 + idx * 0.31) % 1);
      ctx.strokeStyle = grade.accent;
      ctx.globalAlpha = (1 - pulse) * 0.55;
      ctx.lineWidth = sc(1.5);
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r + pulse * sc(26), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  } else if (setting === 'stadium') {
    // Stadium bowl silhouette + sweeping floodlights + animated pitch glow
    ctx.save();
    // Floodlight beams sweeping
    for (let i = 0; i < 4; i++) {
      const lx = w * (0.15 + i * 0.23) - cameraPan * 0.28;
      const ly = h * 0.18;
      const sway = Math.sin(timeSec * (0.7 + i * 0.15) + i) * w * 0.08;
      const beam = ctx.createLinearGradient(lx, ly, lx + sway, h * 0.72);
      beam.addColorStop(0, 'rgba(255, 250, 235, 0.34)');
      beam.addColorStop(1, 'rgba(255, 250, 235, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(lx - sc(8), ly);
      ctx.lineTo(lx + sc(8), ly);
      ctx.lineTo(lx + sway + w * 0.11, h * 0.75);
      ctx.lineTo(lx + sway - w * 0.11, h * 0.75);
      ctx.closePath();
      ctx.fill();

      // Floodlight pylon lamp head
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx - sc(14), ly - sc(5), sc(28), sc(8));
    }
    // Curved stadium tiers
    ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
    ctx.beginPath();
    ctx.moveTo(0, horizonY + sc(40));
    ctx.quadraticCurveTo(w * 0.5 - cameraPan * 0.35, horizonY - h * 0.22, w, horizonY + sc(40));
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // Glowing green pitch arc
    const pitch = ctx.createRadialGradient(w * 0.5, horizonY + h * 0.1, sc(10), w * 0.5, horizonY + h * 0.1, w * 0.55);
    pitch.addColorStop(0, 'rgba(34, 197, 94, 0.32)');
    pitch.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = pitch;
    ctx.fillRect(0, horizonY - sc(20), w, h - horizonY + sc(20));
    ctx.restore();
  } else if (setting === 'ocean') {
    // Parallax ocean horizon, gliding vessel silhouette & shimmering light reflections
    ctx.save();
    // Distant mountain headlands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let i = 0; i <= 12; i++) {
      const px = (w * i) / 12 - cameraPan * 0.22;
      const py = horizonY - Math.abs(Math.sin(i * 0.9 + 0.4)) * h * 0.13;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(w, horizonY);
    ctx.closePath();
    ctx.fill();

    // Animated layered ocean waves
    const waveStep = Math.max(8, sc(28));
    for (let layer = 0; layer < 4; layer++) {
      const ly = horizonY + layer * (h * 0.065);
      const speedL = (layer + 1) * sc(18) * speed;
      ctx.fillStyle = `rgba(14, 24, 38, ${(0.45 + layer * 0.14).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + waveStep; x += waveStep) {
        const xNorm = x / resScale;
        const wy =
          ly +
          Math.sin(xNorm * 0.015 + timeSec * (1.2 + layer * 0.35) + layer * 2) * sc(6 + layer * 3) +
          Math.cos(xNorm * 0.008 - timeSec * 0.6) * sc(4);
        ctx.lineTo(x - ((timeSec * speedL) % waveStep), wy);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // Shimmering water reflection streaks
    ctx.fillStyle = grade.highlightTint;
    for (let st = 0; st < 14; st++) {
      const sy = horizonY + sc(8) + st * (h * 0.02);
      const sw = Math.max(sc(18), sc(140 - st * 7) + Math.sin(timeSec * 3 + st) * sc(20));
      const sx = sunX - sw / 2 + Math.sin(timeSec * 2 + st * 1.4) * sc(14);
      ctx.fillRect(sx, sy, sw, sc(2.5));
    }
    ctx.restore();
  } else {
    // CITYSCAPE or INDUSTRIAL — 3-layer architectural parallax skyline with animated lights / plumes
    const isIndustrial = setting === 'industrial';
    ctx.save();

    // Far silhouette layer (0.25x parallax)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    const farCount = 16;
    const farW = (w * 1.4) / farCount;
    for (let i = -2; i < farCount + 2; i++) {
      const bx = i * farW - cameraPan * 0.25;
      const bh = h * (0.1 + ((Math.abs(Math.sin(i * 2.31)) * 0.22)));
      ctx.fillRect(bx, horizonY - bh, farW * 0.84, bh + h * 0.36);
    }

    // Mid architectural layer (0.55x parallax)
    const midCount = 13;
    const midW = (w * 1.45) / midCount;
    for (let i = -2; i < midCount + 2; i++) {
      const bx = i * midW - cameraPan * 0.55;
      const bh = h * (0.14 + Math.abs(Math.cos(i * 1.73 + 0.4)) * 0.28);
      const bw = midW * (isIndustrial ? 0.62 : 0.78);
      const by = horizonY - bh;

      ctx.fillStyle = 'rgba(11, 16, 24, 0.86)';
      ctx.fillRect(bx, by, bw, bh + h * 0.4);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = sc(1);
      ctx.strokeRect(bx, by, bw, bh);

      if (isIndustrial) {
        // Refinery flare stack + animated glowing ember plume
        if (i % 3 === 0) {
          const sx = bx + bw * 0.5;
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(sx - sc(4), by - sc(36), sc(8), sc(36));
          const flicker = 0.65 + 0.35 * Math.sin(timeSec * 14 + i);
          const flare = ctx.createRadialGradient(sx, by - sc(40), sc(2), sx, by - sc(40), sc(26) * flicker);
          flare.addColorStop(0, '#FEF08A');
          flare.addColorStop(0.4, grade.accent);
          flare.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = flare;
          ctx.beginPath();
          ctx.arc(sx, by - sc(40), sc(26) * flicker, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Illuminated animated building window grid
        const cols = Math.max(2, Math.floor(bw / sc(16)));
        const rows = Math.max(3, Math.floor(bh / sc(20)));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const hash = Math.sin(i * 31.7 + r * 17.3 + c * 7.1);
            if (hash > 0.2) {
              const pulse = 0.45 + 0.35 * Math.sin(timeSec * 1.5 + i + r);
              ctx.fillStyle = hash > 0.72
                ? grade.accent
                : `rgba(226, 232, 240, ${(pulse * 0.5).toFixed(2)})`;
              ctx.fillRect(bx + sc(7) + c * ((bw - sc(14)) / cols), by + sc(10) + r * sc(16), sc(6), sc(4));
            }
          }
        }
      }
    }

    // Foreground sweeping light trails along horizon avenue (1.0x parallax)
    const roadY = horizonY + sc(12);
    const trailSpan = w + sc(200);
    for (let t = 0; t < 6; t++) {
      const dir = t % 2 === 0 ? 1 : -1;
      const laneY = roadY + t * sc(5);
      const streakW = sc(58 + (t % 3) * 34);
      const sx =
        (((timeSec * sc(160 + t * 38) * speed * dir + sc(t * 230)) % trailSpan) + trailSpan) % trailSpan -
        sc(100);
      const sGrad = ctx.createLinearGradient(sx, laneY, sx + streakW * dir, laneY);
      sGrad.addColorStop(0, 'rgba(255,255,255,0)');
      sGrad.addColorStop(1, dir > 0 ? grade.accent : '#F8FAFC');
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = sc(2.2);
      ctx.beginPath();
      ctx.moveTo(sx, laneY);
      ctx.lineTo(sx + streakW * dir, laneY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Optional 2.5D floating documentary photo frame on right (when scene has a photo)
  const hasPhoto = Boolean(primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0);
  const headlineAreaW = hasPhoto && w > h ? w * 0.52 : w * 0.84;

  if (hasPhoto && primaryImg) {
    const enterP = easeOutCubic(clamp((timeSec - sync.firstVoicedSec + 0.04) / 0.2, 0, 1));
    const cardW = w > h ? w * 0.31 : w * 0.56;
    const cardH = w > h ? h * 0.38 : h * 0.25;
    const cardX = w > h ? w * 0.62 - cameraPan * 0.14 : (w - cardW) / 2;
    const cardY = (w > h ? h * 0.17 : h * 0.32) + Math.sin(timeSec * 1.1) * sc(5) + (1 - enterP) * sc(24);

    ctx.save();
    ctx.globalAlpha = enterP;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = sc(32);
    ctx.shadowOffsetY = sc(14);
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, sc(12));
    ctx.fillStyle = '#090C11';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = enterP;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, sc(12));
    ctx.clip();
    drawCoverImage(ctx, primaryImg, cardX, cardY, cardW, cardH, 1.04 + progress * 0.08, (progress - 0.5) * 0.03, 0, 0.3);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = enterP;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = sc(1.5);
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, sc(12));
    ctx.stroke();
    ctx.restore();
  }

  // Editorial kinetic headline synced directly to voice onset
  const enterH = easeOutCubic(clamp((timeSec - sync.firstVoicedSec + 0.04) / 0.18, 0, 1));
  ctx.save();
  ctx.globalAlpha = enterH;
  const hSize = Math.round(clamp(Math.min(w, h) * 0.068, sc(24), sc(52)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = w > h && hasPhoto ? 'left' : 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = sc(18);
  const hx = w > h && hasPhoto ? w * 0.065 : w * 0.5;
  const hy = h * 0.16 + (1 - enterH) * sc(16);
  const hLines = wrapLines(ctx, cfg.headline, headlineAreaW, 2);
  hLines.forEach((ln, idx) => {
    ctx.fillText(ln, hx, hy + idx * hSize * 1.14);
  });
  // Animated accent bar beneath headline
  ctx.shadowBlur = 0;
  ctx.fillStyle = grade.accent;
  const barW = Math.min(sc(110), w * 0.14) * enterH;
  ctx.fillRect(
    w > h && hasPhoto ? hx : hx - barW / 2,
    hy + hLines.length * hSize * 1.14 + sc(10),
    barW,
    sc(3.5),
  );
  ctx.restore();

  // Progressive animated beat rail above subtitle safe zone
  drawProgressiveBeatRail(ctx, w, h, cfg.beats, timeSec, sync, grade.accent, 0.71);
}

/* ============================================================================
 * 2. JOURNEY MAP — Animated Topographic Route, Moving Beacon & Milestone Pins
 * ========================================================================== */
function renderJourneyMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const progress = sync.speechProgress;
  const grade = getCinematicGrade(mood);
  const speed = intensityFactor(cfg.intensity);
  const panX = (progress - 0.5) * w * 0.07 * speed;
  const panY = Math.sin(progress * Math.PI) * h * -0.025;

  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.14);

  ctx.save();
  ctx.translate(-panX, -panY);

  // Subtle cartographic lat/lon grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
  ctx.lineWidth = sc(1);
  const gridStep = Math.max(sc(48), Math.round(Math.min(w, h) * 0.095));
  for (let gx = -gridStep; gx < w + gridStep * 2; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, -sc(40));
    ctx.lineTo(gx, h + sc(40));
    ctx.stroke();
  }
  for (let gy = -gridStep; gy < h + gridStep * 2; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(-sc(40), gy);
    ctx.lineTo(w + sc(40), gy);
    ctx.stroke();
  }

  // Stylized topographic contour rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  for (let c = 0; c < 4; c++) {
    ctx.beginPath();
    ctx.ellipse(
      w * (0.28 + c * 0.16),
      h * (0.44 + (c % 2 === 0 ? -0.06 : 0.07)),
      w * (0.14 + c * 0.05),
      h * (0.09 + c * 0.04),
      0.24 * c,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  // Animated route curve from Origin -> Midpoint -> Destination
  const p0 = { x: w * 0.16, y: h * 0.56 };
  const p1 = { x: w * 0.48, y: h * 0.27 };
  const p2 = { x: w * 0.84, y: h * 0.48 };

  const routePt = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    };
  };

  // Faint planned dotted route preview
  ctx.save();
  ctx.setLineDash([sc(7), sc(7)]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = sc(2.2);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
  ctx.stroke();
  ctx.restore();

  // Actively drawn glowing journey path locked to active speech
  const travelT = easeInOutCubic(progress);
  const steps = 48;
  ctx.save();
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(4);
  ctx.shadowColor = grade.accent;
  ctx.shadowBlur = sc(16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let s = 0; s <= steps; s++) {
    const t = (s / steps) * travelT;
    const pt = routePt(t);
    if (s === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
  ctx.restore();

  // Origin, Midpoint, Destination pins triggered on spoken beats
  const midPt = routePt(0.5);
  const winCount = sync.beatWindows.length;
  const pins = [
    {
      pt: p0,
      label: cfg.routeFrom || cfg.beats[0] || 'Origin',
      triggerSec: sync.beatWindows[0]?.startSec ?? sync.firstVoicedSec,
    },
    {
      pt: midPt,
      label: cfg.beats[1] || 'Milestone',
      triggerSec: sync.beatWindows[Math.min(1, winCount - 1)]?.startSec ?? sync.firstVoicedSec,
    },
    {
      pt: p2,
      label: cfg.routeTo || cfg.beats[2] || 'Destination',
      triggerSec: sync.beatWindows[Math.min(2, winCount - 1)]?.startSec ?? sync.lastVoicedSec * 0.78,
    },
  ];

  pins.forEach((pin, idx) => {
    const active = timeSec >= pin.triggerSec - 0.03;
    const pop = easeOutBack(clamp((timeSec - pin.triggerSec + 0.04) / 0.16, 0, 1));
    ctx.save();
    // Pulsing radar ring on active pin
    if (active) {
      const pulse = (timeSec * 1.1 + idx * 0.4) % 1;
      ctx.strokeStyle = grade.accent;
      ctx.globalAlpha = (1 - pulse) * 0.65;
      ctx.lineWidth = sc(2);
      ctx.beginPath();
      ctx.arc(pin.pt.x, pin.pt.y, sc(10) + pulse * sc(28), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = active ? 1 : 0.45;
    ctx.fillStyle = active ? grade.accent : '#64748B';
    ctx.beginPath();
    ctx.arc(pin.pt.x, pin.pt.y, sc(7.5) * Math.max(0.7, pop), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pin.pt.x, pin.pt.y, sc(3), 0, Math.PI * 2);
    ctx.fill();

    // Clean pin label tag
    const lblSize = Math.round(clamp(Math.min(w, h) * 0.025, sc(12), sc(18)));
    ctx.font = `700 ${lblSize}px "Plus Jakarta Sans", sans-serif`;
    const lbl = pin.label.length > 22 ? `${pin.label.slice(0, 21)}…` : pin.label;
    const tw = ctx.measureText(lbl).width;
    const lx = clamp(pin.pt.x - tw / 2 - sc(12), sc(24), w - tw - sc(48));
    const ly = idx === 1 ? pin.pt.y - sc(44) : pin.pt.y + sc(18);

    ctx.fillStyle = 'rgba(10, 14, 21, 0.85)';
    drawRoundedRectPath(ctx, lx, ly, tw + sc(24), lblSize + sc(14), sc(6));
    ctx.fill();
    ctx.strokeStyle = active ? grade.accent : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = sc(1.2);
    drawRoundedRectPath(ctx, lx, ly, tw + sc(24), lblSize + sc(14), sc(6));
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, lx + sc(12), ly + (lblSize + sc(14)) / 2);
    ctx.restore();
  });

  // Moving directional travel arrow along the curve
  const curPt = routePt(travelT);
  const aheadPt = routePt(Math.min(1, travelT + 0.02));
  const heading = Math.atan2(aheadPt.y - curPt.y, aheadPt.x - curPt.x);
  ctx.save();
  ctx.translate(curPt.x, curPt.y);
  ctx.rotate(heading);
  ctx.scale(resScale, resScale);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = grade.accent;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-9, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // Headline header + progressive beat bar
  const hEnter = easeOutCubic(clamp((timeSec - sync.firstVoicedSec + 0.04) / 0.18, 0, 1));
  ctx.save();
  ctx.globalAlpha = hEnter;
  const hSize = Math.round(clamp(Math.min(w, h) * 0.052, sc(20), sc(38)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, w * 0.5, h * 0.075, w * 0.78);
  ctx.restore();

  drawProgressiveBeatRail(ctx, w, h, cfg.beats, timeSec, sync, grade.accent, 0.72);
}

/* ============================================================================
 * 3. GROWTH CURVE — Live Animated Data Trajectory, Rising Bars & Counter
 * ========================================================================== */
function animateMetricString(startStr: string | undefined, endStr: string | undefined, t: number): string {
  const target = (endStr || '').trim();
  if (!target) return '';
  const match = target.match(/^([^0-9.-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!match) return target;

  const prefix = match[1];
  const rawEnd = Number(match[2].replace(/,/g, ''));
  const suffix = match[3];
  const hasComma = match[2].includes(',');
  const decimals = match[2].includes('.') ? match[2].split('.')[1].length : 0;

  // A signed target ("-18.8%", "+26%") is a change versus zero, so the counter must run
  // 0 -> -18.8, never 100 -> -18.8 (which flashed "95.8%" on a figure that should only fall).
  const endIsDelta = match[2].startsWith('-') || prefix.includes('+');

  let rawStart = 0;
  if (startStr && !endIsDelta) {
    const sm = startStr.match(/-?\d[\d,]*(?:\.\d+)?/);
    // A year label ("1996") is an axis caption, not a value to count up from.
    if (sm && !/^(?:19|20)\d\d$/.test(sm[0])) rawStart = Number(sm[0].replace(/,/g, ''));
  }

  const val = lerp(rawStart, rawEnd, easeOutCubic(t));
  let formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
  if (hasComma) {
    const parts = formatted.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-US');
    formatted = parts.join('.');
  }
  return `${prefix}${formatted}${suffix}`;
}

function renderGrowthCurve(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.14);

  const chartX = w * 0.1;
  const chartW = w * 0.8;
  const chartTop = h * 0.28;
  const chartBottom = h * 0.65;
  const chartH = chartBottom - chartTop;

  // Horizontal subtle gridlines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = sc(1);
  for (let i = 0; i <= 4; i++) {
    const gy = chartTop + (chartH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(chartX, gy);
    ctx.lineTo(chartX + chartW, gy);
    ctx.stroke();
  }

  // Smooth S-curve + exponential surge trajectory (mirrored into a decline when the metric falls)
  const trend = resolveMetricTrend(cfg);
  const sampleY = (u: number) => {
    const rise = Math.pow(u, 1.55) * 0.78 + Math.sin(u * Math.PI * 1.5) * 0.06 + u * 0.18;
    const curve = trend === 'down' ? 1 - rise : rise;
    return chartBottom - clamp(curve, 0.04, 0.96) * chartH;
  };

  const drawProg = easeInOutCubic(sync.speechProgress);

  // Background rising milestone bars
  const barCount = 8;
  const barGap = chartW / barCount;
  for (let i = 0; i < barCount; i++) {
    const u = (i + 0.5) / barCount;
    const barEnter = easeOutCubic(clamp((drawProg - u * 0.7) / 0.25, 0, 1));
    const targetH = (chartBottom - sampleY(u)) * 0.72 * barEnter;
    const bx = chartX + i * barGap + barGap * 0.22;
    const bw = barGap * 0.56;
    const bGrad = ctx.createLinearGradient(0, chartBottom - targetH, 0, chartBottom);
    bGrad.addColorStop(0, grade.highlightTint);
    bGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    ctx.fillStyle = bGrad;
    drawRoundedRectPath(ctx, bx, chartBottom - targetH, bw, Math.max(sc(2), targetH), sc(4));
    ctx.fill();
  }

  // Luminous gradient area beneath curve
  const segs = 56;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(chartX, chartBottom);
  let tipX = chartX;
  let tipY = sampleY(0);
  for (let s = 0; s <= segs; s++) {
    const u = (s / segs) * drawProg;
    const px = chartX + u * chartW;
    const py = sampleY(u);
    ctx.lineTo(px, py);
    tipX = px;
    tipY = py;
  }
  ctx.lineTo(tipX, chartBottom);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, chartTop, 0, chartBottom);
  areaGrad.addColorStop(0, grade.rayColor);
  areaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = areaGrad;
  ctx.fill();

  // Crisp glowing curve stroke
  ctx.beginPath();
  for (let s = 0; s <= segs; s++) {
    const u = (s / segs) * drawProg;
    const px = chartX + u * chartW;
    const py = sampleY(u);
    if (s === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(4.2);
  ctx.shadowColor = grade.accent;
  ctx.shadowBlur = sc(18);
  ctx.stroke();
  ctx.restore();

  // Glowing live tip spark orb
  const pulse = 1 + Math.sin(timeSec * 8) * 0.16;
  ctx.save();
  ctx.fillStyle = grade.accent;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  ctx.arc(tipX, tipY, sc(16) * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(tipX, tipY, sc(6), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Top-left kinetic headline + top-right live animated counter
  const hSize = Math.round(clamp(Math.min(w, h) * 0.052, sc(20), sc(40)));
  ctx.save();
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, chartX, h * 0.085, chartW * 0.56);

  const metricText = animateMetricString(cfg.metricStart, cfg.metricEnd || '100%', drawProg);
  if (metricText) {
    const mSize = Math.round(clamp(Math.min(w, h) * 0.074, sc(28), sc(56)));
    ctx.font = `700 ${mSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = grade.accent;
    ctx.textAlign = 'right';
    ctx.shadowColor = grade.accent;
    ctx.shadowBlur = sc(16);
    ctx.fillText(metricText, chartX + chartW, h * 0.072, chartW * 0.42);
  }
  ctx.restore();

  // Axis start/end labels
  ctx.save();
  const axSize = Math.round(clamp(Math.min(w, h) * 0.02, sc(11), sc(15)));
  ctx.font = `600 ${axSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
  ctx.textBaseline = 'top';
  if (cfg.metricStart) {
    ctx.textAlign = 'left';
    ctx.fillText(cfg.metricStart, chartX, chartBottom + sc(8));
  }
  if (cfg.metricEnd) {
    ctx.textAlign = 'right';
    ctx.fillText(cfg.metricEnd, chartX + chartW, chartBottom + sc(8));
  }
  ctx.restore();

  drawProgressiveBeatRail(ctx, w, h, cfg.beats, timeSec, sync, grade.accent, 0.75);
}

/* ============================================================================
 * 4. TIMELINE REEL — Moving Horizontal Chronological Track & Playhead Beam
 * ========================================================================== */
function renderTimelineReel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.2);

  const beats = cfg.beats.length > 0 ? cfg.beats : ['Chapter One', 'Turning Point', 'Breakthrough'];
  const trackY = h * 0.56;
  const centerX = w * 0.5;
  const spacing = Math.max(sc(240), w * 0.44);

  // Smooth scroll from beat 0 -> final beat aligned to spoken beat windows
  const scrollIndex = sync.activeBeatFloat;

  // Headline at top center
  const hSize = Math.round(clamp(Math.min(w, h) * 0.052, sc(20), sc(40)));
  ctx.save();
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, centerX, h * 0.085, w * 0.84);
  ctx.restore();

  // Horizontal timeline spine + moving ruler ticks
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = sc(2);
  ctx.beginPath();
  ctx.moveTo(0, trackY);
  ctx.lineTo(w, trackY);
  ctx.stroke();

  const tickStep = sc(32);
  const tickShift = (scrollIndex * spacing) % tickStep;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = sc(1);
  for (let tx = -tickShift; tx < w + tickStep; tx += tickStep) {
    ctx.beginPath();
    ctx.moveTo(tx, trackY - sc(7));
    ctx.lineTo(tx, trackY + sc(7));
    ctx.stroke();
  }

  // Glowing center playhead beam
  const beamGrad = ctx.createLinearGradient(0, h * 0.19, 0, trackY + sc(26));
  beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
  beamGrad.addColorStop(0.5, grade.accent);
  beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = beamGrad;
  ctx.lineWidth = sc(2.5);
  ctx.beginPath();
  ctx.moveTo(centerX, h * 0.19);
  ctx.lineTo(centerX, trackY + sc(26));
  ctx.stroke();

  // Gliding milestone cards
  const cardW = Math.min(w * 0.38, sc(340));
  const cardH = Math.min(h * 0.25, sc(164));

  beats.forEach((beat, idx) => {
    const rel = idx - scrollIndex;
    const cx = centerX + rel * spacing;
    const dist = Math.abs(rel);
    if (cx + cardW < -sc(60) || cx - cardW > w + sc(60)) return;

    const focus = clamp(1 - dist * 0.85, 0.22, 1);
    const scale = lerp(0.84, 1.04, focus);

    // Node dot on spine
    ctx.save();
    ctx.fillStyle = focus > 0.65 ? grade.accent : '#64748B';
    ctx.beginPath();
    ctx.arc(cx, trackY, sc(focus > 0.65 ? 8 : 5), 0, Math.PI * 2);
    ctx.fill();

    // Vertical stem from spine to card
    ctx.strokeStyle = focus > 0.65 ? grade.accent : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = sc(1.6);
    ctx.beginPath();
    ctx.moveTo(cx, trackY - sc(8));
    ctx.lineTo(cx, trackY - sc(34));
    ctx.stroke();

    // Card transform
    ctx.translate(cx, trackY - sc(34) - (cardH * scale) / 2);
    ctx.scale(scale, scale);
    ctx.globalAlpha = focus;

    ctx.fillStyle = focus > 0.65 ? 'rgba(16, 22, 32, 0.92)' : 'rgba(11, 15, 22, 0.78)';
    drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(12));
    ctx.fill();

    ctx.strokeStyle = focus > 0.65 ? grade.accent : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = sc(focus > 0.65 ? 2 : 1);
    drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(12));
    ctx.stroke();

    // Step label
    const numSize = Math.round(clamp(cardH * 0.13, sc(12), sc(16)));
    ctx.font = `700 ${numSize}px "JetBrains Mono", monospace`;
    ctx.fillStyle = grade.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`BEAT ${String(idx + 1).padStart(2, '0')}`, 0, -cardH / 2 + sc(16));

    // Beat copy
    const bSize = Math.round(clamp(cardH * 0.18, sc(15), sc(25)));
    ctx.font = `700 ${bSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    const lines = wrapLines(ctx, beat, cardW - sc(36), 3);
    const lh = bSize * 1.22;
    const sy = -((lines.length - 1) * lh) / 2 + sc(8);
    ctx.textBaseline = 'middle';
    lines.forEach((ln, li) => {
      ctx.fillText(ln, 0, sy + li * lh);
    });

    ctx.restore();
  });

  // Start -> End era caption markers below spine
  ctx.save();
  const capSize = Math.round(clamp(Math.min(w, h) * 0.024, sc(12), sc(17)));
  ctx.font = `600 ${capSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.textBaseline = 'top';
  if (cfg.metricStart) {
    ctx.textAlign = 'left';
    ctx.fillText(cfg.metricStart, w * 0.06, trackY + sc(24));
  }
  if (cfg.metricEnd) {
    ctx.textAlign = 'right';
    ctx.fillText(cfg.metricEnd, w * 0.94, trackY + sc(24));
  }
  ctx.restore();
}

/* ============================================================================
 * 5. KINETIC BEATS — High-Retention Editorial Motion Typography & Visual Cards
 * ========================================================================== */
function renderKineticBeats(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  const speed = intensityFactor(cfg.intensity);
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.28);

  // Subtle moving geometric editorial frame lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = sc(1.2);
  const inset = Math.min(w, h) * 0.055;
  ctx.strokeRect(inset, inset, w - inset * 2, h * 0.72 - inset);
  ctx.restore();

  // Animated giant moving kinetic beat centerpiece locked strictly to spoken beat timings
  const beats = cfg.beats.length > 0 ? cfg.beats : [cfg.headline];
  const activeIdx = Math.min(beats.length - 1, sync.activeBeatIdx);
  const beatLocal = sync.beatLocalProgress;
  const activeWin = sync.beatWindows[activeIdx];
  const beatElapsed = activeWin ? Math.max(0, timeSec - activeWin.startSec) : 0;

  const enterT = easeOutBack(clamp(beatElapsed / 0.16, 0, 1));
  const exitFade = activeIdx < beats.length - 1 ? 1 - clamp((beatLocal - 0.9) / 0.1, 0, 1) : 1;

  // Top editorial kicker (headline)
  const kSize = Math.round(clamp(Math.min(w, h) * 0.028, sc(13), sc(21)));
  ctx.save();
  ctx.font = `600 ${kSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = grade.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline.toUpperCase(), w * 0.5, h * 0.12, w * 0.78);
  ctx.restore();

  // Active kinetic beat statement with smooth scale/drift choreography
  const activeBeat = beats[activeIdx];
  const driftX = (beatLocal - 0.5) * sc(18) * speed;
  const scale = lerp(0.92, 1.03, enterT) + beatLocal * 0.03;

  ctx.save();
  ctx.translate(w * 0.5 + driftX, h * 0.41);
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp(enterT, 0, 1) * exitFade;

  const mainSize = Math.round(clamp(Math.min(w, h) * 0.088, sc(30), sc(66)));
  ctx.font = `700 ${mainSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = sc(24);

  const lines = wrapLines(ctx, activeBeat, w * 0.76, 3);
  const lh = mainSize * 1.15;
  const sy = -((lines.length - 1) * lh) / 2;
  lines.forEach((ln, li) => {
    ctx.fillText(ln, 0, sy + li * lh);
  });

  // Animated underline reveal beneath active beat
  ctx.shadowBlur = 0;
  const ruleW = Math.min(w * 0.34, sc(240)) * clamp(enterT, 0, 1);
  ctx.fillStyle = grade.accent;
  ctx.fillRect(-ruleW / 2, sy + lines.length * lh * 0.55 + sc(16), ruleW, sc(4));
  ctx.restore();

  // Beat indicator segments cleanly positioned above subtitle area
  const segW = Math.min(sc(64), (w * 0.5) / beats.length);
  const segGap = sc(10);
  const totalSegW = beats.length * segW + (beats.length - 1) * segGap;
  const startX = (w - totalSegW) / 2;
  const segY = h * 0.66;

  for (let i = 0; i < beats.length; i++) {
    const sx = startX + i * (segW + segGap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    drawRoundedRectPath(ctx, sx, segY, segW, sc(4), sc(2));
    ctx.fill();

    if (i < activeIdx) {
      ctx.fillStyle = grade.accent;
      drawRoundedRectPath(ctx, sx, segY, segW, sc(4), sc(2));
      ctx.fill();
    } else if (i === activeIdx) {
      ctx.fillStyle = grade.accent;
      drawRoundedRectPath(ctx, sx, segY, Math.max(sc(4), segW * beatLocal), sc(4), sc(2));
      ctx.fill();
    }
  }
}

/* ============================================================================
 * 6. VERSUS CLASH — Animated Diagonal Showdown / Turning Point
 * ========================================================================== */
function renderVersusClash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const progress = sync.speechProgress;
  const grade = getCinematicGrade(mood);
  const enter = easeOutCubic(clamp((timeSec - sync.firstVoicedSec + 0.04) / 0.18, 0, 1));
  // Trigger diagonal clash shift when the turning-point / second-half beat starts speaking
  const contrastStart =
    sync.beatWindows[Math.min(sync.beatWindows.length - 1, Math.floor(sync.beatWindows.length / 2))]?.startSec ??
    lerp(sync.firstVoicedSec, sync.lastVoicedSec, 0.45);
  const shiftWin = easeInOutCubic(clamp((timeSec - contrastStart) / 0.34, 0, 1));
  const splitX = lerp(w * 0.5, w * 0.39, shiftWin);
  const slant = w * 0.065;

  // Left side (challenger / before / old era)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(splitX + slant, 0);
  ctx.lineTo(splitX - slant, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.clip();

  const leftGrad = ctx.createLinearGradient(0, 0, splitX + slant, h);
  leftGrad.addColorStop(0, '#10151F');
  leftGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, w, h);

  const leftTitle = cfg.metricStart || cfg.beats[0] || 'BEFORE';
  const lSize = Math.round(clamp(Math.min(w, h) * 0.066, sc(22), sc(48)));
  ctx.font = `700 ${lSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lx = (splitX * 0.5) - (1 - enter) * sc(60);
  const lLines = wrapLines(ctx, leftTitle, splitX * 0.78, 2);
  lLines.forEach((ln, li) => {
    ctx.fillText(ln, lx, h * 0.42 + (li - (lLines.length - 1) / 2) * lSize * 1.15);
  });
  ctx.restore();

  // Right side (vision / breakthrough / winner)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(splitX + slant, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(splitX - slant, h);
  ctx.closePath();
  ctx.clip();

  if (primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0) {
    drawCoverImage(ctx, primaryImg, splitX - slant, 0, w - splitX + slant, h, 1.06 + progress * 0.08, 0, 0, 0.28);
    ctx.fillStyle = 'rgba(9, 12, 18, 0.54)';
    ctx.fillRect(0, 0, w, h);
  } else {
    const rightGrad = ctx.createLinearGradient(splitX, 0, w, h);
    rightGrad.addColorStop(0, grade.baseMid);
    rightGrad.addColorStop(1, grade.baseDark);
    ctx.fillStyle = rightGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // Highlight sheen on winning side
  const sheen = ctx.createRadialGradient(
    splitX + (w - splitX) * 0.55,
    h * 0.36,
    sc(10),
    splitX + (w - splitX) * 0.55,
    h * 0.36,
    w * 0.48,
  );
  sheen.addColorStop(0, grade.rayColor);
  sheen.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  const rightTitle = cfg.metricEnd || cfg.beats[cfg.beats.length - 1] || 'BREAKTHROUGH';
  const rSize = Math.round(clamp(Math.min(w, h) * (0.072 + shiftWin * 0.012), sc(24), sc(54)));
  ctx.font = `700 ${rSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = grade.accent;
  ctx.shadowBlur = sc(18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const rx = splitX + (w - splitX) * 0.52 + (1 - enter) * sc(60);
  const rLines = wrapLines(ctx, rightTitle, (w - splitX) * 0.78, 2);
  rLines.forEach((ln, li) => {
    ctx.fillText(ln, rx, h * 0.42 + (li - (rLines.length - 1) / 2) * rSize * 1.15);
  });
  ctx.restore();

  // Animated luminous diagonal clash divider
  ctx.save();
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(4);
  ctx.shadowColor = grade.accent;
  ctx.shadowBlur = sc(22);
  ctx.beginPath();
  ctx.moveTo(splitX + slant, 0);
  ctx.lineTo(splitX - slant, h);
  ctx.stroke();

  // Center VS clash emblem
  const vsY = h * 0.42;
  const vsX = splitX + slant * (1 - (vsY / h) * 2);
  const pulse = 1 + Math.sin(timeSec * 6) * 0.06;
  ctx.shadowBlur = 0;
  ctx.translate(vsX, vsY);
  ctx.scale(pulse * enter, pulse * enter);
  ctx.fillStyle = '#0B0F16';
  ctx.beginPath();
  ctx.arc(0, 0, sc(26), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(2.5);
  ctx.stroke();
  ctx.font = `700 ${Math.round(sc(16))}px "Bricolage Grotesque", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', 0, sc(1));
  ctx.restore();

  // Top centered context headline
  ctx.save();
  const hSize = Math.round(clamp(Math.min(w, h) * 0.036, sc(15), sc(26)));
  ctx.font = `700 ${hSize}px "Plus Jakarta Sans", sans-serif`;
  const htw = Math.min(w * 0.7, ctx.measureText(cfg.headline).width + sc(36));
  ctx.fillStyle = 'rgba(9, 12, 18, 0.82)';
  drawRoundedRectPath(ctx, w * 0.5 - htw / 2, h * 0.065, htw, hSize + sc(18), sc(7));
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = sc(1);
  drawRoundedRectPath(ctx, w * 0.5 - htw / 2, h * 0.065, htw, hSize + sc(18), sc(7));
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.headline, w * 0.5, h * 0.065 + (hSize + sc(18)) / 2, htw - sc(20));
  ctx.restore();

  drawProgressiveBeatRail(ctx, w, h, cfg.beats, timeSec, sync, grade.accent, 0.72);
}

/* ============================================================================
 * 7. PHOTO COLLAGE DRIFT — Multi-Shot 2.5D Moving Documentary Filmstrip
 * ========================================================================== */
function renderPhotoCollageDrift(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  scenePhotos: HTMLImageElement[],
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const progress = sync.speechProgress;
  const grade = getCinematicGrade(mood);
  const speed = intensityFactor(cfg.intensity);
  const leadImg = scenePhotos[0] ?? null;

  drawStoryBackdrop(ctx, w, h, mood, timeSec, leadImg, 0.25);

  // Build 3 moving documentary frames focused sequentially on each spoken beat
  const frameCount = 3;
  const baseW = w > h ? w * 0.34 : w * 0.64;
  const baseH = w > h ? h * 0.44 : h * 0.3;
  const gap = baseW * 0.18;
  const totalStrip = frameCount * baseW + (frameCount - 1) * gap;
  const startOffset = w * 0.5 - baseW * 0.5;
  const endOffset = w * 0.5 - (totalStrip - baseW * 0.5);
  const beatSpan = Math.max(1, sync.beatWindows.length - 1);
  const frameFocusProgress = clamp(sync.activeBeatFloat / beatSpan, 0, 1);
  const driftX = lerp(startOffset, endOffset, frameFocusProgress);

  // Subtle horizontal cinema filmstrip track bars
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fillRect(0, h * 0.17, w, sc(3));
  ctx.fillRect(0, h * 0.67, w, sc(3));

  for (let i = 0; i < frameCount; i++) {
    const img = scenePhotos[i % Math.max(1, scenePhotos.length)] ?? null;
    const fx = driftX + i * (baseW + gap);
    const centerDist = Math.abs(fx + baseW / 2 - w * 0.5) / (w * 0.55);
    const focus = clamp(1 - centerDist * 0.72, 0.32, 1);
    const scale = lerp(0.88, 1.05, focus);
    const tilt = (i - 1) * 0.022 * (1 - focus * 0.6) * speed;
    const fy = h * 0.41 + Math.sin(timeSec * 0.9 + i * 1.6) * sc(5);

    ctx.save();
    ctx.translate(fx + baseW / 2, fy);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.4 + focus * 0.6;

    // Cinema shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = sc(32);
    ctx.shadowOffsetY = sc(14);
    drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, sc(10));
    ctx.fillStyle = '#090C11';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Clipped photo or editorial card inside frame
    ctx.save();
    drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, sc(10));
    ctx.clip();
    if (img && img.complete && img.naturalWidth > 0) {
      drawCoverImage(
        ctx,
        img,
        -baseW / 2,
        -baseH / 2,
        baseW,
        baseH,
        1.05 + focus * 0.07,
        (progress - 0.5) * 0.04 * (i % 2 === 0 ? 1 : -1),
        0,
        0.32,
      );
    } else {
      const fGrad = ctx.createLinearGradient(-baseW / 2, -baseH / 2, baseW / 2, baseH / 2);
      fGrad.addColorStop(0, grade.baseMid);
      fGrad.addColorStop(1, grade.baseDark);
      ctx.fillStyle = fGrad;
      ctx.fillRect(-baseW / 2, -baseH / 2, baseW, baseH);
    }

    // Bottom frame caption scrim
    const beatText = cfg.beats[i] || cfg.headline;
    if (beatText) {
      const capGrad = ctx.createLinearGradient(0, baseH * 0.14, 0, baseH / 2);
      capGrad.addColorStop(0, 'rgba(0,0,0,0)');
      capGrad.addColorStop(1, 'rgba(0,0,0,0.85)');
      ctx.fillStyle = capGrad;
      ctx.fillRect(-baseW / 2, baseH * 0.14, baseW, baseH * 0.36);

      const cSize = Math.round(clamp(baseW * 0.046, sc(12), sc(18)));
      ctx.font = `600 ${cSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(beatText, -baseW / 2 + sc(14), baseH / 2 - sc(12), baseW - sc(28));
    }
    ctx.restore();

    // Crisp frame border highlighted when centered in focus
    ctx.strokeStyle = focus > 0.72 ? grade.accent : 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = sc(focus > 0.72 ? 2.2 : 1.2);
    drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, sc(10));
    ctx.stroke();

    ctx.restore();
  }

  // Editorial header at top
  ctx.save();
  const hSize = Math.round(clamp(Math.min(w, h) * 0.044, sc(18), sc(34)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, w * 0.5, h * 0.068, w * 0.8);
  ctx.restore();
}

/* ============================================================================
 * 8. SPOTLIGHT REVEAL — Investigative Dossier, Highlighter & Evidence Thread
 * ========================================================================== */
function renderSpotlightReveal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const progress = sync.speechProgress;
  const grade = getCinematicGrade(mood);
  const speed = intensityFactor(cfg.intensity);
  const camX = (progress - 0.5) * w * 0.045 * speed;
  const camY = Math.sin(progress * Math.PI) * h * -0.02;

  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.12);

  ctx.save();
  ctx.translate(-camX, -camY);

  // Subtle investigative corkboard / archival dot matrix
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  const dotStep = sc(36);
  for (let dx = sc(20); dx < w + sc(40); dx += dotStep) {
    for (let dy = sc(20); dy < h * 0.76; dy += dotStep) {
      ctx.fillRect(dx, dy, sc(1.5), sc(1.5));
    }
  }

  const isWide = w >= h;
  const docX = isWide ? w * 0.08 : w * 0.08;
  const docY = isWide ? h * 0.14 : h * 0.11;
  const docW = isWide ? w * 0.48 : w * 0.84;
  const docH = isWide ? h * 0.54 : h * 0.34;

  // Archival editorial briefing sheet with animated highlighted beats
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = sc(32);
  ctx.shadowOffsetY = sc(14);
  drawRoundedRectPath(ctx, docX, docY, docW, docH, sc(10));
  ctx.fillStyle = '#F5F1E8';
  ctx.fill();
  ctx.restore();

  // Top editorial rule & headline on archival paper
  ctx.save();
  const hSize = Math.round(clamp(docW * 0.058, sc(17), sc(30)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, docX + sc(24), docY + sc(22), docW - sc(48));

  ctx.fillStyle = '#111827';
  ctx.fillRect(docX + sc(24), docY + sc(26) + hSize + sc(6), docW - sc(48), sc(2));

  // Progressive animated yellow/amber highlighter strokes locked to each spoken beat window
  const beats = cfg.beats.length > 0 ? cfg.beats : ['Key Evidence', 'Turning Point', 'Outcome'];
  const bSize = Math.round(clamp(docW * 0.036, sc(13), sc(21)));
  ctx.font = `600 ${bSize}px "Plus Jakarta Sans", sans-serif`;

  const rowStartY = docY + sc(26) + hSize + sc(24);
  const rowStep = Math.min(sc(54), (docH - (hSize + sc(62))) / Math.max(1, beats.length));

  beats.slice(0, 3).forEach((beat, idx) => {
    const ry = rowStartY + idx * rowStep;
    const win = sync.beatWindows[Math.min(idx, sync.beatWindows.length - 1)];
    const sweepStart = win ? win.startSec : sync.firstVoicedSec;
    const sweepDur = win ? Math.max(0.22, (win.endSec - win.startSec) * 0.72) : 0.4;
    const sweepT = easeOutCubic(clamp((timeSec - sweepStart) / sweepDur, 0, 1));
    const maxW = docW - sc(56);
    const measuredW = Math.min(maxW, ctx.measureText(beat).width + sc(14));

    // Animated highlighter marker sweep
    if (sweepT > 0.01) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.56)';
      ctx.fillRect(docX + sc(22), ry - sc(3), measuredW * sweepT, bSize + sc(8));
    }

    ctx.fillStyle = '#1F2937';
    ctx.fillText(beat, docX + sc(28), ry, maxW);
  });
  ctx.restore();

  // Pinned photo / evidence card on right (or below on vertical) + animated connecting string
  const cardW = isWide ? w * 0.3 : w * 0.62;
  const cardH = isWide ? h * 0.44 : h * 0.24;
  const cardX = isWide ? w * 0.63 : w * 0.2;
  const cardY = isWide ? h * 0.19 : h * 0.48;

  // Animated crimson/amber thread linking dossier to photo pin
  const pinA = { x: docX + docW - sc(22), y: docY + sc(24) };
  const pinB = { x: cardX + cardW * 0.5, y: cardY + sc(12) };
  const threadT = easeInOutCubic(clamp(progress / 0.35, 0, 1));
  ctx.save();
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(2.4);
  ctx.beginPath();
  ctx.moveTo(pinA.x, pinA.y);
  ctx.quadraticCurveTo(
    (pinA.x + pinB.x) / 2,
    Math.min(pinA.y, pinB.y) - sc(24),
    lerp(pinA.x, pinB.x, threadT),
    lerp(pinA.y, pinB.y, threadT),
  );
  ctx.stroke();

  // Pinned photo polaroid card
  ctx.translate(cardX + cardW / 2, cardY + cardH / 2);
  ctx.rotate(0.035);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
  ctx.shadowBlur = sc(28);
  ctx.shadowOffsetY = sc(12);
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(6));
  ctx.fill();
  ctx.shadowBlur = 0;

  const pad = sc(10);
  const photoH = cardH - pad * 2 - sc(26);
  ctx.save();
  drawRoundedRectPath(ctx, -cardW / 2 + pad, -cardH / 2 + pad, cardW - pad * 2, photoH, sc(3));
  ctx.clip();
  if (primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0) {
    drawCoverImage(ctx, primaryImg, -cardW / 2 + pad, -cardH / 2 + pad, cardW - pad * 2, photoH, 1.05 + progress * 0.08, 0, 0, 0.25);
  } else {
    ctx.fillStyle = grade.baseMid;
    ctx.fillRect(-cardW / 2 + pad, -cardH / 2 + pad, cardW - pad * 2, photoH);
  }
  ctx.restore();

  // Polaroid footer stamp
  ctx.font = `600 ${Math.round(sc(12))}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((cfg.metricEnd || cfg.headline).slice(0, 26), 0, cardH / 2 - sc(16));
  ctx.restore();

  // Red/amber pushpins
  [pinA, pinB].forEach((p) => {
    ctx.fillStyle = grade.accent;
    ctx.beginPath();
    ctx.arc(p.x, p.y, sc(6.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(p.x - sc(1.5), p.y - sc(1.5), sc(2), 0, Math.PI * 2);
    ctx.fill();
  });

  // Moving investigative spotlight cone drifting smoothly across the evidence desk
  const spotX = lerp(w * 0.24, w * 0.76, easeInOutCubic(progress));
  const spotY = h * 0.38 + Math.sin(timeSec * 1.2) * h * 0.05;
  const spotGrad = ctx.createRadialGradient(spotX, spotY, Math.min(w, h) * 0.08, spotX, spotY, Math.min(w, h) * 0.54);
  spotGrad.addColorStop(0, 'rgba(255, 248, 225, 0.09)');
  spotGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = spotGrad;
  ctx.fillRect(-w * 0.1, -h * 0.1, w * 1.2, h * 1.2);

  ctx.restore();
}

/**
 * Main entry point: renders any Moving Visual Storytelling scene at crisp 60fps.
 */

/* ============================================================================
 * 9. ANIMATED BAR & LINE CHART RENDERER (Multi-point JSON / KV data arrays)
 * ========================================================================== */
function renderBarLineChart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.14);

  const pts = parseChartDataPoints(cfg.chartData, cfg.beats);
  const maxVal = Math.max(1, ...pts.map((p) => Math.abs(p.value)));
  const chartX = w * 0.1;
  const chartW = w * 0.8;
  const chartTop = h * 0.25;
  const chartBottom = h * 0.68;
  const chartH = chartBottom - chartTop;
  const prog = easeInOutCubic(sync.speechProgress);

  // Headline
  ctx.save();
  const hSize = Math.round(clamp(Math.min(w, h) * 0.05, sc(20), sc(38)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, chartX, h * 0.08, chartW);
  ctx.restore();

  // Horizontal gridlines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = sc(1);
  for (let i = 0; i <= 4; i++) {
    const gy = chartTop + (chartH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(chartX, gy);
    ctx.lineTo(chartX + chartW, gy);
    ctx.stroke();
  }

  const slotW = chartW / Math.max(1, pts.length);
  const barW = Math.min(sc(72), slotW * 0.48);
  const linePts: Array<{ x: number; y: number }> = [];

  pts.forEach((pt, idx) => {
    const u = idx / Math.max(1, pts.length);
    const localEnter = easeOutCubic(clamp((prog - u * 0.55) / 0.35, 0, 1));
    const normH = (Math.max(0, pt.value) / maxVal) * chartH * 0.9 * localEnter;
    const cx = chartX + idx * slotW + slotW * 0.5;
    const by = chartBottom - normH;
    linePts.push({ x: cx, y: by });

    const bGrad = ctx.createLinearGradient(0, by, 0, chartBottom);
    bGrad.addColorStop(0, grade.accent);
    bGrad.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = bGrad;
    drawRoundedRectPath(ctx, cx - barW / 2, by, barW, Math.max(sc(2), normH), sc(6));
    ctx.fill();

    // Value label above bar
    ctx.font = `700 ${Math.round(sc(13))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    if (localEnter > 0.2) {
      ctx.fillText(String(Math.round(pt.value * localEnter)), cx, by - sc(6));
    }

    // X-axis label
    ctx.font = `600 ${Math.round(sc(12))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(203,213,225,0.82)';
    ctx.textBaseline = 'top';
    ctx.fillText(pt.label.slice(0, 12), cx, chartBottom + sc(10));
  });

  // Animated trend line connecting bar peaks
  if (linePts.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = sc(2.6);
    ctx.shadowColor = grade.accent;
    ctx.shadowBlur = sc(12);
    ctx.beginPath();
    linePts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    linePts.forEach((p) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(p.x, p.y, sc(4.5), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

/* ============================================================================
 * 10. PIE / DONUT BREAKDOWN TEMPLATE (Animated Arc Sweeps)
 * ========================================================================== */
function renderPieDonut(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.14);

  const slices = parsePieSlices(cfg.chartData, cfg.beats);
  const total = Math.max(1, slices.reduce((s, x) => s + x.value, 0));
  const sweepProgress = easeInOutCubic(sync.speechProgress);

  // Headline
  const hSize = Math.round(clamp(Math.min(w, h) * 0.05, sc(20), sc(38)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, w * 0.5, h * 0.08, w * 0.84);

  const isWide = w >= h;
  const cx = isWide ? w * 0.36 : w * 0.5;
  const cy = isWide ? h * 0.5 : h * 0.4;
  const radius = Math.min(w, h) * (isWide ? 0.23 : 0.19);
  const thickness = radius * 0.36;

  let startAngle = -Math.PI / 2;
  const maxSweep = Math.PI * 2 * Math.max(0.05, sweepProgress);
  let sweptSoFar = 0;

  slices.forEach((slice) => {
    const sliceAngle = (slice.value / total) * Math.PI * 2;
    const drawAngle = Math.max(0, Math.min(sliceAngle, maxSweep - sweptSoFar));
    if (drawAngle > 0.005) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + drawAngle);
      ctx.strokeStyle = slice.color;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.restore();
    }
    startAngle += sliceAngle;
    sweptSoFar += sliceAngle;
  });

  // Center metric
  ctx.font = `700 ${Math.round(sc(22))}px "Bricolage Grotesque", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.metricEnd || '100%', cx, cy);

  // Legend list
  const legX = isWide ? w * 0.6 : w * 0.16;
  const legY = isWide ? h * 0.34 : h * 0.62;
  const rowH = sc(34);
  slices.forEach((slice, idx) => {
    const ry = legY + idx * rowH;
    const pct = Math.round((slice.value / total) * 100);
    ctx.fillStyle = slice.color;
    drawRoundedRectPath(ctx, legX, ry - sc(7), sc(14), sc(14), sc(3));
    ctx.fill();
    ctx.font = `600 ${Math.round(sc(15))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${slice.label} — ${pct}%`, legX + sc(22), ry);
  });
}

/* ============================================================================
 * 11. NEWSPAPER / HEADLINE CLIPPING CARD (Yellow Marker Sweep)
 * ========================================================================== */
function renderNewsClipping(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.22);

  const enter = easeOutCubic(clamp((timeSec - sync.firstVoicedSec + 0.05) / 0.25, 0, 1));
  const cardW = Math.min(w * 0.78, sc(760));
  const cardH = Math.min(h * 0.56, sc(380));
  const cx = w * 0.5;
  const cy = h * 0.45;

  ctx.save();
  ctx.translate(cx, cy + (1 - enter) * sc(24));
  ctx.rotate(-0.015 + Math.sin(timeSec * 0.6) * 0.004);
  ctx.globalAlpha = enter;

  // Vintage newsprint card
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = sc(36);
  ctx.shadowOffsetY = sc(16);
  ctx.fillStyle = '#F4EFE4';
  drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(6));
  ctx.fill();
  ctx.shadowBlur = 0;

  // Masthead bar
  ctx.fillStyle = '#18181B';
  ctx.fillRect(-cardW / 2 + sc(28), -cardH / 2 + sc(22), cardW - sc(56), sc(3));
  ctx.font = `700 ${Math.round(sc(12))}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#52525B';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('ARCHIVAL PRESS CLIPPING', -cardW / 2 + sc(28), -cardH / 2 + sc(32));
  ctx.textAlign = 'right';
  ctx.fillText(cfg.metricStart || 'SPECIAL REPORT', cardW / 2 - sc(28), -cardH / 2 + sc(32));

  // Headline
  const hSize = Math.round(clamp(cardW * 0.056, sc(20), sc(38)));
  ctx.font = `800 ${hSize}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'left';
  const hLines = wrapLines(ctx, cfg.headline, cardW - sc(56), 2);
  hLines.forEach((ln, idx) => {
    ctx.fillText(ln, -cardW / 2 + sc(28), -cardH / 2 + sc(60) + idx * hSize * 1.15);
  });

  // Key phrase with animated yellow marker sweep
  const keyPhrase = cfg.beats[0] || cfg.metricEnd || 'Key turning point revealed in official filings.';
  const bodyY = -cardH / 2 + sc(76) + hLines.length * hSize * 1.15;
  const bSize = Math.round(clamp(cardW * 0.032, sc(14), sc(22)));
  ctx.font = `600 ${bSize}px Georgia, serif`;
  const bLines = wrapLines(ctx, keyPhrase, cardW - sc(64), 3);
  const sweepT = easeOutCubic(clamp(sync.speechProgress / 0.65, 0, 1));

  bLines.forEach((ln, idx) => {
    const ly = bodyY + idx * bSize * 1.45;
    const lw = ctx.measureText(ln).width + sc(12);
    const lineSweep = clamp((sweepT * bLines.length) - idx, 0, 1);
    if (lineSweep > 0.01) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.68)';
      ctx.fillRect(-cardW / 2 + sc(26), ly - sc(2), lw * lineSweep, bSize + sc(6));
    }
    ctx.fillStyle = '#1F2937';
    ctx.fillText(ln, -cardW / 2 + sc(30), ly);
  });

  ctx.restore();
}

/* ============================================================================
 * 12. SPLIT-SCREEN "BEFORE VS AFTER" WIPE (Animated Vertical Divider)
 * ========================================================================== */
function renderBeforeAfterWipe(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  scenePhotos: HTMLImageElement[],
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  const wipeT = easeInOutCubic(clamp(sync.speechProgress, 0.08, 0.92));
  const dividerX = w * wipeT;

  const imgBefore = scenePhotos[0] ?? null;
  const imgAfter = scenePhotos[1] ?? scenePhotos[0] ?? null;

  // Right side (AFTER)
  ctx.save();
  if (imgAfter && imgAfter.complete && imgAfter.naturalWidth > 0) {
    drawCoverImage(ctx, imgAfter, 0, 0, w, h, 1.06, 0, 0, 0.35);
    ctx.fillStyle = 'rgba(9,12,18,0.42)';
    ctx.fillRect(0, 0, w, h);
  } else {
    drawStoryBackdrop(ctx, w, h, mood, timeSec, null, 0);
  }
  ctx.restore();

  // Left side (BEFORE) clipped to dividerX
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, dividerX, h);
  ctx.clip();
  if (imgBefore && imgBefore.complete && imgBefore.naturalWidth > 0) {
    ctx.filter = 'grayscale(0.75) contrast(1.08)';
    drawCoverImage(ctx, imgBefore, 0, 0, w, h, 1.04, 0, 0, 0.35);
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(10,14,22,0.52)';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Divider line + handle
  ctx.save();
  ctx.strokeStyle = grade.accent;
  ctx.lineWidth = sc(3.5);
  ctx.beginPath();
  ctx.moveTo(dividerX, 0);
  ctx.lineTo(dividerX, h);
  ctx.stroke();

  ctx.fillStyle = '#0B0F16';
  ctx.beginPath();
  ctx.arc(dividerX, h * 0.46, sc(18), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(sc(12))}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('↔', dividerX, h * 0.46);
  ctx.restore();

  // Before / After labels
  const lblSize = Math.round(sc(18));
  ctx.font = `700 ${lblSize}px "Bricolage Grotesque", sans-serif`;
  ctx.fillStyle = '#E2E8F0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.metricStart || 'BEFORE', w * 0.05, h * 0.12);

  ctx.fillStyle = grade.accent;
  ctx.textAlign = 'right';
  ctx.fillText(cfg.metricEnd || 'AFTER', w * 0.95, h * 0.12);
}

/* ============================================================================
 * 13. TWEET / SOCIAL POST QUOTE CARD (Verified-style Quote Mockup)
 * ========================================================================== */
function renderSocialQuote(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.2);

  const enter = easeOutBack(clamp((timeSec - sync.firstVoicedSec + 0.05) / 0.25, 0, 1));
  const cardW = Math.min(w * 0.74, sc(680));
  const cardH = Math.min(h * 0.48, sc(320));
  const cx = w * 0.5;
  const cy = h * 0.44;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.92 + 0.08 * enter, 0.92 + 0.08 * enter);
  ctx.globalAlpha = clamp(enter, 0, 1);

  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = sc(34);
  ctx.shadowOffsetY = sc(14);
  ctx.fillStyle = '#141923';
  drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(16));
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = sc(1.5);
  drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, sc(16));
  ctx.stroke();

  // Avatar circle + Author name + Verified badge
  const avX = -cardW / 2 + sc(44);
  const avY = -cardH / 2 + sc(46);
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(avX, avY, sc(20), 0, Math.PI * 2);
  ctx.fill();
  const authorRaw = (cfg.quoteAuthor || cfg.headline || 'Public Statement').trim();
  const authorParts = authorRaw.split('·').map((s) => s.trim());
  const authorName = authorParts[0] || 'Analyst';
  const authorHandle = authorParts[1] || '@verified';

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${Math.round(sc(18))}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(authorName.charAt(0).toUpperCase(), avX, avY + sc(1));

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(sc(16))}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(authorName, avX + sc(30), avY - sc(8));

  // Blue verified checkmark dot
  const nameW = ctx.measureText(authorName).width;
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(avX + sc(38) + nameW, avY - sc(8), sc(7), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${Math.round(sc(10))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('✓', avX + sc(38) + nameW, avY - sc(7.5));

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 ${Math.round(sc(12))}px "JetBrains Mono", monospace`;
  ctx.fillText(authorHandle, avX + sc(30), avY + sc(11));

  // Quote body
  const quoteText = `"${(cfg.beats[0] || cfg.headline).replace(/^["']|["']$/g, '')}"`;
  const qSize = Math.round(clamp(cardW * 0.038, sc(16), sc(26)));
  ctx.font = `600 ${qSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  const qLines = wrapLines(ctx, quoteText, cardW - sc(56), 4);
  qLines.forEach((ln, idx) => {
    ctx.fillText(ln, -cardW / 2 + sc(28), -cardH / 2 + sc(96) + idx * qSize * 1.35);
  });

  ctx.restore();
}

/* ============================================================================
 * 14. ANIMATED BULLET-LIST REVEAL (Synced to Spoken Timestamps)
 * ========================================================================== */
function renderBulletReveal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: StoryMotionConfig,
  mood: CinematicMood,
  sync: SpeechMotionState,
  timeSec: number,
  primaryImg: HTMLImageElement | null,
) {
  const resScale = getResScale(w, h);
  const sc = (v: number) => v * resScale;
  const grade = getCinematicGrade(mood);
  drawStoryBackdrop(ctx, w, h, mood, timeSec, primaryImg, 0.16);

  const marginX = w * 0.1;
  const hSize = Math.round(clamp(Math.min(w, h) * 0.052, sc(20), sc(38)));
  ctx.font = `700 ${hSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(cfg.headline, marginX, h * 0.1, w * 0.8);

  const bullets = cfg.beats.length > 0 ? cfg.beats.slice(0, 4) : ['Key Takeaway 1', 'Key Takeaway 2', 'Key Takeaway 3'];
  const startY = h * 0.25;
  const rowGap = Math.min(sc(74), (h * 0.46) / Math.max(1, bullets.length));
  const bSize = Math.round(clamp(Math.min(w, h) * 0.032, sc(15), sc(24)));

  bullets.forEach((item, idx) => {
    const win = sync.beatWindows[Math.min(idx, sync.beatWindows.length - 1)];
    const revealStart = win ? Math.max(0, win.startSec - 0.05) : 0;
    const t = easeOutCubic(clamp((timeSec - revealStart) / 0.22, 0, 1));
    if (t <= 0.01) return;

    const ry = startY + idx * rowGap;
    const slideX = (1 - t) * sc(24);
    const isActive = idx === sync.activeBeatIdx;

    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = isActive ? 'rgba(20, 26, 36, 0.92)' : 'rgba(13, 17, 24, 0.72)';
    drawRoundedRectPath(ctx, marginX + slideX, ry, w * 0.8, rowGap - sc(12), sc(10));
    ctx.fill();
    ctx.strokeStyle = isActive ? grade.accent : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = sc(isActive ? 2 : 1);
    drawRoundedRectPath(ctx, marginX + slideX, ry, w * 0.8, rowGap - sc(12), sc(10));
    ctx.stroke();

    // Numbered pill
    ctx.fillStyle = grade.accent;
    ctx.beginPath();
    ctx.arc(marginX + slideX + sc(26), ry + (rowGap - sc(12)) / 2, sc(13), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0B0E13';
    ctx.font = `700 ${Math.round(sc(13))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), marginX + slideX + sc(26), ry + (rowGap - sc(12)) / 2 + sc(0.5));

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${bSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(item, marginX + slideX + sc(52), ry + (rowGap - sc(12)) / 2, w * 0.8 - sc(68));
    ctx.restore();
  });
}

export function renderStoryMotionScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  progress: number,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
) {
  const cfg = inferStoryMotionConfig(scene);
  const mood: CinematicMood = scene.cinematicMood || 'teal-amber';
  const durationSec = Math.max(0.5, scene.duration);
  const sync = computeSpeechMotionState(scene, localTime, durationSec, cfg.beats);
  void progress;

  // Gather primary photo + up to 4 loaded candidate photos for multi-shot templates
  const scenePhotos: HTMLImageElement[] = [];
  const seen = new Set<string>();
  const tryAdd = (url?: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    const img = imageCache.get(url);
    if (img && img.complete && img.naturalWidth > 0) {
      scenePhotos.push(img);
    }
  };
  tryAdd(scene.selectedPhotoUrl);
  for (const cand of scene.photoCandidates || []) {
    tryAdd(cand.proxyUrl);
    if (scenePhotos.length >= 4) break;
  }
  const primaryImg = scenePhotos[0] ?? null;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  switch (cfg.template) {
    case 'journey-map':
      renderJourneyMap(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'growth-curve':
      renderGrowthCurve(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'bar-line-chart':
      renderBarLineChart(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'pie-donut':
      renderPieDonut(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'news-clipping':
      renderNewsClipping(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'before-after-wipe':
      renderBeforeAfterWipe(ctx, width, height, cfg, mood, sync, localTime, scenePhotos);
      break;
    case 'social-quote':
      renderSocialQuote(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'bullet-reveal':
      renderBulletReveal(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'timeline-reel':
      renderTimelineReel(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'kinetic-beats':
      renderKineticBeats(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'versus-clash':
      renderVersusClash(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'photo-collage-drift':
      renderPhotoCollageDrift(ctx, width, height, cfg, mood, sync, localTime, scenePhotos);
      break;
    case 'spotlight-reveal':
      renderSpotlightReveal(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
    case 'parallax-diorama':
    default:
      renderParallaxDiorama(ctx, width, height, cfg, mood, sync, localTime, primaryImg);
      break;
  }

  ctx.restore();
}
