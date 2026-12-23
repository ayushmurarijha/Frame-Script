import type {
  SceneItem,
  SubtitlePosition,
  SubtitlePreset,
  SubtitleSettings,
  SubtitleSize,
} from '../types/video';

interface SubtitlePanelProps {
  subtitles: SubtitleSettings;
  scenes?: SceneItem[];
  onChange: (next: SubtitleSettings) => void;
}

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function buildSrtContent(scenes: SceneItem[]): string {
  const blocks: string[] = [];
  let cursor = 0;
  let index = 1;
  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.audioDuration || scene.duration || 3);
    const text = (scene.subtitleText || scene.narration || '').trim();
    if (text) {
      blocks.push(`${index}
${formatSrtTime(cursor)} --> ${formatSrtTime(cursor + dur)}
${text}`);
      index++;
    }
    cursor += dur;
  }
  return blocks.join("\n\n") + "\n";
}

const PRESETS: Array<{ id: SubtitlePreset; name: string; desc: string }> = [
  { id: 'creator-pop', name: 'Creator Pop', desc: 'Bold outlined captions with active-word punch' },
  { id: 'broadcast-box', name: 'Broadcast Box', desc: 'Dark translucent bar with crisp studio text' },
  { id: 'cinema-classic', name: 'Cinema Classic', desc: 'Refined shadow typography for documentaries' },
  { id: 'minimal-ink', name: 'Minimal Ink', desc: 'Adaptive clean ink for whiteboard & dark frames' },
  { id: 'off', name: 'Subtitles Off', desc: 'Hide all captions during playback and export' },
];

const ACCENT_SWATCHES = [
  { color: '#F59E0B', name: 'Amber' },
  { color: '#E85D2A', name: 'Vermilion' },
  { color: '#FDE047', name: 'Highlight Yellow' },
  { color: '#38BDF8', name: 'Sky Blue' },
  { color: '#34D399', name: 'Emerald' },
  { color: '#FFFFFF', name: 'Pure White' },
];

export function SubtitlePanel({ subtitles, scenes = [], onChange }: SubtitlePanelProps) {
  const handleDownloadSrt = () => {
    if (scenes.length === 0) return;
    const srt = buildSrtContent(scenes);
    const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'captions.srt';
    a.click();
    URL.revokeObjectURL(url);
  };
  const update = (patch: Partial<SubtitleSettings>) => onChange({ ...subtitles, ...patch });

  return (
    <div className="flex flex-col gap-6 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Subtitle Requirements</h2>
          <p className="text-xs text-[#8B93A1] mt-1">
            Changes update the video monitor and final export immediately.
          </p>
        </div>
        {scenes.length > 0 && (
          <button
            type="button"
            onClick={handleDownloadSrt}
            className="shrink-0 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-white/[0.1] transition-colors"
            title="Download .SRT caption file for YouTube"
          >
            Export .SRT
          </button>
        )}
      </div>

      <div>
        <div className="text-xs font-medium text-[#9CA3AF] mb-2">Caption Style</div>
        <div className="flex flex-col gap-1.5">
          {PRESETS.map((preset) => {
            const active = subtitles.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => update({ preset: preset.id })}
                className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors ${
                  active
                    ? 'border-[#E85D2A] bg-[#221A18]'
                    : 'border-white/[0.08] bg-[#14171D] hover:border-white/[0.18]'
                }`}
              >
                <div className="text-xs font-semibold text-white">{preset.name}</div>
                <div className="text-[11px] text-[#8B93A1] mt-0.5">{preset.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {subtitles.preset !== 'off' && (
        <>
          <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-4">
            <div>
              <div className="text-xs font-medium text-[#9CA3AF] mb-2">Vertical Placement</div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                {(['top', 'middle', 'bottom'] as SubtitlePosition[]).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => update({ position: pos })}
                    className={`py-1.5 text-xs font-medium rounded capitalize transition-colors ${
                      subtitles.position === pos
                        ? 'bg-[#252B36] text-white'
                        : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#9CA3AF] mb-2">Text Size</div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                {(['small', 'medium', 'large'] as SubtitleSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => update({ size: sz })}
                    className={`py-1.5 text-xs font-medium rounded capitalize transition-colors ${
                      subtitles.size === sz
                        ? 'bg-[#252B36] text-white'
                        : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#9CA3AF] mb-2">Pacing (Words Per Cue)</div>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                {[
                  { n: 3, label: '3 Fast' },
                  { n: 4, label: '4 Crisp' },
                  { n: 8, label: '8 Std' },
                  { n: 24, label: 'Full' },
                ].map((opt) => (
                  <button
                    key={opt.n}
                    type="button"
                    onClick={() => update({ wordsPerCue: opt.n })}
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      subtitles.wordsPerCue === opt.n
                        ? 'bg-[#252B36] text-white'
                        : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-3.5">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-medium text-[#E5E7EB]">Highlight Active Spoken Word</span>
              <input
                type="checkbox"
                checked={subtitles.highlightActiveWord}
                onChange={(e) => update({ highlightActiveWord: e.target.checked })}
                className="w-4 h-4 accent-[#E85D2A] rounded"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-medium text-[#E5E7EB]">Uppercase Captions</span>
              <input
                type="checkbox"
                checked={subtitles.uppercase}
                onChange={(e) => update({ uppercase: e.target.checked })}
                className="w-4 h-4 accent-[#E85D2A] rounded"
              />
            </label>

            {subtitles.highlightActiveWord && (
              <div>
                <div className="text-xs font-medium text-[#9CA3AF] mb-2">Highlight Color</div>
                <div className="flex items-center gap-2">
                  {ACCENT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.color}
                      type="button"
                      title={swatch.name}
                      aria-label={swatch.name}
                      onClick={() => update({ accentColor: swatch.color })}
                      className={`w-7 h-7 rounded-full border transition-transform ${
                        subtitles.accentColor === swatch.color
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.color }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="subtitle-sync-offset" className="text-xs font-medium text-[#9CA3AF]">
                  Voice Sync Fine-Tune
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-[#E5E7EB]">
                    {(subtitles.syncOffsetMs ?? 0) > 0
                      ? `+${subtitles.syncOffsetMs}ms`
                      : `${subtitles.syncOffsetMs ?? 0}ms`}
                  </span>
                  {(subtitles.syncOffsetMs ?? 0) !== 0 && (
                    <button
                      type="button"
                      onClick={() => update({ syncOffsetMs: 0 })}
                      className="text-[11px] text-[#F59E0B] hover:text-[#FBBF24]"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <input
                id="subtitle-sync-offset"
                type="range"
                min={-400}
                max={400}
                step={20}
                value={subtitles.syncOffsetMs ?? 0}
                onChange={(e) => update({ syncOffsetMs: Number(e.target.value) })}
                className="w-full"
              />
              <div className="flex items-center justify-between text-[11px] text-[#6B7280] mt-1">
                <span>Later</span>
                <span>Auto-locked</span>
                <span>Earlier</span>
              </div>
            </div>
          </div>
        </>
      )}

      <div className="border-t border-white/[0.08] pt-4">
        <label htmlFor="watermark-handle" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
          Channel Watermark / Handle (optional)
        </label>
        <input
          id="watermark-handle"
          type="text"
          value={subtitles.watermarkHandle ?? ''}
          onChange={(e) => update({ watermarkHandle: e.target.value })}
          placeholder="@yourchannel"
          maxLength={36}
          className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#E5E7EB] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E85D2A]"
        />
        <p className="text-[11px] text-[#6B7280] mt-1">
          Renders subtly in the top-right corner and fades out during the final 15s end-screen zone.
        </p>
      </div>
    </div>
  );
}
