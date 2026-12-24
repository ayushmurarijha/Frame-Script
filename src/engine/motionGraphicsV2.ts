import type { SceneItem, SubtitleSettings } from '../types/video';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

export const V2_MOTION_TEMPLATES = new Set([
  'newspaper-cutout',
  'annotated-map',
  'timeline-scrubber',
  'social-post',
  'share-split',
  'split-screen',
]);

const MAP_CITY_COORDS: Record<string, { x: number; y: number; label: string }> = {
  mumbai: { x: 0.38, y: 0.62, label: 'Mumbai' },
  delhi: { x: 0.48, y: 0.34, label: 'New Delhi' },
  bengaluru: { x: 0.46, y: 0.78, label: 'Bengaluru' },
  bangalore: { x: 0.46, y: 0.78, label: 'Bengaluru' },
  hyderabad: { x: 0.50, y: 0.67, label: 'Hyderabad' },
  chennai: { x: 0.54, y: 0.79, label: 'Chennai' },
  kolkata: { x: 0.71, y: 0.51, label: 'Kolkata' },
  pune: { x: 0.41, y: 0.65, label: 'Pune' },
  darbhanga: { x: 0.66, y: 0.41, label: 'Darbhanga' },
  ahmedabad: { x: 0.36, y: 0.51, label: 'Ahmedabad' },
  jaipur: { x: 0.44, y: 0.41, label: 'Jaipur' },
  london: { x: 0.30, y: 0.32, label: 'London' },
  'new york': { x: 0.22, y: 0.40, label: 'New York' },
  tokyo: { x: 0.84, y: 0.42, label: 'Tokyo' },
  dubai: { x: 0.28, y: 0.52, label: 'Dubai' },
  singapore: { x: 0.76, y: 0.74, label: 'Singapore' },
};

export function extractMapPinsFromText(text: string): Array<{ x: number; y: number; label: string }> {
  const lower = (text || '').toLowerCase();
  const pins: Array<{ x: number; y: number; label: string }> = [];
  const seen = new Set<string>();
  for (const [key, info] of Object.entries(MAP_CITY_COORDS)) {
    if (lower.includes(key) && !seen.has(info.label)) {
      seen.add(info.label);
      pins.push(info);
    }
  }
  if (pins.length === 0) {
    pins.push(MAP_CITY_COORDS.mumbai, MAP_CITY_COORDS.delhi);
  }
  return pins.slice(0, 4);
}

/**
 * 17. Ken Burns Face-Anchor Focal Point:
 * Computes the draw (x, y) offsets so zooming keeps the chosen focalPoint (0..1) centered.
 */
export function resolveFocalCropOffsets(
  canvasW: number,
  canvasH: number,
  drawW: number,
  drawH: number,
  focalPoint?: { x: number; y: number },
): { dx: number; dy: number } {
  const fx = clamp(focalPoint?.x ?? 0.5, 0.05, 0.95);
  const fy = clamp(focalPoint?.y ?? 0.35, 0.05, 0.95);
  const minX = canvasW - drawW;
  const minY = canvasH - drawH;
  const dx = clamp(canvasW * 0.5 - drawW * fx, Math.min(0, minX), Math.max(0, minX));
  const dy = clamp(canvasH * 0.5 - drawH * fy, Math.min(0, minY), Math.max(0, minY));
  return { dx, dy };
}

/**
 * 14. Stock-Ticker / Market-Tape Overlay
 */
export function renderStockTickerOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tickerText: string,
  localTime: number,
): void {
  const clean = (tickerText || '').trim();
  if (!clean) return;
  const barH = Math.round(height * 0.055);
  const y = Math.round(height * 0.03);
  const items = clean
    .split(/[|•,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 22, 0.86)';
  ctx.fillRect(0, y, width, barH);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, y + barH - 2, width, 2);

  const fontSize = Math.max(14, Math.round(barH * 0.52));
  ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const scrollPx = (localTime * 110) % Math.max(400, width * 1.4);
  let x = width - scrollPx;
  for (let rep = 0; rep < 3; rep++) {
    for (const item of items) {
      const isDown = /-|▼|down|loss|drop/i.test(item);
      const isUp = /\+|▲|up|gain|profit/i.test(item);
      ctx.fillStyle = isDown ? '#F87171' : isUp ? '#34D399' : '#F3F4F6';
      ctx.fillText(item, x, y + barH / 2);
      x += ctx.measureText(item).width + fontSize * 2.2;
    }
  }
  ctx.restore();
}

/**
 * 18. Chromatic Aberration & Glitch Transition (4-frame RGB-split burst)
 */
export function renderGlitchRgbTransition(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
): void {
  if (localTime < 0 || localTime > 0.22) return;
  const intensity = 1 - localTime / 0.22;
  const shift = Math.round(14 * intensity);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = `rgba(239, 68, 68, ${(0.22 * intensity).toFixed(3)})`;
  ctx.fillRect(shift, 0, width, height);
  ctx.fillStyle = `rgba(34, 211, 238, ${(0.22 * intensity).toFixed(3)})`;
  ctx.fillRect(-shift, 0, width, height);

  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 4; i++) {
    const gy = (i * 197 + Math.floor(localTime * 1000)) % Math.max(100, height);
    const gh = Math.max(4, Math.round(height * 0.018));
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(255,255,255,${(0.18 * intensity).toFixed(3)})`
        : `rgba(245,158,11,${(0.16 * intensity).toFixed(3)})`;
    ctx.fillRect(0, gy, width, gh);
  }
  ctx.restore();
}

/**
 * 19. Persistent Watermark with Corner, Opacity, Scale & Auto-Hide on End-Screen
 */
export function renderPersistentWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  subtitles: SubtitleSettings,
  currentTime: number,
  totalDuration: number,
): void {
  const handle = (subtitles.watermarkHandle || '').trim();
  if (!handle) return;
  if (subtitles.watermarkHideOnOutro !== false && totalDuration > 16 && totalDuration - currentTime <= 15) {
    return;
  }

  const corner = subtitles.watermarkCorner || 'top-right';
  const opacity = clamp(subtitles.watermarkOpacity ?? 0.55, 0.1, 1);
  const scale = clamp(subtitles.watermarkScale ?? 1.0, 0.7, 1.5);
  const padX = Math.round(width * 0.032);
  const padY = Math.round(height * 0.042);
  const fontSize = Math.round(Math.max(15, width * 0.015) * scale);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  const textW = ctx.measureText(handle).width;
  const pillW = textW + fontSize * 1.1;
  const pillH = fontSize * 1.75;

  const x = corner.endsWith('right') ? width - padX - pillW : padX;
  const y = corner.startsWith('bottom') ? height - padY - pillH : padY;

  ctx.fillStyle = 'rgba(12, 15, 22, 0.65)';
  ctx.beginPath();
  ctx.roundRect?.(x, y, pillW, pillH, 8);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(handle, x + pillW / 2, y + pillH / 2);
  ctx.restore();
}

/**
 * Renders any of the 6 new V2 Motion Graphics templates (#11, #12, #13, #15, #16, #20).
 */
export function renderMotionGraphicsV2Template(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
): boolean {
  const tpl = scene.storyMotion?.template;
  if (!tpl || !V2_MOTION_TEMPLATES.has(tpl)) return false;

  const duration = Math.max(1, scene.duration || 5);
  const progress = clamp(localTime / duration, 0, 1);
  const enter = easeOutCubic(clamp(localTime / 0.65, 0, 1));
  const headline = (scene.storyMotion?.headline || scene.photoCaption || scene.narration || 'Headline').trim();
  const beats = (scene.storyMotion?.beats || []).filter(Boolean);

  ctx.save();
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#0B0F17');
  bgGrad.addColorStop(1, '#141B29');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  if (tpl === 'newspaper-cutout') {
    const cardW = Math.round(width * 0.72);
    const cardH = Math.round(height * 0.56);
    const cx = width / 2;
    const cy = height * 0.47;
    const zoom = 0.92 + enter * 0.08 + progress * 0.04;

    ctx.translate(cx, cy);
    ctx.rotate(-0.025 * (1 - enter * 0.4));
    ctx.scale(zoom, zoom);

    ctx.fillStyle = '#F5F0E6';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 32;
    ctx.fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#1F2937';
    ctx.fillRect(-cardW / 2 + 28, -cardH / 2 + 26, cardW - 56, 3);
    ctx.font = `700 ${Math.round(height * 0.024)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('THE DAILY CHRONICLE · SPECIAL REPORT', 0, -cardH / 2 + 52);
    ctx.fillRect(-cardW / 2 + 28, -cardH / 2 + 64, cardW - 56, 1.5);

    const hlProgress = easeOutCubic(clamp((localTime - 0.35) / 0.8, 0, 1));
    const hlW = (cardW - 96) * hlProgress;
    ctx.fillStyle = 'rgba(250, 204, 21, 0.75)';
    ctx.fillRect(-cardW / 2 + 48, -26, hlW, Math.round(height * 0.075));

    ctx.fillStyle = '#111827';
    ctx.font = `800 ${Math.round(height * 0.052)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headline.slice(0, 44), 0, 6);

    ctx.fillStyle = '#4B5563';
    ctx.font = `500 ${Math.round(height * 0.026)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText((beats[0] || scene.narration || '').slice(0, 72), 0, cardH * 0.24);
  } else if (tpl === 'annotated-map') {
    const pins = extractMapPinsFromText(`${headline} ${scene.narration || ''} ${beats.join(' ')}`);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < width; gx += Math.round(width / 12)) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
      ctx.stroke();
    }
    for (let gy = 0; gy < height; gy += Math.round(height / 8)) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }

    if (pins.length >= 2) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      pins.forEach((p, idx) => {
        const px = p.x * width;
        const py = p.y * height;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    pins.forEach((p, idx) => {
      const pinPop = easeOutCubic(clamp((localTime - idx * 0.35) / 0.45, 0, 1));
      if (pinPop <= 0.01) return;
      const px = p.x * width;
      const py = p.y * height;
      const pulse = 1 + 0.25 * Math.sin(localTime * 5 + idx);

      ctx.fillStyle = 'rgba(232, 93, 42, 0.25)';
      ctx.beginPath();
      ctx.arc(px, py, 22 * pinPop * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E85D2A';
      ctx.beginPath();
      ctx.arc(px, py, 8 * pinPop, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(height * 0.028)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(p.label, px, py - 22);
    });

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${Math.round(height * 0.042)}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(headline.slice(0, 46), Math.round(width * 0.06), Math.round(height * 0.12));
  } else if (tpl === 'timeline-scrubber') {
    const milestones = beats.length >= 2 ? beats.slice(0, 4) : ['2018 · Launch', '2021 · Scale', '2025 · Market Leader'];
    const lineY = Math.round(height * 0.52);
    const startX = Math.round(width * 0.12);
    const endX = Math.round(width * 0.88);
    const span = endX - startX;

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(height * 0.048)}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(headline.slice(0, 48), width / 2, Math.round(height * 0.22));

    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(startX, lineY);
    ctx.lineTo(endX, lineY);
    ctx.stroke();

    ctx.strokeStyle = '#E85D2A';
    ctx.beginPath();
    ctx.moveTo(startX, lineY);
    ctx.lineTo(startX + span * progress, lineY);
    ctx.stroke();

    milestones.forEach((m, idx) => {
      const ratio = milestones.length === 1 ? 0.5 : idx / (milestones.length - 1);
      const mx = startX + span * ratio;
      const reached = progress >= ratio - 0.05;
      ctx.fillStyle = reached ? '#F59E0B' : '#334155';
      ctx.beginPath();
      ctx.arc(mx, lineY, reached ? 12 : 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = reached ? '#FFFFFF' : '#94A3B8';
      ctx.font = `600 ${Math.round(height * 0.026)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(m.slice(0, 24), mx, lineY + (idx % 2 === 0 ? -34 : 42));
    });
  } else if (tpl === 'social-post') {
    const cardW = Math.round(width * 0.62);
    const cardH = Math.round(height * 0.44);
    const x = (width - cardW) / 2;
    const y = (height - cardH) / 2 - Math.round((1 - enter) * 28);

    ctx.globalAlpha = enter;
    ctx.fillStyle = '#111622';
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect?.(x, y, cardW, cardH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(x + 48, y + 48, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(height * 0.03)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(scene.celebrityName || 'Official Update', x + 84, y + 44);
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${Math.round(height * 0.022)}px "JetBrains Mono", monospace`;
    ctx.fillText('@verified · Breaking', x + 84, y + 68);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `600 ${Math.round(height * 0.036)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(headline.slice(0, 48), x + 36, y + cardH * 0.52);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${Math.round(height * 0.022)}px "JetBrains Mono", monospace`;
    ctx.fillText('💬 4.2K   🔁 18.9K   ❤️ 92.4K', x + 36, y + cardH - 34);
  } else if (tpl === 'share-split') {
    const rows =
      beats.length >= 2
        ? beats.slice(0, 4).map((b, i) => {
            const numMatch = b.match(/(\d+(?:\.\d+)?)/);
            return { label: b, pct: numMatch ? clamp(Number(numMatch[1]), 5, 95) : Math.max(15, 70 - i * 20) };
          })
        : [
            { label: 'Leader · 48%', pct: 48 },
            { label: 'Challenger · 32%', pct: 32 },
            { label: 'Others · 20%', pct: 20 },
          ];

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(height * 0.048)}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(headline.slice(0, 48), width / 2, Math.round(height * 0.18));

    const barX = Math.round(width * 0.14);
    const maxBarW = Math.round(width * 0.72);
    const colors = ['#E85D2A', '#38BDF8', '#34D399', '#A78BFA'];

    rows.forEach((row, idx) => {
      const ry = Math.round(height * (0.30 + idx * 0.14));
      const barH = Math.round(height * 0.065);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 ${Math.round(height * 0.026)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(row.label.slice(0, 40), barX, ry - 10);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(barX, ry, maxBarW, barH);

      ctx.fillStyle = colors[idx % colors.length];
      ctx.fillRect(barX, ry, maxBarW * (row.pct / 100) * enter, barH);
    });
  } else if (tpl === 'split-screen') {
    const imgA = scene.selectedPhotoUrl ? imageCache.get(scene.selectedPhotoUrl) : null;
    const imgB = scene.secondaryPhotoUrl ? imageCache.get(scene.secondaryPhotoUrl) : null;
    const splitX = Math.round(width * (0.25 + 0.25 * enter));

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, height);
    ctx.clip();
    if (imgA && imgA.complete && imgA.naturalWidth > 0) {
      ctx.drawImage(imgA, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, splitX, height);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, width - splitX, height);
    ctx.clip();
    if (imgB && imgB.complete && imgB.naturalWidth > 0) {
      ctx.drawImage(imgB, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(splitX, 0, width - splitX, height);
    }
    ctx.restore();

    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(splitX - 3, 0, 6, height);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(height * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('BEFORE', 28, 48);
    ctx.textAlign = 'right';
    ctx.fillText('AFTER', width - 28, 48);
  }

  ctx.restore();
  return true;
}
