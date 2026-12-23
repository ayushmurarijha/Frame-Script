import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Download, ImagePlus, Loader2, X } from 'lucide-react';
import type { SceneItem } from '../types/video';
import { renderSceneVisualOnly } from '../engine/videoCanvasRenderer';
import { computeCalloutTriggerTime } from '../engine/speechMotionSync';
import { pickThumbnailCandidates } from '../utils/thumbnailPicker';
import { createStoreZipBytes } from '../utils/distributionTools';
import {
  SAFE_ZONES_FRACTION,
  THUMB_H,
  THUMB_MAX_BYTES,
  THUMB_W,
  checkThumbnailFrameContrast,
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
  /** Stable key: scene id for auto frames, `custom-N` for photos the user added. */
  key: string;
  custom?: boolean;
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
const MAX_CUSTOM_PHOTOS = 8;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Draws an image on a 1280x720 canvas like CSS object-fit: cover, so any photo shape fills the thumbnail. */
export function drawCover(img: CanvasImageSource, iw: number, ih: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx || iw <= 0 || ih <= 0) return canvas;
  const scale = Math.max(THUMB_W / iw, THUMB_H / ih);
  const w = iw * scale;
  const h = ih * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
  return canvas;
}

async function blobToCover(blob: Blob): Promise<HTMLCanvasElement> {
  if (!blob.type.startsWith('image/')) throw new Error('Ye image file nahi hai.');
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('Photo 20 MB se badi hai.');
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Photo khul nahi paayi.'));
      img.src = url;
    });
    return drawCover(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SEARCH_SITES: { label: string; url: (q: string) => string; hint: string }[] = [
  {
    label: 'Google Images',
    url: (q) => `https://www.google.com/search?tbm=isch&tbs=sur:fmc&q=${q}`,
    hint: 'Usage rights: reuse with modification filter laga hua hai',
  },
  { label: 'Bing', url: (q) => `https://www.bing.com/images/search?q=${q}`, hint: 'Tools > License se filter karein' },
  { label: 'Pexels', url: (q) => `https://www.pexels.com/search/${q}/`, hint: 'Free to use' },
  { label: 'Unsplash', url: (q) => `https://unsplash.com/s/photos/${q}`, hint: 'Free to use' },
  { label: 'Pixabay', url: (q) => `https://pixabay.com/images/search/${q}/`, hint: 'Free to use' },
  { label: 'Openverse', url: (q) => `https://openverse.org/search/image?q=${q}`, hint: 'Creative Commons' },
];

export function ThumbnailFramePicker({ scenes, imageCache, title, script, suggestedTexts = [] }: Props) {
  const [autoFrames, setAutoFrames] = useState<FrameMeta[]>([]);
  const autoBasesRef = useRef<HTMLCanvasElement[]>([]);
  const [customPhotos, setCustomPhotos] = useState<{ key: string; name: string; canvas: HTMLCanvasElement }[]>([]);
  const customCounter = useRef(0);
  const [photoUrl, setPhotoUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [concepts, setConcepts] = useState<Record<string, Concept>>({});
  const [showZones, setShowZones] = useState(false);
  const [selected, setSelected] = useState(0);
  const [version, setVersion] = useState(0);
  const deferredHeadline = useDeferredValue(headline);

  // Photos the user added come first, then the auto-picked scene frames.
  const frames = useMemo<FrameMeta[]>(
    () => [
      ...customPhotos.map((c) => ({
        key: c.key,
        custom: true,
        sceneId: c.key,
        index: -1,
        score: 0,
        reasons: ['Meri photo', c.name.slice(0, 24)],
        statText: '',
      })),
      ...autoFrames,
    ],
    [customPhotos, autoFrames],
  );
  const bases = useMemo(
    () => [...customPhotos.map((c) => c.canvas), ...autoBasesRef.current],
    // autoBasesRef changes only together with autoFrames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customPhotos, autoFrames],
  );
  const conceptOf = (key: string, i: number): Concept => concepts[key] ?? DEFAULT_CONCEPTS[i % DEFAULT_CONCEPTS.length];

  const addPhotoBlobs = async (blobs: Blob[], names: string[] = []) => {
    const added: { key: string; name: string; canvas: HTMLCanvasElement }[] = [];
    const errors: string[] = [];
    for (let i = 0; i < blobs.length; i++) {
      if (customPhotos.length + added.length >= MAX_CUSTOM_PHOTOS) {
        errors.push(`Max ${MAX_CUSTOM_PHOTOS} photos.`);
        break;
      }
      try {
        const canvas = await blobToCover(blobs[i]);
        added.push({ key: `custom-${++customCounter.current}`, name: names[i] || 'photo', canvas });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Photo add nahi ho paayi.');
      }
    }
    if (added.length > 0) {
      setCustomPhotos((prev) => [...added, ...prev]);
      setSelected(0);
      setNote(`${added.length} photo add hui. Neeche concept chunein aur download karein.`);
    } else if (errors.length > 0) {
      setNote(errors[0]);
    }
  };

  const addFromUrl = async () => {
    const url = photoUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setNote('Poora image link daalein (https://...).');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      await addPhotoBlobs([await res.blob()], [url.split('/').pop() || 'url']);
      setPhotoUrl('');
    } catch {
      setNote('Ye site direct download nahi karne deti. Photo par right-click > Copy image karke yahan Ctrl+V karein, ya save karke upload karein.');
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+V anywhere on the page: an image on the clipboard becomes a thumbnail base.
  const addPhotoBlobsRef = useRef(addPhotoBlobs);
  addPhotoBlobsRef.current = addPhotoBlobs;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      void addPhotoBlobsRef.current(files, files.map((f) => f.name || 'pasted'));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const searchQuery = encodeURIComponent((headline.trim() || title || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim());

  const frameContrastChecks = useMemo(() => {
    const idx = Math.min(selected, Math.max(0, bases.length - 1));
    const base = bases[idx];
    if (!base) return [];
    try {
      const sampleW = 64;
      const sampleH = 36;
      const probe = document.createElement('canvas');
      probe.width = sampleW;
      probe.height = sampleH;
      const pctx = probe.getContext('2d');
      if (!pctx) return [];
      pctx.drawImage(base, 0, 0, sampleW, sampleH);
      const data = pctx.getImageData(0, 0, sampleW, sampleH).data;
      const count = sampleW * sampleH;
      let sum = 0;
      const lumas = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const l = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
        lumas[i] = l;
        sum += l;
      }
      const avg = sum / count;
      let variance = 0;
      for (let i = 0; i < count; i++) {
        const d = lumas[i] - avg;
        variance += d * d;
      }
      return checkThumbnailFrameContrast(avg, Math.sqrt(variance / count));
    } catch {
      return [];
    }
  }, [bases, selected, version]);

  const checks = useMemo(
    () => [...checkThumbnailText(deferredHeadline, script), ...frameContrastChecks],
    [deferredHeadline, script, frameContrastChecks],
  );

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
            key: pick.sceneId,
            sceneId: pick.sceneId,
            index: pick.index,
            score: Math.round(pick.score),
            reasons: pick.reasons,
            statText: pickBigNumber(scene.calloutStat, scene.narration),
          });
        }
        autoBasesRef.current = bases;
        setAutoFrames(metas);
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
        composeThumbnail(bases[i], conceptOf(f.key, i), deferredHeadline, f.statText || pickBigNumber(deferredHeadline), showZones).toDataURL(
          'image/jpeg',
          0.82,
        ),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frames, bases, concepts, deferredHeadline, showZones, version],
  );

  const exportFrame = (i: number) => {
    const f = frames[i];
    const canvas = composeThumbnail(
      bases[i],
      conceptOf(f.key, i),
      headline,
      f.statText || pickBigNumber(headline),
      false,
    );
    const enc = encodeJpegUnder((q) => canvas.toDataURL('image/jpeg', q));
    const slug = (title || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = enc.dataUrl;
    a.download = `${slug || 'thumbnail'}-${String.fromCharCode(65 + i)}-${conceptOf(f.key, i)}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNote(
      enc.bytes <= THUMB_MAX_BYTES
        ? `Downloaded: 1280x720, ${(enc.bytes / 1024).toFixed(0)} KB (2 MB se kam).`
        : 'File 2 MB se badi hai, simple photo try karein.',
    );
  };

  const exportAbPackZip = () => {
    if (frames.length === 0) return;
    const conceptsToPack: Concept[] = ['text', 'number', 'clean'];
    const files: Array<{ name: string; data: Uint8Array }> = [];
    const slug = (title || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'thumbnail';

    conceptsToPack.forEach((concept, idx) => {
      const frameIdx = Math.min(idx, frames.length - 1);
      const f = frames[frameIdx];
      const canvas = composeThumbnail(
        bases[frameIdx],
        concept,
        headline,
        f.statText || pickBigNumber(headline),
        false,
      );
      const enc = encodeJpegUnder((q) => canvas.toDataURL('image/jpeg', q));
      const b64 = enc.dataUrl.slice(enc.dataUrl.indexOf(',') + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let b = 0; b < bin.length; b++) bytes[b] = bin.charCodeAt(b);
      files.push({ name: `${slug}-${String.fromCharCode(65 + idx)}-${concept}.jpg`, data: bytes });
    });

    const zipBytes = createStoreZipBytes(files);
    const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-ab-pack.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote('Exported 3-concept A/B Thumbnail Pack (.zip) for YouTube Test & Compare.');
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
        <span>{autoFrames.length > 0 ? 'Find again' : 'Find best frames'}</span>
      </button>
      {note && <div className="text-[11px] text-amber-300">{note}</div>}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
          if (files.length > 0) void addPhotoBlobs(files, files.map((f) => f.name));
        }}
        className={`rounded-md border border-dashed p-2.5 space-y-2 ${
          dragOver ? 'border-[#E85D2A] bg-[#E85D2A]/10' : 'border-white/[0.15] bg-[#101318]'
        }`}
      >
        <div className="text-[11px] font-medium text-[#E5E7EB]">Meri photos (Google ya kahin se bhi)</div>
        <div className="text-[10px] text-[#9CA3AF] leading-relaxed">
          Photo yahan drag karein, Ctrl+V se paste karein (browser mein photo par right-click &gt; Copy image), ya upload
          karein. Ye auto frames ke saath thumbnail base ban jaati hai.
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) void addPhotoBlobs(files, files.map((f) => f.name));
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] text-xs text-white"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>Photo upload karein</span>
        </button>
        <div className="flex gap-1.5">
          <input
            value={photoUrl}
            onChange={(e) => setPhotoUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void addFromUrl()}
            placeholder="Image link paste karein (https://...)"
            className="min-w-0 flex-1 px-2 py-1.5 text-[11px] bg-[#0E1013] border border-white/[0.1] rounded-md text-[#E5E7EB] focus:outline-none focus:border-[#E85D2A]"
          />
          <button
            type="button"
            onClick={() => void addFromUrl()}
            disabled={busy || !photoUrl.trim()}
            className="px-2.5 rounded-md border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] disabled:opacity-45 text-[11px] text-white"
          >
            Add
          </button>
        </div>
        {searchQuery && (
          <div className="space-y-1">
            <div className="text-[10px] text-[#9CA3AF]">Is topic ki photo dhoondhein (naye tab mein khulega):</div>
            <div className="flex flex-wrap gap-1.5">
              {SEARCH_SITES.map((site) => (
                <a
                  key={site.label}
                  href={site.url(searchQuery)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={site.hint}
                  className="px-2 py-1 rounded-full border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] text-[10px] text-[#E5E7EB]"
                >
                  {site.label}
                </a>
              ))}
            </div>
          </div>
        )}
        <div className="text-[10px] text-amber-300/90 leading-relaxed">
          Dhyan rahe: Google par dikhne wali zyada tar photos copyrighted hoti hain. "Free to use" wali sites ya Google ka
          usage-rights filter use karein, warna thumbnail par strike aa sakta hai.
        </div>
      </div>

      {frames.length > 0 && (
        <>
          <button
            type="button"
            onClick={exportAbPackZip}
            className="w-full py-1.5 px-3 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-200 transition-colors"
          >
            Export 3-Concept A/B Thumbnail Pack (.ZIP)
          </button>
          <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
            <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} />
            YouTube safe zones dikhayein (red = duration badge aur progress bar)
          </label>

          <div className="grid grid-cols-2 gap-2">
            {frames.map((f, i) => (
              <div
                key={f.key}
                className={`relative rounded-md border bg-black overflow-hidden ${
                  i === sel ? 'border-[#E85D2A]' : tone[conceptOf(f.key, i)]
                }`}
              >
                {f.custom && (
                  <button
                    type="button"
                    aria-label="Photo hatayein"
                    onClick={() => setCustomPhotos((prev) => prev.filter((c) => c.key !== f.key))}
                    className="absolute right-1 top-1 z-10 rounded-full bg-black/70 p-0.5 text-white hover:bg-black"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <button type="button" onClick={() => setSelected(i)} className="block w-full">
                  <img src={previews[i]} alt={`Option ${String.fromCharCode(65 + i)}`} className="w-full aspect-video object-cover" />
                </button>
                <div className="px-2 py-1.5 bg-[#101318] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 text-[10px] text-[#9CA3AF] leading-tight">
                      <div className="text-[#E5E7EB] font-semibold">
                        {String.fromCharCode(65 + i)} · {f.custom ? 'Meri photo' : `Scene ${f.index + 1} · ${f.score}`}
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
                    value={conceptOf(f.key, i)}
                    onChange={(e) => setConcepts((prev) => ({ ...prev, [f.key]: e.target.value as Concept }))}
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
