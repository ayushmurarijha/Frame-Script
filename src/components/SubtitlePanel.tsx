import { buildClickableTranscriptWords } from '../utils/subtitleTypographyV2';
import { useRef, useState } from 'react';
import { parseCustomFontFileName, registerCustomFontInDocument } from '../utils/wordRetimingAndFonts';
import {
  CURATED_SUBTITLE_FONTS,
  listCustomSubtitleFonts,
  registerCustomSubtitleFont,
  buildAssContent,
  buildEnglishSrtContent,
  buildVttContent,
  loadSavedBrandPresets,
  saveBrandPreset,
} from '../utils/subtitleIntelligence';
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
  onSeekToTime?: (timeSec: number) => void;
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
    const dur = Math.max(0.5, scene.duration || 3);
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

export function SubtitlePanel({ subtitles, scenes = [], onChange, onSeekToTime }: SubtitlePanelProps) {
  const fontInputRef = useRef<HTMLInputElement>(null);
  const [customFonts, setCustomFonts] = useState<string[]>(() => listCustomSubtitleFonts());
  const [fontNote, setFontNote] = useState<string | null>(null);

  const handleFontFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: string[] = [];
    for (const file of Array.from(files)) {
      const parsed = parseCustomFontFileName(file.name);
      if (!parsed) {
        setFontNote(`${file.name}: use a .ttf, .otf, .woff or .woff2 file.`);
        continue;
      }
      const ok = await registerCustomFontInDocument({ ...parsed, url: URL.createObjectURL(file) });
      if (ok) {
        registerCustomSubtitleFont(parsed.family);
        added.push(parsed.family);
      } else {
        setFontNote(`${file.name}: the browser could not load this font.`);
      }
    }
    if (added.length > 0) {
      setCustomFonts(listCustomSubtitleFonts());
      setFontNote(`Added ${added.join(', ')}. Custom fonts last for this session; add the file again after a reload.`);
      update({ fontFamily: added[added.length - 1] as SubtitleSettings['fontFamily'] });
    }
  };

  const [brandPresets, setBrandPresets] = useState(() => loadSavedBrandPresets());
  const [newPresetName, setNewPresetName] = useState('');

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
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
          <div className="flex flex-wrap justify-end gap-1">
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-white/[0.1]"
              title="Download original .SRT"
            >
              .SRT
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('captions-english.srt', buildEnglishSrtContent(scenes))}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-emerald-200 border border-white/[0.1]"
              title="Download auto-translated English .SRT"
            >
              EN .SRT
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('captions.vtt', buildVttContent(scenes), 'text/vtt;charset=utf-8')}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-white/[0.1]"
              title="Download WebVTT (.vtt)"
            >
              .VTT
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('captions.ass', buildAssContent(scenes, subtitles))}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-white/[0.1]"
              title="Download styled SubStation Alpha (.ass) for FFmpeg"
            >
              .ASS
            </button>
          </div>
        )}
      </div>

      {/* Saved Style & Brand Presets */}
      <div className="rounded-md border border-white/[0.08] bg-[#101318] p-3 space-y-2">
        <div className="text-xs font-medium text-[#E5E7EB]">Saved Brand Presets</div>
        <div className="flex flex-wrap gap-1.5">
          {brandPresets.map((bp) => (
            <button
              key={bp.id}
              type="button"
              onClick={() => update(bp.settings)}
              className="px-2.5 py-1 rounded text-[11px] bg-white/[0.06] hover:bg-white/[0.14] text-[#E5E7EB] border border-white/[0.08]"
            >
              {bp.name}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            placeholder="Save current style as..."
            className="flex-1 min-w-0 px-2 py-1 text-xs bg-[#0E1013] border border-white/[0.1] rounded text-[#E5E7EB]"
          />
          <button
            type="button"
            onClick={() => {
              if (!newPresetName.trim()) return;
              setBrandPresets(saveBrandPreset(newPresetName, subtitles));
              setNewPresetName('');
            }}
            className="px-2.5 py-1 rounded text-xs font-medium bg-[#E85D2A] hover:bg-[#D45020] text-white"
          >
            Save
          </button>
        </div>
      </div>

      {/* Custom Google Fonts Loader */}
      <div>
        <label htmlFor="subtitle-font-family" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
          Caption Font (Google Fonts + Devanagari)
        </label>
        <select
          id="subtitle-font-family"
          value={subtitles.fontFamily || 'Plus Jakarta Sans'}
          onChange={(e) => update({ fontFamily: e.target.value as SubtitleSettings['fontFamily'] })}
          className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5]"
        >
          {CURATED_SUBTITLE_FONTS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
          {customFonts.map((family) => (
            <option key={`custom-${family}`} value={family}>
              {family} (your file)
            </option>
          ))}
        </select>
        <input
          ref={fontInputRef}
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFontFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fontInputRef.current?.click()}
          className="mt-1.5 text-[11px] text-[#F59E0B] hover:text-[#FBBF24]"
        >
          Add your own font file
        </button>
        {fontNote && <div className="mt-1 text-[11px] text-[#8B93A1]">{fontNote}</div>}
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

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-medium text-[#E5E7EB]">Frosted Glass Backdrop (Broadcast Box)</span>
              <input
                type="checkbox"
                checked={Boolean(subtitles.frostedGlass)}
                onChange={(e) => update({ frostedGlass: e.target.checked })}
                className="w-4 h-4 accent-[#E85D2A] rounded"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-medium text-[#E5E7EB]">Shorts Emoji Pop-Ups (9:16)</span>
              <input
                type="checkbox"
                checked={Boolean(subtitles.emojiPopups)}
                onChange={(e) => update({ emojiPopups: e.target.checked })}
                className="w-4 h-4 accent-[#E85D2A] rounded"
              />
            </label>
            <p className="text-[10px] text-[#6B7280]">
              Tip: Wrap any word in <code className="text-[#9CA3AF]">{'{red:loss}'}</code> or <code className="text-[#9CA3AF]">{'{green:profit}'}</code> for manual color overrides.
            </p>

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

      <div className="border-t border-white/[0.08] pt-4">
        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[#E5E7EB]">Subtle Film Grain &amp; Vignette</div>
            <div className="text-[11px] text-[#6B7280]">
              Adds a cohesive documentary vignette over flat stock photos
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(subtitles.filmGrainVignette)}
            onChange={(e) => update({ filmGrainVignette: e.target.checked })}
            className="w-4 h-4 accent-[#E85D2A] rounded shrink-0"
          />
        </label>
      </div>
      {/* Typography & Captions Lab (v2: Items 31-40) */}
      <div className="rounded-md border border-white/[0.08] bg-[#101318] p-3 space-y-2.5">
        <div className="text-xs font-semibold text-white">Typography &amp; Captions Lab (v2)</div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="flex items-center gap-1.5 text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(subtitles.karaokePillTracking)}
              onChange={(e) => onChange({ ...subtitles, karaokePillTracking: e.target.checked })}
            />
            <span>Karaoke Pill Hop</span>
          </label>
          <label className="flex items-center gap-1.5 text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(subtitles.showSafeMarginGrid)}
              onChange={(e) => onChange({ ...subtitles, showSafeMarginGrid: e.target.checked })}
            />
            <span>Safe-Margin Grid</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <select
            value={subtitles.cueAnimation || 'instant'}
            onChange={(e) => onChange({ ...subtitles, cueAnimation: e.target.value as SubtitleSettings['cueAnimation'] })}
            className="px-2 py-1 bg-[#0E1013] border border-white/[0.1] rounded text-[#E5E7EB]"
          >
            <option value="instant">Anim: Instant</option>
            <option value="slide-up">Anim: Slide Up</option>
            <option value="pop-bounce">Anim: Pop Bounce</option>
            <option value="typewriter">Anim: Typewriter</option>
          </select>
          <select
            value={subtitles.exportMode || 'burned-in'}
            onChange={(e) => onChange({ ...subtitles, exportMode: e.target.value as SubtitleSettings['exportMode'] })}
            className="px-2 py-1 bg-[#0E1013] border border-white/[0.1] rounded text-[#E5E7EB]"
          >
            <option value="burned-in">Export: Burned-In</option>
            <option value="soft-track">Export: Textless + SRT</option>
          </select>
          <select
            value={subtitles.textDirection || 'auto'}
            onChange={(e) => onChange({ ...subtitles, textDirection: e.target.value as SubtitleSettings['textDirection'] })}
            className="px-2 py-1 bg-[#0E1013] border border-white/[0.1] rounded text-[#E5E7EB]"
          >
            <option value="auto">Dir: Auto (LTR/RTL)</option>
            <option value="ltr">Dir: Left-to-Right</option>
            <option value="rtl">Dir: Right-to-Left (Urdu/Arabic)</option>
          </select>
          <select
            value={subtitles.numberFormatStyle || 'indian'}
            onChange={(e) => onChange({ ...subtitles, numberFormatStyle: e.target.value as SubtitleSettings['numberFormatStyle'] })}
            className="px-2 py-1 bg-[#0E1013] border border-white/[0.1] rounded text-[#E5E7EB]"
          >
            <option value="indian">Numbers: ₹ Crore / Lakh</option>
            <option value="international">Numbers: $M / $B</option>
          </select>
        </div>

        <div className="space-y-1.5 text-[11px] text-[#9CA3AF]">
          <div className="flex items-center gap-2">
            <span className="w-24">Line Cap:</span>
            <input
              type="range"
              min={18}
              max={45}
              value={subtitles.maxCharsPerLine ?? 32}
              onChange={(e) => onChange({ ...subtitles, maxCharsPerLine: Number(e.target.value) })}
              className="flex-1"
            />
            <span className="font-mono w-10 text-right">{subtitles.maxCharsPerLine ?? 32}ch</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-24">Outline Width:</span>
            <input
              type="range"
              min={0}
              max={8}
              value={subtitles.outlineWidth ?? 3}
              onChange={(e) => onChange({ ...subtitles, outlineWidth: Number(e.target.value) })}
              className="flex-1"
            />
            <span className="font-mono w-10 text-right">{subtitles.outlineWidth ?? 3}px</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-24">Shadow Blur:</span>
            <input
              type="range"
              min={0}
              max={24}
              value={subtitles.shadowBlur ?? 8}
              onChange={(e) => onChange({ ...subtitles, shadowBlur: Number(e.target.value) })}
              className="flex-1"
            />
            <span className="font-mono w-10 text-right">{subtitles.shadowBlur ?? 8}px</span>
          </div>
        </div>

        {/* 40. Click-to-Seek Caption Transcript */}
        {scenes.length > 0 && onSeekToTime && (
          <div className="pt-1 border-t border-white/[0.06] space-y-1">
            <div className="text-[10px] font-medium text-[#9CA3AF]">Click any word to seek playhead</div>
            <div className="max-h-24 overflow-y-auto p-1.5 rounded bg-[#0E1013] border border-white/[0.06] flex flex-wrap gap-1">
              {buildClickableTranscriptWords(scenes).slice(0, 80).map((item, idx) => (
                <button
                  key={`${item.sceneId}-${idx}`}
                  type="button"
                  onClick={() => onSeekToTime(item.globalTimeSec)}
                  className="px-1 py-0.5 rounded text-[10px] text-[#D1D5DB] hover:bg-amber-500/25 hover:text-amber-200 transition-colors"
                  title={`Jump to ${item.globalTimeSec.toFixed(2)}s`}
                >
                  {item.word}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
