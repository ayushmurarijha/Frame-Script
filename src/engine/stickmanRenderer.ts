import type { SceneBgTheme, StickmanConfig } from '../types/video';

export interface StickmanThemePalette {
  bg: string;
  bgSecondary: string;
  gridColor: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  bubbleBg: string;
  bubbleBorder: string;
  bubbleText: string;
  isLight: boolean;
}

export function getStickmanPalette(theme: SceneBgTheme): StickmanThemePalette {
  switch (theme) {
    case 'cinema-noir':
      return {
        bg: '#131822',
        bgSecondary: '#070A0F',
        gridColor: 'rgba(251, 191, 36, 0.06)',
        ink: '#F8FAFC',
        inkMuted: 'rgba(226, 232, 240, 0.55)',
        accent: '#F59E0B',
        accentSoft: 'rgba(245, 158, 11, 0.22)',
        bubbleBg: '#19202C',
        bubbleBorder: '#F59E0B',
        bubbleText: '#F8FAFC',
        isLight: false,
      };
    case 'paper-sketch':
      return {
        bg: '#F7F4EC',
        bgSecondary: '#E9E2D2',
        gridColor: 'rgba(26, 28, 34, 0.08)',
        ink: '#181A1F',
        inkMuted: 'rgba(24, 26, 31, 0.55)',
        accent: '#E85D2A',
        accentSoft: 'rgba(232, 93, 42, 0.14)',
        bubbleBg: '#FFFFFF',
        bubbleBorder: '#181A1F',
        bubbleText: '#181A1F',
        isLight: true,
      };
    case 'editorial-warm':
      return {
        bg: '#EFECE6',
        bgSecondary: '#DFD8CA',
        gridColor: 'rgba(40, 35, 30, 0.065)',
        ink: '#1E1B18',
        inkMuted: 'rgba(30, 27, 24, 0.55)',
        accent: '#C94A29',
        accentSoft: 'rgba(201, 74, 41, 0.14)',
        bubbleBg: '#FAF8F4',
        bubbleBorder: '#1E1B18',
        bubbleText: '#1E1B18',
        isLight: true,
      };
    case 'chalkboard':
      return {
        bg: '#192320',
        bgSecondary: '#0F1614',
        gridColor: 'rgba(240, 244, 240, 0.055)',
        ink: '#F2F4EE',
        inkMuted: 'rgba(242, 244, 238, 0.55)',
        accent: '#F5B841',
        accentSoft: 'rgba(245, 184, 65, 0.18)',
        bubbleBg: '#222F2B',
        bubbleBorder: '#F2F4EE',
        bubbleText: '#F2F4EE',
        isLight: false,
      };
    case 'blueprint':
      return {
        bg: '#10243E',
        bgSecondary: '#091526',
        gridColor: 'rgba(147, 197, 253, 0.12)',
        ink: '#F0F6FF',
        inkMuted: 'rgba(200, 224, 255, 0.62)',
        accent: '#38BDF8',
        accentSoft: 'rgba(56, 189, 248, 0.2)',
        bubbleBg: '#163050',
        bubbleBorder: '#93C5FD',
        bubbleText: '#F0F6FF',
        isLight: false,
      };
    case 'studio-dark':
    default:
      return {
        bg: '#161B24',
        bgSecondary: '#0B0E13',
        gridColor: 'rgba(255, 255, 255, 0.05)',
        ink: '#F4F6F8',
        inkMuted: 'rgba(244, 246, 248, 0.55)',
        accent: '#F59E0B',
        accentSoft: 'rgba(245, 158, 11, 0.18)',
        bubbleBg: '#1F2530',
        bubbleBorder: '#E5E7EB',
        bubbleText: '#F8FAFC',
        isLight: false,
      };
  }
}

export function drawSceneBackground(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: SceneBgTheme,
  t = 0,
) {
  const pal = getStickmanPalette(theme);
  const resScale = ctx.canvas ? Math.max(0.5, Math.min(ctx.canvas.width, ctx.canvas.height) / 720) : Math.max(0.5, Math.min(w, h) / 720);
  const drift = Math.sin(t * 0.4) * w * 0.03;

  const grad = ctx.createRadialGradient(
    x + w * 0.5 + drift * 0.5,
    y + h * 0.38,
    Math.min(w, h) * 0.06,
    x + w * 0.5,
    y + h * 0.5,
    Math.max(w, h) * 0.82,
  );
  grad.addColorStop(0, pal.bg);
  grad.addColorStop(1, pal.bgSecondary);

  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Subtle domain-native architectural texture & lighting
  const step = Math.round(Math.min(w, h) / 16);
  if (theme === 'blueprint') {
    ctx.strokeStyle = pal.gridColor;
    ctx.lineWidth = Math.max(1, resScale);
    ctx.beginPath();
    for (let gx = x; gx <= x + w; gx += step) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
    }
    for (let gy = y; gy <= y + h; gy += step) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
    }
    ctx.stroke();

    // Subtle rotating schematic arcs in background
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.09)';
    ctx.lineWidth = 1.5 * resScale;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.45, Math.min(w, h) * 0.34, t * 0.2, t * 0.2 + Math.PI * 1.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.45, Math.min(w, h) * 0.24, -t * 0.3, -t * 0.3 + Math.PI * 0.9);
    ctx.stroke();
  } else if (theme === 'cinema-noir' || theme === 'studio-dark') {
    // Subtle architectural skyline / horizon silhouettes for cinematic stage depth
    const horizonY = y + h * 0.72;
    ctx.fillStyle = theme === 'cinema-noir' ? 'rgba(255, 255, 255, 0.032)' : 'rgba(255, 255, 255, 0.025)';
    const buildings = [0.08, 0.14, 0.06, 0.18, 0.11, 0.15, 0.09, 0.2, 0.12, 0.07, 0.16, 0.1];
    const bw = w / buildings.length;
    buildings.forEach((bhPct, i) => {
      const bx = x + i * bw + drift * 0.25 - bw * 0.15;
      const bh = h * bhPct;
      ctx.fillRect(bx, horizonY - bh, bw * 0.78, bh);
    });

    // Dramatic overhead studio spotlight cone
    const coneTopX = x + w * 0.5 + drift * 0.6;
    const coneGrad = ctx.createLinearGradient(coneTopX, y, coneTopX, horizonY + h * 0.1);
    coneGrad.addColorStop(
      0,
      theme === 'cinema-noir' ? 'rgba(251, 191, 36, 0.14)' : 'rgba(255, 255, 255, 0.07)',
    );
    coneGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.015)');
    coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(coneTopX - w * 0.09, y);
    ctx.lineTo(coneTopX + w * 0.09, y);
    ctx.lineTo(coneTopX + w * 0.36, horizonY + h * 0.08);
    ctx.lineTo(coneTopX - w * 0.36, horizonY + h * 0.08);
    ctx.closePath();
    ctx.fill();

    // Subtle reflective stage floor wash below groundY
    const floorGrad = ctx.createLinearGradient(0, horizonY, 0, y + h);
    floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(x, horizonY, w, y + h - horizonY);
  } else {
    // Paper / Chalkboard dot matrix + warm editorial vignette
    ctx.fillStyle = pal.gridColor;
    for (let gx = x + step / 2; gx < x + w; gx += step) {
      for (let gy = y + step / 2; gy < y + h; gy += step) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.35 * resScale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (pal.isLight) {
      const paperVig = ctx.createRadialGradient(
        x + w * 0.5,
        y + h * 0.45,
        Math.min(w, h) * 0.28,
        x + w * 0.5,
        y + h * 0.5,
        Math.hypot(w, h) * 0.62,
      );
      paperVig.addColorStop(0, 'rgba(0,0,0,0)');
      paperVig.addColorStop(1, 'rgba(30, 24, 16, 0.14)');
      ctx.fillStyle = paperVig;
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

interface DrawCharacterOptions {
  cx: number;
  groundY: number;
  scale: number;
  t: number;
  action: StickmanConfig['action'];
  mood: StickmanConfig['mood'];
  facing: 1 | -1;
  pal: StickmanThemePalette;
  isSecondary?: boolean;
  voiceEnergy?: number;
  isSpeaking?: boolean;
}

function drawStickCharacter(ctx: CanvasRenderingContext2D, opts: DrawCharacterOptions) {
  const { cx, groundY, scale, t, action, mood, facing, pal, isSecondary, voiceEnergy, isSpeaking } = opts;

  const lineW = 5.2 * scale;
  const headR = 26 * scale;
  const torsoLen = 78 * scale;
  const upperArm = 40 * scale;
  const lowerArm = 36 * scale;
  const upperLeg = 44 * scale;
  const lowerLeg = 44 * scale;

  // Dynamic motion offsets
  let bounceY = Math.sin(t * 4.2) * 3.5 * scale;
  let leanX = 0;
  let walkPhase = 0;

  if (action === 'walking') {
    walkPhase = t * 5.2;
    bounceY = -Math.abs(Math.sin(walkPhase)) * 9 * scale;
    leanX = 6 * facing * scale;
  } else if (action === 'running') {
    walkPhase = t * 9.5;
    bounceY = -Math.abs(Math.sin(walkPhase)) * 16 * scale;
    leanX = 18 * facing * scale;
  } else if (action === 'celebrating') {
    bounceY = -Math.abs(Math.sin(t * 6.4)) * 24 * scale;
  } else if (action === 'shocked') {
    bounceY = -Math.abs(Math.sin(t * 14)) * 6 * scale;
    leanX = -8 * facing * scale;
  } else if (action === 'working') {
    bounceY = Math.sin(t * 6) * 2 * scale;
    leanX = 10 * facing * scale;
  }

  // Contact shadow on floor
  ctx.save();
  ctx.fillStyle = pal.isLight ? 'rgba(0,0,0,0.09)' : 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 4 * scale, 46 * scale, 9 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const hipX = cx;
  const hipY = groundY - (upperLeg + lowerLeg) * 0.94 + bounceY;
  const shoulderX = hipX + leanX;
  const shoulderY = hipY - torsoLen;
  const headX = shoulderX + leanX * 0.2;
  const headY = shoulderY - headR - 8 * scale;

  // Legs calculation
  let lKneeX = hipX - 18 * scale;
  let lKneeY = hipY + upperLeg * 0.95;
  let lFootX = hipX - 24 * scale;
  let lFootY = groundY;

  let rKneeX = hipX + 18 * scale;
  let rKneeY = hipY + upperLeg * 0.95;
  let rFootX = hipX + 24 * scale;
  let rFootY = groundY;

  if (action === 'walking' || action === 'running') {
    const stride = action === 'running' ? 42 * scale : 28 * scale;
    const lift = action === 'running' ? 24 * scale : 12 * scale;
    const s1 = Math.sin(walkPhase);
    const s2 = Math.sin(walkPhase + Math.PI);

    lFootX = hipX + s1 * stride * facing;
    lFootY = groundY - Math.max(0, Math.cos(walkPhase)) * lift;
    lKneeX = (hipX + lFootX) * 0.5 + 10 * facing * scale;
    lKneeY = (hipY + lFootY) * 0.5 - 6 * scale;

    rFootX = hipX + s2 * stride * facing;
    rFootY = groundY - Math.max(0, Math.cos(walkPhase + Math.PI)) * lift;
    rKneeX = (hipX + rFootX) * 0.5 + 10 * facing * scale;
    rKneeY = (hipY + rFootY) * 0.5 - 6 * scale;
  } else if (action === 'celebrating') {
    const spread = 24 * scale + Math.abs(Math.sin(t * 6.4)) * 12 * scale;
    lFootX = hipX - spread;
    rFootX = hipX + spread;
    lFootY = groundY + bounceY * 0.45;
    rFootY = groundY + bounceY * 0.45;
    lKneeX = (hipX + lFootX) * 0.5 - 5 * scale;
    rKneeX = (hipX + rFootX) * 0.5 + 5 * scale;
    lKneeY = (hipY + lFootY) * 0.5;
    rKneeY = (hipY + rFootY) * 0.5;
  } else if (action === 'working') {
    // Seated pose
    lKneeX = hipX + 34 * facing * scale;
    lKneeY = hipY + 8 * scale;
    lFootX = lKneeX + 4 * facing * scale;
    lFootY = groundY;

    rKneeX = hipX + 22 * facing * scale;
    rKneeY = hipY + 12 * scale;
    rFootX = rKneeX - 4 * facing * scale;
    rFootY = groundY;
  }

  // Arms calculation
  let lElbowX = shoulderX - 28 * scale;
  let lElbowY = shoulderY + 32 * scale;
  let lHandX = shoulderX - 36 * scale;
  let lHandY = shoulderY + 62 * scale;

  let rElbowX = shoulderX + 28 * scale;
  let rElbowY = shoulderY + 32 * scale;
  let rHandX = shoulderX + 36 * scale;
  let rHandY = shoulderY + 62 * scale;

  const voiceAmp =
    typeof voiceEnergy === 'number' && !isSecondary
      ? 0.42 + Math.min(1, voiceEnergy) * 0.78
      : 1;

  if (action === 'explaining' || action === 'presenting') {
    const g1 = Math.sin(t * 5.2) * voiceAmp;
    const g2 = Math.cos(t * 4.1) * voiceAmp;
    rElbowX = shoulderX + 34 * facing * scale;
    rElbowY = shoulderY + (14 + g1 * 10) * scale;
    rHandX = shoulderX + (68 + g2 * 8) * facing * scale;
    rHandY = shoulderY + (-18 + g1 * 18) * scale;

    lElbowX = shoulderX - 24 * facing * scale;
    lElbowY = shoulderY + 26 * scale;
    lHandX = shoulderX - 10 * facing * scale;
    lHandY = shoulderY + (44 + g2 * 6) * scale;
  } else if (action === 'pointing') {
    const pulse = Math.sin(t * 6) * 5 * scale * voiceAmp;
    rElbowX = shoulderX + 40 * facing * scale;
    rElbowY = shoulderY - 6 * scale;
    rHandX = shoulderX + (82 * scale + pulse) * facing;
    rHandY = shoulderY - 14 * scale;

    lElbowX = shoulderX - 24 * facing * scale;
    lElbowY = shoulderY + 30 * scale;
    lHandX = shoulderX - 12 * facing * scale;
    lHandY = shoulderY + 54 * scale;
  } else if (action === 'celebrating') {
    const wave = Math.sin(t * 9) * 14 * scale;
    lElbowX = shoulderX - 38 * scale;
    lElbowY = shoulderY - 22 * scale;
    lHandX = shoulderX - 54 * scale + wave * 0.5;
    lHandY = shoulderY - 64 * scale + Math.abs(wave) * 0.4;

    rElbowX = shoulderX + 38 * scale;
    rElbowY = shoulderY - 22 * scale;
    rHandX = shoulderX + 54 * scale - wave * 0.5;
    rHandY = shoulderY - 64 * scale + Math.abs(wave) * 0.4;
  } else if (action === 'thinking') {
    // Right hand rubbing chin
    rElbowX = shoulderX + 30 * facing * scale;
    rElbowY = shoulderY + 24 * scale;
    rHandX = headX + 8 * facing * scale;
    rHandY = headY + headR + 2 * scale + Math.sin(t * 3.5) * 3 * scale;

    // Left arm folded across waist
    lElbowX = shoulderX - 26 * facing * scale;
    lElbowY = shoulderY + 28 * scale;
    lHandX = shoulderX + 16 * facing * scale;
    lHandY = shoulderY + 34 * scale;
  } else if (action === 'shocked') {
    const shake = Math.sin(t * 24) * 3 * scale;
    lElbowX = shoulderX - 42 * scale;
    lElbowY = shoulderY - 8 * scale;
    lHandX = headX - headR - 10 * scale + shake;
    lHandY = headY + 4 * scale;

    rElbowX = shoulderX + 42 * scale;
    rElbowY = shoulderY - 8 * scale;
    rHandX = headX + headR + 10 * scale - shake;
    rHandY = headY + 4 * scale;
  } else if (action === 'working') {
    const type1 = Math.sin(t * 16) * 4 * scale;
    const type2 = Math.cos(t * 16) * 4 * scale;
    lElbowX = shoulderX + 20 * facing * scale;
    lElbowY = shoulderY + 32 * scale;
    lHandX = shoulderX + 54 * facing * scale;
    lHandY = shoulderY + 34 * scale + type1;

    rElbowX = shoulderX + 28 * facing * scale;
    rElbowY = shoulderY + 28 * scale;
    rHandX = shoulderX + 62 * facing * scale;
    rHandY = shoulderY + 34 * scale + type2;
  } else if (action === 'walking' || action === 'running') {
    const swing = action === 'running' ? 36 * scale : 24 * scale;
    const a1 = Math.sin(walkPhase + Math.PI);
    const a2 = Math.sin(walkPhase);
    lElbowX = shoulderX + a1 * swing * 0.55 * facing;
    lElbowY = shoulderY + upperArm * 0.8;
    lHandX = lElbowX + (a1 * swing * 0.6 + 10) * facing;
    lHandY = lElbowY + lowerArm * (action === 'running' ? 0.35 : 0.75);

    rElbowX = shoulderX + a2 * swing * 0.55 * facing;
    rElbowY = shoulderY + upperArm * 0.8;
    rHandX = rElbowX + (a2 * swing * 0.6 + 10) * facing;
    rHandY = rElbowY + lowerArm * (action === 'running' ? 0.35 : 0.75);
  } else if (action === 'duel') {
    const jab = Math.sin(t * 5.8 + (isSecondary ? Math.PI : 0)) * 12 * scale;
    rElbowX = shoulderX + (30 + jab * 0.5) * facing * scale;
    rElbowY = shoulderY + 12 * scale;
    rHandX = shoulderX + (66 + jab) * facing * scale;
    rHandY = shoulderY - 8 * scale;

    lElbowX = shoulderX - 24 * facing * scale;
    lElbowY = shoulderY + 24 * scale;
    lHandX = shoulderX - 8 * facing * scale;
    lHandY = shoulderY + 40 * scale;
  }

  ctx.save();
  ctx.strokeStyle = isSecondary ? pal.accent : pal.ink;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Draw limbs
  // Left leg
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(lKneeX, lKneeY);
  ctx.lineTo(lFootX, lFootY);
  ctx.stroke();

  // Right leg
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(rKneeX, rKneeY);
  ctx.lineTo(rFootX, rFootY);
  ctx.stroke();

  // Torso (slight natural curve)
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.quadraticCurveTo(
    (hipX + shoulderX) * 0.5 - 3 * facing * scale,
    (hipY + shoulderY) * 0.5,
    shoulderX,
    shoulderY,
  );
  ctx.stroke();

  // Left arm
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY + 6 * scale);
  ctx.lineTo(lElbowX, lElbowY);
  ctx.lineTo(lHandX, lHandY);
  ctx.stroke();

  // Right arm
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY + 6 * scale);
  ctx.lineTo(rElbowX, rElbowY);
  ctx.lineTo(rHandX, rHandY);
  ctx.stroke();

  // Head circle (filled with bg so torso doesn't show through)
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = pal.bg;
  ctx.fill();
  ctx.stroke();

  // Expressive face
  const eyeOffsetX = 6 * facing * scale;
  const eyeSep = 8 * scale;
  const eyeY = headY - 3 * scale;
  const blink = Math.sin(t * 2.1) > 0.96;

  ctx.fillStyle = isSecondary ? pal.accent : pal.ink;
  if (blink) {
    ctx.lineWidth = 2.5 * scale;
    ctx.beginPath();
    ctx.moveTo(headX + eyeOffsetX - eyeSep - 3 * scale, eyeY);
    ctx.lineTo(headX + eyeOffsetX - eyeSep + 3 * scale, eyeY);
    ctx.moveTo(headX + eyeOffsetX + eyeSep - 3 * scale, eyeY);
    ctx.lineTo(headX + eyeOffsetX + eyeSep + 3 * scale, eyeY);
    ctx.stroke();
  } else {
    const eyeR = action === 'shocked' ? 3.8 * scale : 2.8 * scale;
    ctx.beginPath();
    ctx.arc(headX + eyeOffsetX - eyeSep, eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(headX + eyeOffsetX + eyeSep, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows for mood
  ctx.lineWidth = 2.4 * scale;
  if (mood === 'determined' || mood === 'serious') {
    ctx.beginPath();
    ctx.moveTo(headX + eyeOffsetX - eyeSep - 4 * scale, eyeY - 9 * scale);
    ctx.lineTo(headX + eyeOffsetX - eyeSep + 4 * scale, eyeY - 6 * scale);
    ctx.moveTo(headX + eyeOffsetX + eyeSep - 4 * scale, eyeY - 6 * scale);
    ctx.lineTo(headX + eyeOffsetX + eyeSep + 4 * scale, eyeY - 9 * scale);
    ctx.stroke();
  } else if (mood === 'confused') {
    ctx.beginPath();
    ctx.moveTo(headX + eyeOffsetX - eyeSep - 4 * scale, eyeY - 7 * scale);
    ctx.lineTo(headX + eyeOffsetX - eyeSep + 4 * scale, eyeY - 9 * scale);
    ctx.moveTo(headX + eyeOffsetX + eyeSep - 4 * scale, eyeY - 11 * scale);
    ctx.lineTo(headX + eyeOffsetX + eyeSep + 4 * scale, eyeY - 8 * scale);
    ctx.stroke();
  }

  // Mouth (locked strictly to actual voice energy when available so pauses rest naturally)
  const hasVoiceSignal = typeof voiceEnergy === 'number' && !isSecondary;
  const speakingNow = hasVoiceSignal ? Boolean(isSpeaking) : true;
  const talkOpen = hasVoiceSignal
    ? speakingNow
      ? Math.max(1.2, Math.min(1, voiceEnergy!) * 5.4 + Math.abs(Math.sin(t * 15)) * voiceEnergy! * 1.8) * scale
      : 0
    : Math.abs(Math.sin(t * 11)) * 4.2 * scale;
  const mouthX = headX + eyeOffsetX;
  const mouthY = headY + 9 * scale;
  ctx.beginPath();
  if (action === 'shocked') {
    ctx.ellipse(mouthX, mouthY + 2 * scale, 5 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (!speakingNow && (mood === 'happy' || mood === 'excited' || action === 'celebrating')) {
    ctx.arc(mouthX, mouthY - 2 * scale, 7.5 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mood === 'confused' && !speakingNow) {
    ctx.moveTo(mouthX - 6 * scale, mouthY + 2 * scale);
    ctx.quadraticCurveTo(mouthX, mouthY - 3 * scale, mouthX + 6 * scale, mouthY + 2 * scale);
    ctx.stroke();
  } else if (!speakingNow && hasVoiceSignal) {
    // Clean calm closed mouth during vocal pauses and silence
    ctx.moveTo(mouthX - 5.5 * scale, mouthY);
    ctx.quadraticCurveTo(mouthX, mouthY + 1.2 * scale, mouthX + 5.5 * scale, mouthY);
    ctx.stroke();
  } else {
    ctx.ellipse(mouthX, mouthY, 5.5 * scale, Math.max(1.4 * scale, talkOpen * 0.7), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Shock lines around head when shocked
  if (action === 'shocked') {
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 3 * scale;
    for (let i = -1; i <= 1; i++) {
      const ang = -Math.PI / 2 + i * 0.55;
      const r1 = headR + 12 * scale;
      const r2 = headR + 24 * scale;
      ctx.beginPath();
      ctx.moveTo(headX + Math.cos(ang) * r1, headY + Math.sin(ang) * r1);
      ctx.lineTo(headX + Math.cos(ang) * r2, headY + Math.sin(ang) * r2);
      ctx.stroke();
    }
  }

  // Motion speed lines when running
  if (action === 'running') {
    ctx.strokeStyle = pal.accentSoft;
    ctx.lineWidth = 2.6 * scale;
    for (let i = 0; i < 3; i++) {
      const ly = shoulderY + (i * 22 - 12) * scale;
      const offset = ((t * 140 + i * 24) % 40) * scale;
      const startX = hipX - (36 * scale + offset) * facing;
      const len = (24 + i * 8) * scale;
      ctx.beginPath();
      ctx.moveTo(startX, ly);
      ctx.lineTo(startX - len * facing, ly);
      ctx.stroke();
    }
  }

  // Desk when working (properly mirrored for facing === -1 in split view!)
  if (action === 'working') {
    const deskX = hipX + 34 * facing * scale;
    const deskW = 78 * scale;
    const deskY = shoulderY + 38 * scale;
    ctx.strokeStyle = pal.inkMuted;
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.moveTo(deskX - 10 * facing * scale, deskY);
    ctx.lineTo(deskX + deskW * facing, deskY);
    ctx.moveTo(deskX + (deskW - 10 * scale) * facing, deskY);
    ctx.lineTo(deskX + (deskW - 10 * scale) * facing, groundY);
    ctx.stroke();

    // Laptop silhouette
    ctx.strokeStyle = pal.accent;
    ctx.beginPath();
    ctx.moveTo(deskX + 18 * facing * scale, deskY - 2 * scale);
    ctx.lineTo(deskX + 52 * facing * scale, deskY - 2 * scale);
    ctx.lineTo(deskX + 64 * facing * scale, deskY - 28 * scale);
    ctx.stroke();
  }

  ctx.restore();
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: StickmanConfig['prop'],
  x: number,
  y: number,
  scale: number,
  t: number,
  pal: StickmanThemePalette,
  speechProgress?: number,
) {
  if (prop === 'none') return;
  const floatY = Math.sin(t * 3.4) * 7 * scale;

  ctx.save();
  ctx.translate(x, y + floatY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (prop) {
    case 'lightbulb': {
      // Glow halo
      ctx.fillStyle = pal.accentSoft;
      ctx.beginPath();
      ctx.arc(0, 0, 36 * scale + Math.sin(t * 6) * 4 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Bulb outline
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3.5 * scale;
      ctx.beginPath();
      ctx.arc(0, -4 * scale, 18 * scale, Math.PI * 0.78, Math.PI * 2.22);
      ctx.lineTo(9 * scale, 18 * scale);
      ctx.lineTo(-9 * scale, 18 * scale);
      ctx.closePath();
      ctx.stroke();

      // Base lines
      ctx.beginPath();
      ctx.moveTo(-7 * scale, 24 * scale);
      ctx.lineTo(7 * scale, 24 * scale);
      ctx.moveTo(-5 * scale, 29 * scale);
      ctx.lineTo(5 * scale, 29 * scale);
      ctx.stroke();

      // Rays
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * 0.9 + (i / 5) * Math.PI * 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 25 * scale, -4 * scale + Math.sin(a) * 25 * scale);
        ctx.lineTo(Math.cos(a) * 34 * scale, -4 * scale + Math.sin(a) * 34 * scale);
        ctx.stroke();
      }
      break;
    }

    case 'chart': {
      const bw = 94 * scale;
      const bh = 68 * scale;
      ctx.fillStyle = pal.bubbleBg;
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 3 * scale;
      drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 8 * scale);
      ctx.fill();
      ctx.stroke();

      const progress =
        typeof speechProgress === 'number'
          ? Math.max(0.18, Math.min(1, speechProgress))
          : Math.min(1, 0.35 + (t % 4) * 0.25);
      const bars = [0.35, 0.55, 0.45, 0.85];
      bars.forEach((val, idx) => {
        const localBar = Math.max(0.15, Math.min(1, (progress - idx * 0.14) / 0.45));
        const barH = bh * 0.65 * val * localBar;
        const bx = -bw / 2 + (14 + idx * 20) * scale;
        const by = bh / 2 - 12 * scale - barH;
        ctx.fillStyle = idx === 3 ? pal.accent : pal.inkMuted;
        ctx.fillRect(bx, by, 12 * scale, barH);
      });
      break;
    }

    case 'trophy': {
      ctx.strokeStyle = pal.accent;
      ctx.fillStyle = pal.accentSoft;
      ctx.lineWidth = 3.5 * scale;
      ctx.beginPath();
      ctx.moveTo(-20 * scale, -22 * scale);
      ctx.lineTo(20 * scale, -22 * scale);
      ctx.quadraticCurveTo(18 * scale, 10 * scale, 0, 12 * scale);
      ctx.quadraticCurveTo(-18 * scale, 10 * scale, -20 * scale, -22 * scale);
      ctx.fill();
      ctx.stroke();

      // Handles
      ctx.beginPath();
      ctx.arc(-21 * scale, -10 * scale, 8 * scale, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(21 * scale, -10 * scale, 8 * scale, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Stem & base
      ctx.beginPath();
      ctx.moveTo(0, 12 * scale);
      ctx.lineTo(0, 26 * scale);
      ctx.moveTo(-14 * scale, 26 * scale);
      ctx.lineTo(14 * scale, 26 * scale);
      ctx.stroke();
      break;
    }

    case 'rocket': {
      const rumble = Math.sin(t * 28) * 1.5 * scale;
      ctx.translate(rumble, 0);
      ctx.rotate(-0.35);
      ctx.strokeStyle = pal.ink;
      ctx.fillStyle = pal.bubbleBg;
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -32 * scale);
      ctx.quadraticCurveTo(18 * scale, -8 * scale, 14 * scale, 20 * scale);
      ctx.lineTo(-14 * scale, 20 * scale);
      ctx.quadraticCurveTo(-18 * scale, -8 * scale, 0, -32 * scale);
      ctx.fill();
      ctx.stroke();

      // Window
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(0, -6 * scale, 6 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Exhaust flame
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(-8 * scale, 22 * scale);
      ctx.lineTo(0, (38 + Math.sin(t * 24) * 6) * scale);
      ctx.lineTo(8 * scale, 22 * scale);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'megaphone': {
      ctx.strokeStyle = pal.ink;
      ctx.fillStyle = pal.accentSoft;
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-22 * scale, -6 * scale);
      ctx.lineTo(18 * scale, -22 * scale);
      ctx.lineTo(18 * scale, 22 * scale);
      ctx.lineTo(-22 * scale, 6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sound waves
      ctx.strokeStyle = pal.accent;
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(22 * scale, 0, (10 * i + (t * 16) % 10) * scale, -0.6, 0.6);
        ctx.stroke();
      }
      break;
    }

    case 'money': {
      ctx.strokeStyle = '#16A34A';
      ctx.fillStyle = 'rgba(22, 163, 74, 0.16)';
      ctx.lineWidth = 3 * scale;
      drawRoundedRect(ctx, -30 * scale, -18 * scale, 60 * scale, 36 * scale, 6 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16A34A';
      ctx.font = `700 ${Math.round(22 * scale)}px "Bricolage Grotesque", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1 * scale);
      break;
    }

    case 'heart': {
      const pulse = 1 + Math.sin(t * 6) * 0.08;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.moveTo(0, 18 * scale);
      ctx.bezierCurveTo(-30 * scale, -2 * scale, -24 * scale, -26 * scale, 0, -10 * scale);
      ctx.bezierCurveTo(24 * scale, -26 * scale, 30 * scale, -2 * scale, 0, 18 * scale);
      ctx.fill();
      break;
    }

    case 'laptop': {
      ctx.strokeStyle = pal.ink;
      ctx.fillStyle = pal.bubbleBg;
      ctx.lineWidth = 3 * scale;
      drawRoundedRect(ctx, -28 * scale, -20 * scale, 56 * scale, 34 * scale, 5 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-36 * scale, 18 * scale);
      ctx.lineTo(36 * scale, 18 * scale);
      ctx.stroke();
      break;
    }

    case 'question': {
      ctx.fillStyle = pal.accent;
      ctx.font = `700 ${Math.round(44 * scale)}px "Bricolage Grotesque", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 0);
      break;
    }
  }

  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  minTopY: number,
  maxW: number,
  scale: number,
  resScale: number,
  pal: StickmanThemePalette,
  t: number,
) {
  const clean = text.trim();
  if (!clean) return;

  // Snappy 0.20s spring entrance timed from voice onset
  const enterT = Math.max(0, Math.min(1, t / 0.2));
  const springScale =
    enterT < 1 ? 0.84 + 0.16 * (1 - Math.pow(1 - enterT, 3)) : 1;

  ctx.save();
  const fontSize = Math.round(Math.max(14 * resScale, 21 * scale));
  ctx.font = `700 ${fontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxW - 36 * scale && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  const visibleLines = lines.slice(0, 2);

  const lineH = fontSize * 1.25;
  const textW = Math.max(...visibleLines.map((l) => ctx.measureText(l).width));
  const padX = 18 * scale;
  const padY = 12 * scale;
  const bw = Math.min(maxW, textW + padX * 2);
  const bh = visibleLines.length * lineH + padY * 2;

  const bx = x - bw / 2;
  // Strictly clamp bubble top inside safe upper margin so it NEVER clips off the canvas
  const by = Math.max(minTopY, y - bh);

  ctx.globalAlpha = Math.min(1, enterT * 1.35);
  ctx.translate(x, by + bh / 2);
  ctx.scale(springScale, springScale);
  ctx.translate(-x, -(by + bh / 2));

  ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
  ctx.shadowBlur = 16 * resScale;
  ctx.shadowOffsetY = 6 * resScale;
  ctx.fillStyle = pal.bubbleBg;
  ctx.strokeStyle = pal.bubbleBorder;
  ctx.lineWidth = Math.max(2.2 * resScale, 2.8 * scale);
  drawRoundedRect(ctx, bx, by, bw, bh, 13 * scale);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.stroke();

  // Speech tail
  ctx.beginPath();
  ctx.moveTo(x - 10 * scale, by + bh - 1);
  ctx.lineTo(x - 16 * scale, by + bh + 12 * scale);
  ctx.lineTo(x + 6 * scale, by + bh - 1);
  ctx.fillStyle = pal.bubbleBg;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 10 * scale, by + bh);
  ctx.lineTo(x - 16 * scale, by + bh + 12 * scale);
  ctx.lineTo(x + 6 * scale, by + bh);
  ctx.stroke();

  ctx.fillStyle = pal.bubbleText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  visibleLines.forEach((line, i) => {
    ctx.fillText(line, x, by + padY + lineH * (i + 0.5));
  });

  ctx.restore();
}

export function renderStickmanPanel(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  stickman: StickmanConfig,
  bgTheme: SceneBgTheme,
  t: number,
  options?: {
    drawBg?: boolean;
    facing?: 1 | -1;
    hideLabel?: boolean;
    voiceEnergy?: number;
    isSpeaking?: boolean;
    speechProgress?: number;
    firstVoicedSec?: number;
  },
) {
  const { x, y, w, h } = rect;
  const pal = getStickmanPalette(bgTheme);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (options?.drawBg !== false) {
    drawSceneBackground(ctx, x, y, w, h, bgTheme, t);
  }

  const resScale = ctx.canvas ? Math.max(0.5, Math.min(ctx.canvas.width, ctx.canvas.height) / 720) : Math.max(0.5, Math.min(w, h) / 720);
  const refW = w / resScale;
  const refH = h / resScale;
  const baseScale = Math.min(refW / 520, refH / 460) * 1.1;
  const scale = Math.max(0.55, Math.min(1.52, baseScale)) * resScale;
  // Keep feet cleanly above the bottom subtitle lane (height * 0.86)
  const groundY = y + h * 0.72;

  // Hand-drawn ground horizon line with subtle studio edge fade
  const lineGrad = ctx.createLinearGradient(x + w * 0.08, 0, x + w * 0.92, 0);
  lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
  lineGrad.addColorStop(0.18, pal.inkMuted);
  lineGrad.addColorStop(0.82, pal.inkMuted);
  lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = Math.max(2 * resScale, 2.5 * scale);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.08, groundY + 4 * scale);
  ctx.lineTo(x + w * 0.92, groundY + 4 * scale);
  ctx.stroke();

  const hasSecond = stickman.secondCharacter || stickman.action === 'duel';
  const facing = options?.facing ?? 1;
  const hasBubble = Boolean(stickman.speechBubble && stickman.speechBubble.trim());

  if (hasSecond) {
    const leftX = x + w * 0.34;
    const rightX = x + w * 0.66;
    drawStickCharacter(ctx, {
      cx: leftX,
      groundY,
      scale: scale * 0.9,
      t,
      action: stickman.action,
      mood: stickman.mood,
      facing: 1,
      pal,
      voiceEnergy: options?.voiceEnergy,
      isSpeaking: options?.isSpeaking,
    });
    drawStickCharacter(ctx, {
      cx: rightX,
      groundY,
      scale: scale * 0.9,
      t: t + 0.4,
      action: stickman.action === 'duel' ? 'duel' : 'thinking',
      mood: stickman.action === 'duel' ? 'determined' : 'confused',
      facing: -1,
      pal,
      isSecondary: true,
    });
    // Place prop below speech bubble so they NEVER overlap
    const propY = hasBubble ? y + h * 0.43 : y + h * 0.28;
    drawProp(ctx, stickman.prop, x + w * 0.5, propY, scale * 0.86, t, pal, options?.speechProgress);
  } else {
    const charX =
      stickman.prop !== 'none'
        ? x + w * (facing === 1 ? 0.39 : 0.61)
        : x + w * 0.5;

    drawStickCharacter(ctx, {
      cx: charX,
      groundY,
      scale,
      t,
      action: stickman.action,
      mood: stickman.mood,
      facing,
      pal,
      voiceEnergy: options?.voiceEnergy,
      isSpeaking: options?.isSpeaking,
    });

    if (stickman.prop !== 'none') {
      const propX = x + w * (facing === 1 ? 0.68 : 0.32);
      const propY = y + h * 0.38;
      drawProp(ctx, stickman.prop, propX, propY, scale, t, pal, options?.speechProgress);
    }
  }

  // Confetti burst for celebrating
  if (stickman.action === 'celebrating') {
    const colors = [pal.accent, '#38BDF8', '#22C55E', '#FACC15'];
    for (let i = 0; i < 14; i++) {
      const seed = i * 47.3;
      const px = x + w * (0.15 + ((seed * 13) % 70) / 100);
      const py = y + ((t * 90 * resScale + seed * 17 * resScale) % (h * 0.68));
      ctx.fillStyle = colors[i % colors.length];
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 3 + i);
      ctx.fillRect(-4 * scale, -2.5 * scale, 8 * scale, 5 * scale);
      ctx.restore();
    }
  }

  // Speech bubble synchronized to first spoken word onset
  if (hasBubble) {
    const bubbleX =
      !hasSecond && stickman.prop !== 'none'
        ? x + w * (facing === 1 ? 0.44 : 0.56)
        : x + w * 0.5;
    const bubbleAnchorY = stickman.action === 'celebrating' ? y + h * 0.22 : y + h * 0.25;
    const minTopY = y + h * 0.085;
    const bubbleTime = Math.max(0, t - (options?.firstVoicedSec ?? 0));
    drawSpeechBubble(
      ctx,
      stickman.speechBubble,
      bubbleX,
      bubbleAnchorY,
      minTopY,
      w * 0.68,
      scale * 0.88,
      resScale,
      pal,
      bubbleTime,
    );
  }

  // Editorial scene caption placed safely in top-left corner (NEVER overlapping bottom subtitles!)
  if (stickman.label && stickman.label.trim() && !options?.hideLabel) {
    const cleanLbl = stickman.label.trim();
    const fontSize = Math.round(
      Math.max(12 * resScale, Math.min(18 * resScale, Math.min(w, h) * 0.025)),
    );
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const tw = ctx.measureText(cleanLbl).width;
    const px = fontSize * 0.75;
    const py = fontSize * 0.45;
    const bx = x + Math.round(w * 0.036);
    const by = y + Math.round(h * 0.048);

    ctx.fillStyle = pal.isLight ? 'rgba(20, 23, 29, 0.84)' : 'rgba(9, 12, 17, 0.72)';
    drawRoundedRect(ctx, bx, by, tw + px * 2 + 6 * resScale, fontSize + py * 2, 5 * resScale);
    ctx.fill();

    ctx.fillStyle = pal.accent;
    ctx.fillRect(
      bx + 1 * resScale,
      by + 5 * resScale,
      3 * resScale,
      fontSize + py * 2 - 10 * resScale,
    );

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanLbl, bx + px + 4 * resScale, by + (fontSize + py * 2) / 2);
  }

  ctx.restore();
}
