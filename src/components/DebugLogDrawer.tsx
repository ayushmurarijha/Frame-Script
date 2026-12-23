import { useEffect, useState } from 'react';
import { Activity, Check, Copy, Loader2, Terminal, Trash2, X } from 'lucide-react';
import type { DebugLogEntry } from '../types/video';
import { parseJsonResponse } from '../utils/apiClient';

interface DebugLogDrawerProps {
  open: boolean;
  logs: DebugLogEntry[];
  onClose: () => void;
  onClearLogs: () => void;
  onLog: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

interface HealthCheckResult {
  ok: boolean;
  keyConfigured: boolean;
  textModelOk: boolean;
  latencyMs: number;
  ffmpegAvailable: boolean;
  ffmpegVersion: string;
  message: string;
}

export function DebugLogDrawer({
  open,
  logs,
  onClose,
  onClearLogs,
  onLog,
}: DebugLogDrawerProps) {
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [quota, setQuota] = useState<{ date: string; counts: Record<string, number>; limits: Record<string, number> } | null>(null);
  const [envHealth, setEnvHealth] = useState<{
    geminiKeyConfigured: boolean;
    pexelsKeyConfigured: boolean;
    unsplashKeyConfigured: boolean;
    pixabayKeyConfigured: boolean;
    ffmpegAvailable: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch('/api/diagnostics/quota').then((r) => (r.ok ? r.json() : null)).then((d) => d && setQuota(d)).catch(() => {});
    fetch('/api/diagnostics/env').then((r) => (r.ok ? r.json() : null)).then((d) => d && setEnvHealth(d)).catch(() => {});
  }, [open]);

  if (!open) return null;

  const runHealthCheck = async () => {
    setTesting(true);
    try {
      const resp = await fetch('/api/diagnostics/test-key');
      const data = await parseJsonResponse<HealthCheckResult>(resp);
      setHealth(data);
      onLog(
        'Health Check',
        `${data.message}${data.ffmpegVersion ? ` (${data.ffmpegVersion})` : ''}`,
        data.ok && data.ffmpegAvailable ? 'success' : 'warn',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Diagnostics request failed.';
      onLog('Health Check', msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleCopyLogs = async () => {
    const text = logs
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.stage}: ${l.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text || 'No logs recorded yet.');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md h-full bg-[#12151B] border-l border-white/[0.1] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#F59E0B]" />
            <h2 className="font-display text-sm font-semibold text-white">
              Diagnostics &amp; Live Log
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagnostics"
            className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One-Click API Connection & FFmpeg Health Check (strictly zero API key input fields) */}
        <div className="p-4 border-b border-white/[0.08] bg-[#161A22] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-white">Server Connection &amp; FFmpeg</div>
              <div className="text-[11px] text-[#8B93A1]">
                Tests API routing and local video encoder availability
              </div>
            </div>
            <button
              type="button"
              onClick={() => void runHealthCheck()}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-50 text-xs font-semibold text-white transition-colors shrink-0"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>Test Connection</span>
            </button>
          </div>

          {health && (
            <div className="rounded-md border border-white/[0.08] bg-[#0E1013] p-3 text-xs flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#9CA3AF]">API Connection</span>
                <span
                  className={
                    health.ok
                      ? 'text-emerald-400 font-medium'
                      : 'text-amber-300 font-medium'
                  }
                >
                  {health.ok ? `Connected (${health.latencyMs}ms)` : 'Issue detected'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9CA3AF]">FFmpeg Renderer</span>
                <span
                  className={
                    health.ffmpegAvailable
                      ? 'text-emerald-400 font-medium'
                      : 'text-red-400 font-medium'
                  }
                >
                  {health.ffmpegAvailable ? 'Ready' : 'Missing'}
                </span>
              </div>
              <p className="text-[11px] text-[#8B93A1] pt-1 border-t border-white/[0.06]">
                {health.message}
              </p>
            </div>
          )}
        </div>

        {/* Environment Health Check & Daily API Quota Dashboard */}
        {(envHealth || quota) && (
          <div className="p-4 border-b border-white/[0.08] bg-[#13171F] space-y-3 text-xs">
            {envHealth && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#9CA3AF]">Environment Health</div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  <span className={envHealth.ffmpegAvailable ? 'px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300' : 'px-2 py-0.5 rounded bg-red-500/15 text-red-300'}>
                    FFmpeg {envHealth.ffmpegAvailable ? 'OK' : 'Missing'}
                  </span>
                  <span className={envHealth.geminiKeyConfigured ? 'px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300' : 'px-2 py-0.5 rounded bg-amber-500/15 text-amber-300'}>
                    Gemini {envHealth.geminiKeyConfigured ? 'OK' : 'No Key'}
                  </span>
                  <span className={envHealth.pexelsKeyConfigured ? 'px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300' : 'px-2 py-0.5 rounded bg-white/[0.06] text-[#9CA3AF]'}>
                    Pexels {envHealth.pexelsKeyConfigured ? 'OK' : 'Opt'}
                  </span>
                  <span className={envHealth.unsplashKeyConfigured ? 'px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300' : 'px-2 py-0.5 rounded bg-white/[0.06] text-[#9CA3AF]'}>
                    Unsplash {envHealth.unsplashKeyConfigured ? 'OK' : 'Opt'}
                  </span>
                </div>
              </div>
            )}
            {quota && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[#9CA3AF]">Daily API Quota ({quota.date})</div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                  {Object.entries(quota.counts).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between px-2 py-1 rounded bg-[#0E1013] border border-white/[0.06]">
                      <span className="capitalize text-[#CBD5E1]">{k}</span>
                      <span className="text-amber-300">{v}/{quota.limits[k] ?? '∞'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Timestamped Event Stream */}
        <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between text-xs">
          <span className="text-[#9CA3AF] font-mono tabular-nums">
            {logs.length} {logs.length === 1 ? 'event' : 'events'}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleCopyLogs()}
              className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-white transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-red-400 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5 font-mono text-[11px]">
          {logs.length === 0 ? (
            <div className="text-[#6B7280] text-center py-8 font-sans text-xs">
              Studio events (script parsing, storyboard waves, voice synthesis, visual fallbacks,
              and FFmpeg renders) appear here in real time.
            </div>
          ) : (
            logs.map((entry) => {
              const badgeColor =
                entry.level === 'error'
                  ? 'text-red-400'
                  : entry.level === 'warn'
                    ? 'text-amber-300'
                    : entry.level === 'success'
                      ? 'text-emerald-400'
                      : 'text-[#60A5FA]';
              return (
                <div
                  key={entry.id}
                  className="px-2.5 py-2 rounded bg-[#0E1013] border border-white/[0.06] leading-relaxed"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className={`font-semibold uppercase tracking-wide ${badgeColor}`}>
                      {entry.stage}
                    </span>
                    <span className="text-[#6B7280] tabular-nums">{entry.timestamp}</span>
                  </div>
                  <div className="text-[#E5E7EB] mt-0.5 break-words">{entry.message}</div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
