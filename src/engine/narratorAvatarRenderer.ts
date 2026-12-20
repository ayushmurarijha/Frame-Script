import { getNarratorAvatarImageUrl } from '../data/sampleScripts';
import type {
  NarratorAvatarSettings,
  SceneItem,
  StickmanMood,
  SubtitleSettings,
} from '../types/video';

interface VoiceEnvelopeSample {
  energy: number; // 0..1 overall speech loudness
  bars: [number, number, number, number, number]; // 5-band speech visualizer levels
  isSpeaking: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(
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

/**
 * Computes sample-accurate speech amplitude from the decoded scene voiceover AudioBuffer,
 * falling back cleanly to word-timing syllable envelopes when audio has not been generated yet.
 */
export function sampleNarratorVoiceEnvelope(
  voiceBuffer: AudioBuffer | undefined,
  localTime: number,
  scene: SceneItem,
  syncOffsetMs = 0,
): VoiceEnvelopeSample {
  const adjustedTime = Math.max(0, localTime + syncOffsetMs / 1000);

  if (voiceBuffer && voiceBuffer.length > 0 && adjustedTime < voiceBuffer.duration) {
    const sr = voiceBuffer.sampleRate;
    const data = voiceBuffer.getChannelData(0);
    const windowSec = 0.036;
    const halfSamples = Math.max(120, Math.floor((windowSec * sr) / 2));
    const center = Math.floor(adjustedTime * sr);
    const start = Math.max(0, center - halfSamples);
    const end = Math.min(data.length, center + halfSamples);

    if (end > start) {
      // Strided RMS over 5 micro-slices to get both overall loudness & natural spectral variation
      const sliceCount = 5;
      const sliceLen = Math.max(1, Math.floor((end - start) / sliceCount));
      const rawBars: [number, number, number, number, number] = [0, 0, 0, 0, 0];
      let sumSqTotal = 0;
      let totalCount = 0;

      for (let b = 0; b < sliceCount; b++) {
        const s0 = start + b * sliceLen;
        const s1 = b === sliceCount - 1 ? end : Math.min(end, s0 + sliceLen);
        const step = Math.max(1, Math.floor((s1 - s0) / 48));
        let sumSq = 0;
        let diffSq = 0;
        let count = 0;
        let prev = data[s0] || 0;
        for (let i = s0; i < s1; i += step) {
          const v = data[i];
          sumSq += v * v;
          const d = v - prev;
          diffSq += d * d;
          prev = v;
          count++;
        }
        sumSqTotal += sumSq;
        totalCount += count;
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        const flux = count > 0 ? Math.sqrt(diffSq / count) : 0;
        // Blend low-mid loudness and consonant sharpness differently across the 5 bars
        const weight = b === 2 ? 1.15 : b === 1 || b === 3 ? 0.96 : 0.78;
        const fluxBoost = b === 0 || b === 4 ? flux * 1.1 : flux * 0.65;
        rawBars[b] = clamp(((rms * weight + fluxBoost * 0.35) - 0.012) / 0.145, 0, 1);
      }

      const overallRms = totalCount > 0 ? Math.sqrt(sumSqTotal / totalCount) : 0;
      const energy = clamp((overallRms - 0.013) / 0.14, 0, 1);
      const shaped = Math.pow(energy, 0.82);

      return {
        energy: shaped,
        bars: rawBars,
        isSpeaking: shaped > 0.08,
      };
    }
  }

  // Fallback: word-timing cadence envelope when previewing before voiceover is generated
  const timings = scene.wordTimings;
  let speakingWeight = 0;

  if (timings && timings.length > 0) {
    for (let i = 0; i < timings.length; i++) {
      const w = timings[i];
      if (adjustedTime >= w.startSec - 0.03 && adjustedTime <= w.endSec + 0.04) {
        const span = Math.max(0.08, w.endSec - w.startSec);
        const rel = clamp((adjustedTime - w.startSec) / span, 0, 1);
        const arch = Math.sin(rel * Math.PI);
        const syllables = Math.max(1, Math.min(4, Math.ceil(w.word.length / 3.2)));
        const pulse = 0.62 + 0.38 * Math.abs(Math.sin(rel * Math.PI * syllables));
        speakingWeight = clamp(arch * pulse * 0.86, 0, 0.92);
        break;
      }
    }
  } else if ((scene.narration || '').trim().length > 0) {
    // Gentle simulated speech cadence during scenes without timings yet
    const dur = Math.max(0.8, scene.duration);
    if (adjustedTime > 0.15 && adjustedTime < dur - 0.25) {
      const phraseWave = Math.sin(adjustedTime * 2.1);
      if (phraseWave > -0.35) {
        speakingWeight =
          0.32 +
          0.34 * Math.abs(Math.sin(adjustedTime * 9.5)) +
          0.16 * Math.abs(Math.sin(adjustedTime * 15.3));
      }
    }
  }

  const bars: [number, number, number, number, number] = [
    clamp(speakingWeight * (0.55 + 0.35 * Math.abs(Math.sin(adjustedTime * 11.2))), 0, 1),
    clamp(speakingWeight * (0.75 + 0.25 * Math.abs(Math.sin(adjustedTime * 14.7 + 0.9))), 0, 1),
    clamp(speakingWeight * (0.9 + 0.18 * Math.abs(Math.sin(adjustedTime * 17.1 + 1.8))), 0, 1),
    clamp(speakingWeight * (0.72 + 0.28 * Math.abs(Math.sin(adjustedTime * 13.4 + 2.6))), 0, 1),
    clamp(speakingWeight * (0.5 + 0.38 * Math.abs(Math.sin(adjustedTime * 10.6 + 3.4))), 0, 1),
  ];

  return {
    energy: speakingWeight,
    bars,
    isSpeaking: speakingWeight > 0.1,
  };
}

/**
 * Draws the procedural live lip-sync animated studio presenter inside the clipped avatar bounds.
 */
function drawIllustratedStudioHost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  globalTime: number,
  voice: VoiceEnvelopeSample,
  mood: StickmanMood,
  accentColor: string,
) {
  ctx.save();
  const cx = x + w / 2;
  const cy = y + h / 2;
  const unit = Math.min(w, h);

  // 1. Dark acoustic studio backdrop with warm key light & cool teal rim
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#161B26');
  bg.addColorStop(0.55, '#0F131B');
  bg.addColorStop(1, '#1A1412');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const warmKey = ctx.createRadialGradient(
    x + w * 0.25,
    y + h * 0.22,
    unit * 0.05,
    x + w * 0.25,
    y + h * 0.22,
    unit * 0.85,
  );
  warmKey.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
  warmKey.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = warmKey;
  ctx.fillRect(x, y, w, h);

  const tealRim = ctx.createRadialGradient(
    x + w * 0.85,
    y + h * 0.72,
    unit * 0.04,
    x + w * 0.85,
    y + h * 0.72,
    unit * 0.65,
  );
  tealRim.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
  tealRim.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = tealRim;
  ctx.fillRect(x, y, w, h);

  // Subtle acoustic studio foam slats
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = Math.max(1, unit * 0.012);
  for (let i = -2; i <= 2; i++) {
    const sx = cx + i * unit * 0.22;
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx, y + h);
    ctx.stroke();
  }

  // Organic breathing & speech-synced head gesture
  const breathe = Math.sin(globalTime * 2.2) * unit * 0.008;
  const speakBob = voice.energy * Math.sin(globalTime * 11.5) * unit * 0.012;
  const headTilt =
    Math.sin(globalTime * 1.45) * 0.025 +
    voice.energy * Math.sin(globalTime * 6.8) * 0.035;

  // 2. Shoulders & dark tailored studio jacket
  const shoulderY = cy + unit * 0.27 + breathe * 0.5;
  ctx.save();
  ctx.fillStyle = '#1E2430';
  ctx.beginPath();
  ctx.ellipse(cx, shoulderY + unit * 0.28, unit * 0.42, unit * 0.34, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Inner crew tee
  ctx.fillStyle = '#2B3242';
  ctx.beginPath();
  ctx.moveTo(cx - unit * 0.13, shoulderY + unit * 0.01);
  ctx.lineTo(cx + unit * 0.13, shoulderY + unit * 0.01);
  ctx.lineTo(cx, shoulderY + unit * 0.24);
  ctx.closePath();
  ctx.fill();

  // Subtle jacket lapel highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = Math.max(1.2, unit * 0.012);
  ctx.beginPath();
  ctx.moveTo(cx - unit * 0.14, shoulderY + unit * 0.02);
  ctx.lineTo(cx - unit * 0.03, shoulderY + unit * 0.23);
  ctx.moveTo(cx + unit * 0.14, shoulderY + unit * 0.02);
  ctx.lineTo(cx + unit * 0.03, shoulderY + unit * 0.23);
  ctx.stroke();
  ctx.restore();

  // 3. Neck & Head (pivoting naturally)
  ctx.save();
  const headCenterX = cx;
  const headCenterY = cy - unit * 0.06 + breathe + speakBob;
  ctx.translate(headCenterX, headCenterY + unit * 0.16);
  ctx.rotate(headTilt);
  ctx.translate(-headCenterX, -(headCenterY + unit * 0.16));

  // Neck
  ctx.fillStyle = '#C98A63';
  roundRectPath(
    ctx,
    cx - unit * 0.075,
    headCenterY + unit * 0.14,
    unit * 0.15,
    unit * 0.16,
    unit * 0.04,
  );
  ctx.fill();

  // Neck shadow
  ctx.fillStyle = 'rgba(20, 12, 8, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, headCenterY + unit * 0.18, unit * 0.08, unit * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();

  // Studio over-ear headphones band & earcups
  ctx.strokeStyle = '#2B313F';
  ctx.lineWidth = Math.max(2.5, unit * 0.045);
  ctx.beginPath();
  ctx.arc(cx, headCenterY - unit * 0.01, unit * 0.245, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();

  // Earcups
  ctx.fillStyle = '#1E232E';
  roundRectPath(ctx, cx - unit * 0.275, headCenterY - unit * 0.04, unit * 0.075, unit * 0.14, unit * 0.03);
  ctx.fill();
  roundRectPath(ctx, cx + unit * 0.2, headCenterY - unit * 0.04, unit * 0.075, unit * 0.14, unit * 0.03);
  ctx.fill();
  // Subtle accent trim on headphones
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.72 + voice.energy * 0.28;
  roundRectPath(ctx, cx - unit * 0.265, headCenterY - unit * 0.01, unit * 0.018, unit * 0.08, unit * 0.01);
  ctx.fill();
  roundRectPath(ctx, cx + unit * 0.247, headCenterY - unit * 0.01, unit * 0.018, unit * 0.08, unit * 0.01);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Face oval with warm studio key-light gradient
  const skinGrad = ctx.createRadialGradient(
    cx - unit * 0.06,
    headCenterY - unit * 0.05,
    unit * 0.03,
    cx,
    headCenterY,
    unit * 0.25,
  );
  skinGrad.addColorStop(0, '#E8B38E');
  skinGrad.addColorStop(0.7, '#D59871');
  skinGrad.addColorStop(1, '#B97B56');
  ctx.fillStyle = skinGrad;
  ctx.beginPath();
  ctx.ellipse(cx, headCenterY, unit * 0.205, unit * 0.235, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp modern styled dark hair
  ctx.fillStyle = '#181A22';
  ctx.beginPath();
  ctx.ellipse(cx, headCenterY - unit * 0.155, unit * 0.215, unit * 0.125, -0.06, Math.PI * 0.92, Math.PI * 2.08);
  ctx.quadraticCurveTo(cx + unit * 0.18, headCenterY - unit * 0.08, cx + unit * 0.06, headCenterY - unit * 0.13);
  ctx.quadraticCurveTo(cx - unit * 0.08, headCenterY - unit * 0.11, cx - unit * 0.205, headCenterY - unit * 0.08);
  ctx.closePath();
  ctx.fill();

  // Natural periodic eye blink (~every 3.7s)
  const blinkPhase = globalTime % 3.7;
  const isBlinking = blinkPhase > 3.56 && blinkPhase < 3.69;

  const eyeY = headCenterY - unit * 0.025;
  const eyeOffset = unit * 0.078;

  // Eyebrows reactive to mood & speech emphasis
  const browLift =
    mood === 'excited' || mood === 'happy'
      ? -unit * 0.012
      : mood === 'serious' || mood === 'determined'
        ? unit * 0.008
        : 0;
  const speakBrowLift = -voice.energy * unit * 0.012;
  const browY = eyeY - unit * 0.052 + browLift + speakBrowLift;

  ctx.strokeStyle = '#1D1E26';
  ctx.lineWidth = Math.max(1.8, unit * 0.02);
  ctx.lineCap = 'round';

  const leftSlope =
    mood === 'determined' || mood === 'serious' ? unit * 0.01 : mood === 'confused' ? -unit * 0.012 : -unit * 0.004;
  const rightSlope =
    mood === 'determined' || mood === 'serious' ? -unit * 0.01 : mood === 'confused' ? unit * 0.004 : unit * 0.004;

  ctx.beginPath();
  ctx.moveTo(cx - eyeOffset - unit * 0.04, browY - leftSlope);
  ctx.quadraticCurveTo(cx - eyeOffset, browY - unit * 0.012, cx - eyeOffset + unit * 0.038, browY + leftSlope);
  ctx.moveTo(cx + eyeOffset - unit * 0.038, browY - rightSlope);
  ctx.quadraticCurveTo(cx + eyeOffset, browY - unit * 0.012, cx + eyeOffset + unit * 0.04, browY + rightSlope);
  ctx.stroke();

  // Eyes
  if (isBlinking) {
    ctx.strokeStyle = '#1A1C24';
    ctx.lineWidth = Math.max(1.5, unit * 0.016);
    ctx.beginPath();
    ctx.moveTo(cx - eyeOffset - unit * 0.03, eyeY);
    ctx.quadraticCurveTo(cx - eyeOffset, eyeY + unit * 0.012, cx - eyeOffset + unit * 0.03, eyeY);
    ctx.moveTo(cx + eyeOffset - unit * 0.03, eyeY);
    ctx.quadraticCurveTo(cx + eyeOffset, eyeY + unit * 0.012, cx + eyeOffset + unit * 0.03, eyeY);
    ctx.stroke();
  } else {
    const gazeShift = Math.sin(globalTime * 0.9) * unit * 0.006;
    for (const dir of [-1, 1]) {
      const ex = cx + dir * eyeOffset;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, unit * 0.032, unit * 0.024, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#181A20';
      ctx.beginPath();
      ctx.arc(ex + gazeShift, eyeY, unit * 0.016, 0, Math.PI * 2);
      ctx.fill();

      // Studio catchlight glint in eyes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(ex + gazeShift - unit * 0.006, eyeY - unit * 0.006, unit * 0.0055, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle nose bridge
  ctx.strokeStyle = 'rgba(128, 74, 46, 0.45)';
  ctx.lineWidth = Math.max(1.2, unit * 0.012);
  ctx.beginPath();
  ctx.moveTo(cx, eyeY + unit * 0.015);
  ctx.lineTo(cx - unit * 0.008, headCenterY + unit * 0.058);
  ctx.quadraticCurveTo(cx, headCenterY + unit * 0.068, cx + unit * 0.014, headCenterY + unit * 0.056);
  ctx.stroke();

  // Real-time lip-sync mouth driven by voice energy
  const mouthY = headCenterY + unit * 0.112;
  const openAmt = clamp(voice.energy, 0, 1);

  if (openAmt < 0.09) {
    // Resting confident narrator smile
    ctx.strokeStyle = '#6D3729';
    ctx.lineWidth = Math.max(1.6, unit * 0.016);
    ctx.beginPath();
    const smileCurve = mood === 'serious' ? unit * 0.006 : unit * 0.018;
    ctx.moveTo(cx - unit * 0.052, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + smileCurve, cx + unit * 0.052, mouthY);
    ctx.stroke();
  } else {
    // Open speaking mouth shape varying with vowel/consonant cadence
    const widthFactor = 0.72 + 0.34 * Math.abs(Math.sin(globalTime * 13.8));
    const mouthW = unit * (0.044 + openAmt * 0.022) * widthFactor;
    const mouthH = unit * (0.014 + openAmt * 0.046);

    ctx.fillStyle = '#4A1D1B';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + mouthH * 0.2, mouthW, mouthH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper teeth glint when mouth opens wider
    if (openAmt > 0.25) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + mouthH * 0.2, mouthW * 0.92, mouthH * 0.92, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(cx - mouthW * 0.75, mouthY - mouthH * 0.75, mouthW * 1.5, mouthH * 0.6);
      ctx.fillStyle = '#9F3B3A';
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + mouthH * 0.95, mouthW * 0.62, mouthH * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Lip contour
    ctx.strokeStyle = '#6D3729';
    ctx.lineWidth = Math.max(1.2, unit * 0.012);
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + mouthH * 0.2, mouthW, mouthH, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Broadcast podcast condenser mic in lower-left foreground (adds instant authenticity)
  const micX = x + w * 0.24;
  const micY = y + h * 0.8;
  ctx.save();
  // Boom arm
  ctx.strokeStyle = '#14171F';
  ctx.lineWidth = Math.max(3, unit * 0.036);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - unit * 0.04, y + h * 0.98);
  ctx.lineTo(micX, micY + unit * 0.06);
  ctx.stroke();

  // Mic capsule
  ctx.translate(micX, micY);
  ctx.rotate(0.45);
  ctx.fillStyle = '#1A1F2A';
  roundRectPath(ctx, -unit * 0.055, -unit * 0.095, unit * 0.11, unit * 0.17, unit * 0.048);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = Math.max(1, unit * 0.008);
  ctx.stroke();

  // Subtle grille lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = Math.max(0.8, unit * 0.006);
  for (let i = -2; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(-unit * 0.04, i * unit * 0.022);
    ctx.lineTo(unit * 0.04, i * unit * 0.022);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Draws the photorealistic portrait (face-centered cover crop) with organic presence & micro voice-synced motion.
 */
function drawPortraitPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  globalTime: number,
  voice: VoiceEnvelopeSample,
  displayName: string,
  accentColor: string,
) {
  ctx.save();
  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const cx = x + w / 2;
    const cy = y + h / 2;

    // Refined organic studio camera feel: gentle breathing + subtle speaking engagement zoom & micro nod
    const breatheScale = 1.03 + Math.sin(globalTime * 1.9) * 0.008;
    const speakZoom = voice.energy * 0.022;
    const scale = breatheScale + speakZoom;
    const microNodY = voice.energy * Math.sin(globalTime * 8.4) * (h * 0.009);
    const microTilt =
      Math.sin(globalTime * 1.15) * 0.008 +
      voice.energy * Math.sin(globalTime * 5.2) * 0.011;

    ctx.translate(cx, cy + microNodY);
    ctx.rotate(microTilt);
    ctx.scale(scale, scale);

    // Cover crop biased slightly upward (0.32) so portrait faces & eyes stay framed cleanly
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = w / h;
    let drawW = w;
    let drawH = h;
    if (imgRatio > boxRatio) {
      drawH = h;
      drawW = h * imgRatio;
    } else {
      drawW = w;
      drawH = w / imgRatio;
    }

    const offsetX = -drawW / 2;
    const offsetY = -drawH * 0.44 + (h * 0.5 - drawH * 0.06) * 0;
    const safeOffsetY = Math.min(-h / 2, Math.max(h / 2 - drawH, offsetY));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, safeOffsetY, drawW, drawH);

    // Subtle warm studio key-light luminance boost when speaking
    if (voice.energy > 0.12) {
      const glow = ctx.createRadialGradient(0, -h * 0.1, w * 0.05, 0, 0, Math.max(w, h) * 0.65);
      glow.addColorStop(0, `rgba(255, 240, 220, ${(voice.energy * 0.08).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(255, 240, 220, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
  } else {
    // Editorial dark-studio monogram fallback while portrait image finishes loading
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#1E2430');
    grad.addColorStop(1, '#11141B');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    const initial = (displayName || 'N').trim().charAt(0).toUpperCase() || 'N';
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.9;
    ctx.font = `700 ${Math.round(Math.min(w, h) * 0.36)}px "Space Grotesk", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, x + w / 2, y + h / 2);
  }
  ctx.restore();
}

/**
 * Draws sleek 5-bar studio equalizer bars synchronized to live voice energy.
 */
function drawVoiceEqualizerBars(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  totalWidth: number,
  maxBarHeight: number,
  bars: [number, number, number, number, number],
  accentColor: string,
) {
  const count = 5;
  const gap = Math.max(2, Math.round(totalWidth * 0.08));
  const barW = Math.max(2.5, (totalWidth - gap * (count - 1)) / count);
  const startX = centerX - totalWidth / 2;

  ctx.save();
  for (let i = 0; i < count; i++) {
    const level = clamp(bars[i], 0.14, 1);
    const barH = Math.max(3, maxBarHeight * level);
    const bx = startX + i * (barW + gap);
    const by = centerY - barH / 2;
    ctx.fillStyle = i === 2 ? '#FFFFFF' : accentColor;
    ctx.globalAlpha = 0.72 + level * 0.28;
    roundRectPath(ctx, bx, by, barW, barH, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Renders the Narrator Avatar overlay onto the live 60fps video canvas (and exported video frames).
 */
export function renderNarratorAvatar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: NarratorAvatarSettings | undefined,
  options: {
    activeScene: SceneItem;
    localTime: number;
    globalTime: number;
    subtitles: SubtitleSettings;
    imageCache: Map<string, HTMLImageElement>;
    voiceBuffer?: AudioBuffer;
  },
) {
  if (!settings || !settings.enabled) return;

  const { activeScene, localTime, globalTime, subtitles, imageCache, voiceBuffer } = options;
  const accentColor = subtitles.accentColor || '#E85D2A';
  const voice = sampleNarratorVoiceEnvelope(
    voiceBuffer,
    localTime,
    activeScene,
    subtitles.syncOffsetMs ?? 0,
  );

  const minDim = Math.min(width, height);
  const resScale = Math.max(0.5, minDim / 720);
  const isPortrait = height > width;
  const sizeScale = settings.size === 'compact' ? 0.165 : settings.size === 'large' ? 0.255 : 0.21;
  const baseSize = Math.round(minDim * sizeScale);

  let boxW = baseSize;
  let boxH = baseSize;
  if (settings.shape === 'rounded-card') {
    boxW = Math.round(baseSize * 0.92);
    boxH = Math.round(baseSize * 1.12);
  } else if (settings.shape === 'studio-pip') {
    boxW = Math.round(baseSize * 1.32);
    boxH = Math.round(baseSize * 0.86);
  }

  // Smart safe-zone placement so the avatar never collides with subtitles or top-left nameplates
  const marginX = Math.round(width * 0.036);
  const baseMarginY = Math.round(height * 0.048);
  const isBottom = settings.position === 'bottom-right' || settings.position === 'bottom-left';
  const isRight = settings.position === 'bottom-right' || settings.position === 'top-right';

  let extraBottomClearance = 0;
  if (isBottom && subtitles.preset !== 'off' && subtitles.position === 'bottom') {
    // On vertical 9:16 reels & 1:1 squares, captions span wider across the bottom; lift avatar cleanly above captions
    extraBottomClearance = isPortrait
      ? Math.round(height * 0.165)
      : width === height
        ? Math.round(height * 0.125)
        : Math.round(height * 0.02);
  }
  const nameplateClearance =
    settings.shape === 'circle' && settings.showNameplate ? Math.round(minDim * 0.032) : 0;

  let extraTopClearance = 0;
  if (!isBottom && subtitles.preset !== 'off' && subtitles.position === 'top') {
    extraTopClearance = Math.round(height * 0.14);
  } else if (!isBottom && !isRight) {
    // Clear top-left editorial nameplate if present
    extraTopClearance = Math.round(height * 0.055);
  }

  const x = isRight ? width - marginX - boxW : marginX;
  const y = isBottom
    ? height - baseMarginY - extraBottomClearance - nameplateClearance - boxH
    : baseMarginY + extraTopClearance;

  const avatarUrl = getNarratorAvatarImageUrl(settings);
  const avatarImg = avatarUrl ? imageCache.get(avatarUrl) : undefined;
  const useIllustrated = settings.presetId === 'illustrated';

  ctx.save();

  if (settings.shape === 'circle') {
    const cx = x + boxW / 2;
    const cy = y + boxH / 2;
    const radius = Math.min(boxW, boxH) / 2;

    // 1. Voice-reactive soft outer studio ring glow
    if (voice.energy > 0.06) {
      const ringExpand = radius + 4 * resScale + voice.energy * Math.max(5 * resScale, radius * 0.11);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ringExpand, 0, Math.PI * 2);
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.16 + voice.energy * 0.42;
      ctx.lineWidth = Math.max(2 * resScale, radius * 0.045);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Crisp elevated drop shadow behind circular frame
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = Math.round(radius * 0.42);
    ctx.shadowOffsetY = Math.round(radius * 0.12);
    ctx.fillStyle = '#0E1116';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Clipped circular narrator media
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2 * resScale, 0, Math.PI * 2);
    ctx.clip();
    if (useIllustrated) {
      drawIllustratedStudioHost(
        ctx,
        cx - radius,
        cy - radius,
        radius * 2,
        radius * 2,
        globalTime,
        voice,
        activeScene.stickman?.mood || 'determined',
        accentColor,
      );
    } else {
      drawPortraitPhoto(
        ctx,
        avatarImg,
        cx - radius,
        cy - radius,
        radius * 2,
        radius * 2,
        globalTime,
        voice,
        settings.displayName,
        accentColor,
      );
    }

    // Subtle lower inner vignette for depth
    const innerVig = ctx.createLinearGradient(cx, cy + radius * 0.25, cx, cy + radius);
    innerVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    innerVig.addColorStop(1, 'rgba(6, 8, 12, 0.48)');
    ctx.fillStyle = innerVig;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();

    // 4. Dual studio bezel ring (dark inner lip + warm reactive outer rim)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(2 * resScale, radius * 0.032);
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1.5 * resScale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = voice.isSpeaking ? accentColor : 'rgba(255, 255, 255, 0.36)';
    ctx.globalAlpha = voice.isSpeaking ? 0.55 + voice.energy * 0.45 : 0.45;
    ctx.lineWidth = Math.max(2.2 * resScale, radius * 0.038);
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 0.5 * resScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 5. Integrated audio wave + clean editorial nameplate beneath circle
    if (settings.showNameplate || settings.showAudioWave) {
      const nameText = (settings.displayName || '').trim();
      const roleText = (settings.roleLabel || '').trim();
      const showText = settings.showNameplate && nameText.length > 0;
      const fontSize = Math.max(11 * resScale, Math.round(minDim * 0.017));
      const roleFontSize = Math.max(9 * resScale, Math.round(fontSize * 0.78));
      const barPadH = Math.round(fontSize * 0.75);
      const waveW = settings.showAudioWave ? Math.round(fontSize * 2.1) : 0;
      const gapWaveText = 8 * resScale;
      const roleGap = 4 * resScale;

      ctx.font = `600 ${fontSize}px "Space Grotesk", "Inter", sans-serif`;
      const nameW = showText ? ctx.measureText(nameText).width : 0;
      ctx.font = `500 ${roleFontSize}px "Inter", sans-serif`;
      const roleW = showText && roleText ? ctx.measureText(`· ${roleText}`).width + roleGap : 0;

      const contentW =
        (settings.showAudioWave ? waveW : 0) +
        (settings.showAudioWave && showText ? gapWaveText : 0) +
        nameW +
        roleW;
      const stripW = Math.max(
        contentW + barPadH * 2,
        settings.showAudioWave && !showText ? waveW + 18 * resScale : 0,
      );
      const stripH = Math.max(22 * resScale, Math.round(fontSize * 1.8));
      const stripX = cx - stripW / 2;
      const stripY = cy + radius - Math.round(stripH * 0.34);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 10 * resScale;
      ctx.fillStyle = 'rgba(12, 15, 20, 0.9)';
      roundRectPath(ctx, stripX, stripY, stripW, stripH, 6 * resScale);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = Math.max(1, resScale);
      roundRectPath(ctx, stripX, stripY, stripW, stripH, 6 * resScale);
      ctx.stroke();

      let cursorX = stripX + barPadH;
      const textMidY = stripY + stripH / 2;

      if (settings.showAudioWave) {
        drawVoiceEqualizerBars(
          ctx,
          cursorX + waveW / 2,
          textMidY,
          waveW,
          stripH * 0.58,
          voice.bars,
          accentColor,
        );
        cursorX += waveW + (showText ? gapWaveText : 0);
      }

      if (showText) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${fontSize}px "Space Grotesk", "Inter", sans-serif`;
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(nameText, cursorX, textMidY + 0.5 * resScale);
        cursorX += nameW + roleGap;

        if (roleText) {
          ctx.font = `500 ${roleFontSize}px "Inter", sans-serif`;
          ctx.fillStyle = 'rgba(209, 213, 219, 0.78)';
          ctx.fillText(`· ${roleText}`, cursorX, textMidY + 0.5 * resScale);
        }
      }
    }
  } else {
    // 'rounded-card' (4:5 editorial presenter) or 'studio-pip' (16:10 broadcast desk cam)
    const cornerRadius = settings.shape === 'rounded-card' ? Math.round(minDim * 0.022) : Math.round(minDim * 0.014);

    // 1. Subtle outer voice-reactive studio frame glow
    if (voice.energy > 0.08) {
      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.18 + voice.energy * 0.36;
      ctx.lineWidth = Math.max(2.5 * resScale, minDim * 0.0045);
      roundRectPath(
        ctx,
        x - 3 * resScale,
        y - 3 * resScale,
        boxW + 6 * resScale,
        boxH + 6 * resScale,
        cornerRadius + 3 * resScale,
      );
      ctx.stroke();
      ctx.restore();
    }

    // 2. Elevated studio drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.64)';
    ctx.shadowBlur = Math.round(minDim * 0.042);
    ctx.shadowOffsetY = Math.round(minDim * 0.012);
    ctx.fillStyle = '#0D1016';
    roundRectPath(ctx, x, y, boxW, boxH, cornerRadius);
    ctx.fill();
    ctx.restore();

    // 3. Clipped presenter video frame
    ctx.save();
    roundRectPath(ctx, x, y, boxW, boxH, cornerRadius);
    ctx.clip();

    if (useIllustrated) {
      drawIllustratedStudioHost(
        ctx,
        x,
        y,
        boxW,
        boxH,
        globalTime,
        voice,
        activeScene.stickman?.mood || 'determined',
        accentColor,
      );
    } else {
      drawPortraitPhoto(
        ctx,
        avatarImg,
        x,
        y,
        boxW,
        boxH,
        globalTime,
        voice,
        settings.displayName,
        accentColor,
      );
    }

    // Subtle cinema gradient scrim at bottom for nameplate legibility
    if (settings.showNameplate || settings.showAudioWave) {
      const scrimH = Math.round(boxH * 0.36);
      const scrim = ctx.createLinearGradient(x, y + boxH - scrimH, x, y + boxH);
      scrim.addColorStop(0, 'rgba(8, 10, 14, 0)');
      scrim.addColorStop(0.55, 'rgba(8, 10, 14, 0.72)');
      scrim.addColorStop(1, 'rgba(8, 10, 14, 0.92)');
      ctx.fillStyle = scrim;
      ctx.fillRect(x, y + boxH - scrimH, boxW, scrimH);

      const padX = Math.max(10 * resScale, Math.round(boxW * 0.075));
      const padBottom = Math.max(8 * resScale, Math.round(boxH * 0.065));
      const fontSize = Math.max(11 * resScale, Math.round(minDim * 0.017));
      const roleSize = Math.max(9 * resScale, Math.round(fontSize * 0.78));

      if (settings.showNameplate && settings.displayName.trim()) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.font = `600 ${fontSize}px "Space Grotesk", "Inter", sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        const roleTrim = (settings.roleLabel || '').trim();
        const nameY = roleTrim ? y + boxH - padBottom - roleSize - 2 * resScale : y + boxH - padBottom;
        ctx.fillText(settings.displayName.trim(), x + padX, nameY);

        if (roleTrim) {
          ctx.font = `500 ${roleSize}px "Inter", sans-serif`;
          ctx.fillStyle = 'rgba(209, 213, 219, 0.8)';
          ctx.fillText(roleTrim, x + padX, y + boxH - padBottom);
        }
      }

      if (settings.showAudioWave) {
        const waveW = Math.max(22 * resScale, Math.round(fontSize * 2.15));
        const waveH = Math.max(12 * resScale, Math.round(fontSize * 1.15));
        const waveCenterX = x + boxW - padX - waveW / 2;
        const waveCenterY = y + boxH - padBottom - waveH / 2;
        drawVoiceEqualizerBars(ctx, waveCenterX, waveCenterY, waveW, waveH, voice.bars, accentColor);
      }
    }

    ctx.restore();

    // 4. Crisp broadcast bezel border
    ctx.strokeStyle = voice.isSpeaking ? accentColor : 'rgba(255, 255, 255, 0.2)';
    ctx.globalAlpha = voice.isSpeaking ? 0.58 + voice.energy * 0.42 : 0.72;
    ctx.lineWidth = Math.max(1.8 * resScale, minDim * 0.0028);
    roundRectPath(ctx, x, y, boxW, boxH, cornerRadius);
    ctx.stroke();
  }

  ctx.restore();
}
