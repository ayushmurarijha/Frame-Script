import { useState } from 'react';
import { Download, Loader2, Camera } from 'lucide-react';
import type { SceneItem } from '../types/video';
import { renderSceneVisualOnly } from '../engine/videoCanvasRenderer';
import { computeCalloutTriggerTime } from '../engine/speechMotionSync';
import { pickThumbnailCandidates } from '../utils/thumbnailPicker';

interface Props {
  scenes: SceneItem[];
  imageCache: Map<string, HTMLImageElement>;
  title: string;
}

interface Frame {
  sceneId: string;
  index: number;
  score: number;
  reasons: string[];
  dataUrl: string;
}

const THUMB_W = 1280;
const THUMB_H = 720;

export function ThumbnailFramePicker({ scenes, imageCache, title }: Props) {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const handleFind = () => {
    if (scenes.length === 0) return;
    setBusy(true);
    setNote(null);
    // Let the spinner paint before the (synchronous) canvas work starts.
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
        const canvas = document.createElement('canvas');
        canvas.width = THUMB_W;
        canvas.height = THUMB_H;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available.');
        const out: Frame[] = [];
        for (const pick of picks) {
          const scene = scenes[pick.index];
          ctx.clearRect(0, 0, THUMB_W, THUMB_H);
          renderSceneVisualOnly(ctx, THUMB_W, THUMB_H, scene, pick.timeSec, imageCache);
          out.push({
            sceneId: pick.sceneId,
            index: pick.index,
            score: Math.round(pick.score),
            reasons: pick.reasons,
            dataUrl: canvas.toDataURL('image/jpeg', 0.93),
          });
        }
        setFrames(out);
        if (out.length === 0) setNote('Koi suitable frame nahi mila.');
      } catch (err) {
        setNote(err instanceof Error ? err.message : 'Frames render nahi ho paaye.');
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const download = (f: Frame) => {
    const slug = (title || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = f.dataUrl;
    a.download = `${slug || 'thumbnail'}-scene-${f.index + 1}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-[#9CA3AF]">Best thumbnail frames (auto)</span>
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
        <div className="grid grid-cols-2 gap-2">
          {frames.map((f) => (
            <div key={f.sceneId} className="rounded-md border border-white/[0.1] bg-black overflow-hidden">
              <img src={f.dataUrl} alt={`Scene ${f.index + 1}`} className="w-full aspect-video object-cover" />
              <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-[#101318]">
                <div className="min-w-0 text-[10px] text-[#9CA3AF] leading-tight">
                  <div className="text-[#E5E7EB] font-semibold">
                    Scene {f.index + 1} · {f.score}
                  </div>
                  <div className="truncate">{f.reasons.slice(0, 2).join(', ')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => download(f)}
                  className="shrink-0 text-[#F59E0B] hover:text-[#FBBF24]"
                  aria-label="Download frame"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="text-[10px] text-[#6B7280] leading-relaxed">
        1280x720 JPG. Ye frame asli photo aur stat par based hai. Isme text aur logo apni taraf se jod kar final
        thumbnail banayein.
      </div>
    </div>
  );
}
