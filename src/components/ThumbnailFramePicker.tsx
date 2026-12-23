import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Camera, Download, Loader2 } from 'lucide-react';
import type { SceneItem } from '../types/video';
import { renderSceneVisualOnly } from '../engine/videoCanvasRenderer';
import { computeCalloutTriggerTime } from '../engine/speechMotionSync';
import { pickThumbnailCandidates } from '../utils/thumbnailPicker';
import {
  SAFE_ZONES_FRACTION,
  THUMB_H,
  THUMB_MAX_BYTES,
  THUMB_W,
  checkThumbnailText,
  encodeJpegUnder,
  layoutHeadline,
  pickBigNumber,
  zoneToPixels,
} from '../utils/thumbnailRules';

type Concept = 'text' | 'number' | 'clean';

const CONCEPT_LABEL: Record<Concept, string> = {
  text: 'Face + text',
  number: 'Big number',
  clean: 'Clean visual',
};

interface Props {
  scenes: SceneItem[];
  imageCache: Map<string, HTMLImageElement>;
  title: string;
  /** Spoken script, used to check the headline does not promise more than the video says. */
  script: string;
  suggestedTexts?: string[];
}

interface FrameMeta {
  sceneId: string;
  index: number;
  score: number;
  reasons: string[];
  statText: string;
}

const FONT = '"Impact", "Arial Black", "Helvetica Neue", system-ui, sans-serif';

function fitFont(ctx: CanvasRenderingContext2D, lines: string[], startPx: number, maxW: number): number {
  let px = startPx;
  ctx.font = `900 ${px}px ${FONT}`;
  while (px > 30 && Math.max(...lines.map((l) => ctx.measureText(l).width)) > maxW) {
    px -= 4;
    ctx.font = `900 ${px}px ${FONT}`;
  }
  return px;
}

function drawHeadlineBlock(ctx: CanvasRenderingContext2D, text: string, accentLast: boolean) {
  const layout = layoutHeadline(text);
  const px = fitFont(ctx, layout.lines, layout.fontPx, THUMB_W * 0.56);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  layout.lines.forEach((line, i) => {
    const x = layout.box.x;
    const y = layout.box.y + i * px * 1.08;
    ctx.lineWidth = px * 0.14;
    ctx.strokeStyle = '#000';
    ctx.strokeText(line, x, y);
    ctx.fillStyle = accentLast && i === layout.lines.length - 1 ? '#FFD21F' : '#FFFFFF';
    ctx.fillText(line, x, y);
  });
}

function composeThumbnail(
  base: HTMLCanvasElement,
  concept: Concept,
  headline: string,
  statText: string,
  showZones: boolean,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = THUMB_W;
  out.height = THUMB_H;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // A little extra punch so it holds up next to busy feed thumbnails.
  ctx.filter = 'contrast(1.1) saturate(1.12)';
  ctx.drawImage(base, 0, 0, THUMB_W, THUMB_H);
  ctx.filter = 'none';

  const text = headline.trim();
  const bigNumber = concept === 'number' ? statText : '';
  if ((concept === 'text' && text) || (concept === 'number' && (bigNumber || text))) {
    const g = ctx.createLinearGradient(0, 0, THUMB_W * 0.7, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  } else {
    const v = ctx.createRadialGradient(THUMB_W / 2, THUMB_H / 2, THUMB_H * 0.45, THUMB_W / 2, THUMB_H / 2, THUMB_W * 0.7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  }

  if (concept === 'text' && text) {
    drawHeadlineBlock(ctx, text, true);
  } else if (concept === 'number' && (bigNumber || text)) {
    drawHeadlineBlock(ctx, bigNumber || text, false);
    if (bigNumber && text && text.toUpperCase() !== bigNumber) {
      const px = 54;
      ctx.font = `900 ${px}px ${FONT}`;
      ctx.textBaseline = 'top';
      ctx.lineWidth = px * 0.14;
      ctx.strokeStyle = '#000';
      const y = THUMB_H * 0.07 + layoutHeadline(bigNumber).lines.length * layoutHeadline(bigNumber).fontPx * 1.08 + 16;
      ctx.strokeText(text.toUpperCase(), THUMB_W * 0.045, y);
      ctx.fillStyle = '#FFD21F';
      ctx.fillText(text.toUpperCase(), THUMB_W * 0.045, y);
    }
  }

  if (showZones) {
    ctx.fillStyle = 'rgba(255,40,40,0.35)';
    for (const z of Object.values(SAFE_ZONES_FRACTION)) {
      const p = zoneToPixels(z);
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
  }
  return out;
}

const DEFAULT_CONCEPTS: Concept[] = ['text', 'number', 'clean', 'text', 'number', 'clean'];

export function ThumbnailFramePicker({ scenes, imageCache, title, script, suggestedTexts = [] }: Props) {
  const [frames, setFrames] = useState<FrameMeta[]>([]);
  const basesRef = useRef<HTMLCanvasElement[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [concepts, setConcepts] = useState<Concept[]>(DEFAULT_CONCEPTS);
  const [showZones, setShowZones] = useState(false);
  const [selected, setSelected] = useState(0);
  const [version, setVersion] = useState(0);
  const deferredHeadline = useDeferredValue(headline);

  const checks = useMemo(() => checkThumbnailText(deferredHeadline, script), [deferredHeadline, script]);

  const handleFind = () => {
    if (scenes.length === 0) return;
    setBusy(true);
    setNote(null);
    setTimeout(() => {
      try {
        const picks = pickThumbnailCandidates(
          scenes,
          (s) => {
            const img = s.selectedPhotoUrl ? imageCache.get(s.selectedPhotoUrl) : undefined;
            return !!img && img.complete && img.naturalWidth > 0;
          },
          (s) => computeCalloutTriggerTime(s.calloutStat, s),
          6,
        );
        const metas: FrameMeta[] = [];
        const bases: HTMLCanvasElement[] = [];
        for (const pick of picks) {
          const scene = scenes[pick.index];
          const canvas = document.createElement('canvas');
          canvas.width = THUMB_W;
          canvas.height = THUMB_H;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas is not available.');
          renderSceneVisualOnly(ctx, THUMB_W, THUMB_H, scene, pick.timeSec, imageCache);
          bases.push(canvas);
          metas.push({
            sceneId: pick.sceneId,
            index: pick.index,
            score: Math.round(pick.score),
            reasons: pick.reasons,
            statText: pickBigNumber(scene.calloutStat, scene.narration),
          });
        }
        basesRef.current = bases;
        setFrames(metas);
        setSelected(0);
        setVersion((v) => v + 1);
        if (metas.length === 0) setNote('Koi suitable frame nahi mila.');
      } catch (err) {
        setNote(err instanceof Error ? err.message : 'Frames render nahi ho paaye.');
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const previews = useMemo(
    () =>
      frames.map((f, i) =>
        composeThumbnail(basesRef.current[i], concepts[i] ?? 'text', deferredHeadline, f.statText || pickBigNumber(deferredHeadline), showZones).toDataURL(
          'image/jpeg',
          0.82,
        ),
      ),
    // basesRef changes only together with `version`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frames, concepts, deferredHeadline, showZones, version],
  );

  const exportFrame = (i: number) => {
    const f = frames[i];
    const canvas = composeThumbnail(
      basesRef.current[i],
      concepts[i] ?? 'text',
      headline,
      f.statText || pickBigNumber(headline),
      false,
    );
    const enc = encodeJpegUnder((q) => canvas.toDataURL('image/jpeg', q));
    const slug = (title || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = enc.dataUrl;
    a.download = `${slug || 'thumbnail'}-${String.fromCharCode(65 + i)}-${concepts[i] ?? 'text'}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNote(
      enc.bytes <= THUMB_MAX_BYTES
        ? `Downloaded: 1280x720, ${(enc.bytes / 1024).toFixed(0)} KB (2 MB se kam).`
        : 'File 2 MB se badi hai, simple photo try karein.',
    );
  };

  const sel = Math.min(selected, Math.max(0, frames.length - 1));
  const tone = { text: 'border-emerald-500/40', number: 'border-sky-500/40', clean: 'border-violet-500/40' };

  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-xs font-medium text-[#9CA3AF]">Thumbnail studio (auto frames + YouTube rules)</span>

      <input
        value={headline}
        onChange={(e) => setHeadline(e.target.value)}
        placeholder="Headline (1-4 words), jaise: 30 BILLION DAAV"
        className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#E5E7EB] focus:outline-none focus:border-[#E85D2A]"
      />
      {suggestedTexts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestedTexts.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setHeadline(t)}
              className="px-2 py-1 rounded-full border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] text-[11px] text-[#E5E7EB]"
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {headline.trim() && (
        <ul className="text-[11px] leading-relaxed space-y-0.5">
          {checks.map((c) => (
            <li
              key={c.message}
              className={c.severity === 'bad' ? 'text-red-300' : c.severity === 'warn' ? 'text-amber-300' : 'text-emerald-300'}
            >
              {c.message}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={handleFind}
        disabled={busy || scenes.length === 0}
        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] disabled:opacity-45 text-xs font-medium text-white transition-colors"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
        <span>{frames.length > 0 ? 'Find again' : 'Find best frames'}</span>
      </button>
      {note && <div className="text-[11px] text-amber-300">{note}</div>}

      {frames.length > 0 && (
        <>
          <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
            <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} />
            YouTube safe zones dikhayein (red = duration badge aur progress bar)
          </label>

          <div className="grid grid-cols-2 gap-2">
            {frames.map((f, i) => (
              <div
                key={f.sceneId}
                className={`rounded-md border bg-black overflow-hidden ${
                  i === sel ? 'border-[#E85D2A]' : tone[concepts[i] ?? 'text']
                }`}
              >
                <button type="button" onClick={() => setSelected(i)} className="block w-full">
                  <img src={previews[i]} alt={`Option ${String.fromCharCode(65 + i)}`} className="w-full aspect-video object-cover" />
                </button>
                <div className="px-2 py-1.5 bg-[#101318] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 text-[10px] text-[#9CA3AF] leading-tight">
                      <div className="text-[#E5E7EB] font-semibold">
                        {String.fromCharCode(65 + i)} · Scene {f.index + 1} · {f.score}
                      </div>
                      <div className="truncate">{f.reasons.slice(0, 2).join(', ')}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportFrame(i)}
                      className="shrink-0 text-[#F59E0B] hover:text-[#FBBF24]"
                      aria-label="Download thumbnail"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <select
                    value={concepts[i] ?? 'text'}
                    onChange={(e) => {
                      const next = [...concepts];
                      next[i] = e.target.value as Concept;
                      setConcepts(next);
                    }}
                    className="w-full text-[10px] bg-[#0E1013] border border-white/[0.1] rounded px-1 py-0.5 text-[#E5E7EB]"
                  >
                    {(Object.keys(CONCEPT_LABEL) as Concept[]).map((c) => (
                      <option key={c} value={c}>
                        {CONCEPT_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-white/[0.08] bg-[#101318] p-2.5 space-y-2">
            <div className="text-[11px] font-medium text-[#E5E7EB]">
              Zoom-out test (option {String.fromCharCode(65 + sel)})
            </div>
            <div className="text-[10px] text-[#9CA3AF]">
              Agar is chhote size par text aur emotion saaf na dikhe, to simplify karein.
            </div>
            <div className="flex flex-wrap items-start gap-2">
              <img src={previews[sel]} alt="" className="w-[128px] h-[72px] rounded object-cover" />
              {(['#0F0F0F', '#FFFFFF'] as const).map((bg) => (
                <div key={bg} className="w-[168px] p-1.5 rounded" style={{ background: bg }}>
                  <img src={previews[sel]} alt="" className="w-full aspect-video rounded object-cover" />
                  <div className="mt-1 text-[10px] leading-tight font-semibold line-clamp-2" style={{ color: bg === '#FFFFFF' ? '#0F0F0F' : '#F1F1F1' }}>
                    {title || 'Video title'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="text-[10px] text-[#6B7280] leading-relaxed">
        Export: 1280x720 JPG, sRGB, 2 MB se kam. A/B test ke liye alag concepts chunein (face+text, big number,
        clean visual), sirf rang ya font na badlein. Sirf apni video ke asli hook ka vaada karein, aur copyright
        wali photos ya play-button jaise icons na jodein.
      </div>
    </div>
  );
}
