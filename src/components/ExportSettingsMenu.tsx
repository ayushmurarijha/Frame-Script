import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { getOffscreenWorkerCapabilities } from '../engine/offscreenRenderWorker';
import type { AspectRatio, ExportFps, ExportQuality, ExportResolution } from '../types/video';
import {
  EXPORT_FPS_OPTIONS,
  EXPORT_QUALITY_PROFILES,
  EXPORT_RESOLUTIONS,
  getExportDimensions,
  getExportEffort,
  type ExportEffort,
} from '../utils/exportQuality';

interface ExportSettingsMenuProps {
  aspectRatio: AspectRatio;
  resolution: ExportResolution;
  fps: ExportFps;
  quality: ExportQuality;
  disabled?: boolean;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ExportFps) => void;
  onQualityChange: (value: ExportQuality) => void;
  preflight?: {
    sceneCount: number;
    warningCount: number;
    missingAudioCount: number;
    totalDurationSec: number;
  };
}

const EFFORT_TEXT: Record<ExportEffort, { label: string; className: string }> = {
  normal: { label: 'Normal render time', className: 'text-[#86EFAC]' },
  slow: { label: 'Slower render: expect a longer wait', className: 'text-[#FCD34D]' },
  'very-slow': {
    label: 'Very slow render: best for short videos or a powerful PC',
    className: 'text-[#FCA5A5]',
  },
};

function SegmentRow<T extends string | number>(props: {
  label: string;
  value: T;
  options: { id: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">{props.label}</div>
      <div className="flex flex-wrap gap-1.5">
        {props.options.map((opt) => {
          const active = opt.id === props.value;
          return (
            <button
              key={String(opt.id)}
              type="button"
              title={opt.hint}
              aria-pressed={active}
              onClick={() => props.onChange(opt.id)}
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-colors ${
                active
                  ? 'border-[#E85D2A] bg-[#E85D2A]/15 text-white'
                  : 'border-white/[0.1] bg-[#181C24] text-[#D1D5DB] hover:border-white/[0.25] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ExportSettingsMenu(props: ExportSettingsMenuProps) {
  const { aspectRatio, resolution, fps, quality, disabled } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const { width, height } = getExportDimensions(aspectRatio, resolution);
  const effort = EFFORT_TEXT[getExportEffort(resolution, fps, quality)];

  return (
    <div ref={rootRef} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="MP4 export quality settings"
        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-white/[0.1] bg-[#181C24] hover:border-white/[0.25] disabled:opacity-45 text-[11px] font-mono text-[#D1D5DB] hover:text-white transition-colors"
      >
        {props.preflight && (props.preflight.warningCount > 0 || props.preflight.missingAudioCount > 0) && (
          <span
            className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
            title="Pre-export warnings detected"
          />
        )}
        {resolution.toUpperCase()} · {fps}fps · {EXPORT_QUALITY_PROFILES[quality].label}
        <ChevronDown className="w-3 h-3" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Export quality settings"
          className="absolute right-0 top-full mt-2 z-50 w-[300px] rounded-lg border border-white/[0.12] bg-[#0F1319] p-3.5 shadow-2xl space-y-3.5"
        >
                    <button
            type="button"
            onClick={() => {
              props.onResolutionChange('480p');
              props.onFpsChange(15);
              props.onQualityChange('draft');
            }}
            className="w-full py-1.5 px-2.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-medium text-emerald-200 transition-colors"
            title="Switch to 480p / 15fps Draft mode for ultra-fast pacing & audio sync checks"
          >
            ⚡ Quick Draft Preview (480p · 15fps)
          </button>
          <SegmentRow
            label="Resolution"
            value={resolution}
            options={EXPORT_RESOLUTIONS.map((r) => ({ id: r.id, label: r.id.toUpperCase().replace('2160P', '4K').replace('1440P', '2K'), hint: r.label }))}
            onChange={props.onResolutionChange}
          />
          <SegmentRow
            label="Frame rate"
            value={fps}
            options={EXPORT_FPS_OPTIONS.map((f) => ({ id: f, label: `${f} fps` }))}
            onChange={props.onFpsChange}
          />
          <SegmentRow
            label="Quality"
            value={quality}
            options={(Object.keys(EXPORT_QUALITY_PROFILES) as ExportQuality[]).map((q) => ({
              id: q,
              label: EXPORT_QUALITY_PROFILES[q].label,
              hint: EXPORT_QUALITY_PROFILES[q].description,
            }))}
            onChange={props.onQualityChange}
          />
          <div className="border-t border-white/[0.08] pt-2.5 space-y-1 text-[11px]">
            <div className="text-[#D1D5DB] font-mono">
              {width} × {height} · {EXPORT_QUALITY_PROFILES[quality].description}
            </div>
            <div className={effort.className}>{effort.label}</div>
          </div>
          {props.preflight && (
            <div className="border-t border-white/[0.08] pt-2.5 space-y-1 text-[11px]">
              <div className="text-[#9CA3AF] font-medium">Pre-Export Dry-Run</div>
              <div className="flex items-center justify-between text-[#D1D5DB] font-mono">
                <span>{props.preflight.sceneCount} scenes</span>
                <span>
                  {Math.floor(props.preflight.totalDurationSec / 60)}m{' '}
                  {Math.round(props.preflight.totalDurationSec % 60)}s
                </span>
              </div>
              <div className={props.preflight.warningCount > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                {props.preflight.warningCount > 0
                  ? `${props.preflight.warningCount} scene warning(s) to review`
                  : '0 scene warnings'}
              </div>
              <div className={props.preflight.missingAudioCount > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                {props.preflight.missingAudioCount > 0
                  ? `${props.preflight.missingAudioCount} scene(s) missing voiceover`
                  : 'All scenes have voiceover'}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
