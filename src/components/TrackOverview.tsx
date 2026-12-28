import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { convertScenesToMultiTrack, type TrackId } from '../engine/multiTrackTimeline';
import type { SceneItem } from '../types/video';

interface Props {
  scenes: SceneItem[];
  onSelectScene?: (sceneId: string) => void;
}

const ORDER: TrackId[] = ['V3', 'V2', 'V1', 'A1', 'A2', 'A3'];

/** Read-only lane view: visuals, overlays, captions, voice, music and effects on separate tracks. */
export default function TrackOverview({ scenes, onSelectScene }: Props) {
  const [open, setOpen] = useState(false);
  const timeline = useMemo(() => (open ? convertScenesToMultiTrack(scenes) : null), [open, scenes]);
  const total = Math.max(0.1, timeline?.totalDurationSec ?? 0.1);

  return (
    <div className="border-t border-white/[0.06] bg-[#0B0D10]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#9CA3AF] hover:text-white"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        Tracks (V1–V3, A1–A3)
      </button>
      {timeline && (
        <div className="px-3 pb-2 flex flex-col gap-1 overflow-x-auto">
          {ORDER.map((id) => {
            const track = timeline.tracks[id];
            return (
              <div key={id} className="flex items-center gap-2">
                <div className="w-40 shrink-0 truncate text-[10px] text-[#8B93A1]">{track.name}</div>
                <div className="relative h-4 flex-1 min-w-[480px] rounded bg-white/[0.04]">
                  {track.clips.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      title={`${clip.label} (${clip.durationSec.toFixed(1)}s)`}
                      onClick={() => clip.sceneId && onSelectScene?.(clip.sceneId)}
                      className={`absolute top-0 h-4 rounded-sm border border-black/40 ${
                        track.kind === 'video' ? 'bg-[#E85D2A]/70 hover:bg-[#E85D2A]' : 'bg-sky-500/60 hover:bg-sky-400'
                      }`}
                      style={{
                        left: `${(clip.startSec / total) * 100}%`,
                        width: `${Math.max(0.3, (clip.durationSec / total) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
