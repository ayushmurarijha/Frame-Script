import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  Loader2,
  PenTool,
  PlaySquare,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import {
  MUSIC_MOOD_OPTIONS,
  NARRATOR_AVATAR_PRESETS,
  SAMPLE_SCRIPTS,
  VISUAL_STYLE_PRESETS,
  VOICE_PERSONAS,
} from '../data/sampleScripts';
import type {
  AspectRatio,
  AudioSettings,
  MusicMood,
  NarratorAvatarSettings,
  VisualMix,
  VisualStylePresetId,
} from '../types/video';
import { parseJsonResponse } from '../utils/apiClient';
import {
  MAX_RECOMMENDED_VIDEO_MINUTES,
  estimateScriptMetrics,
  parseUniversalScript,
} from '../utils/scriptParser';
import { checkHook } from '../utils/hookCheck';
import { collectSourceCues } from '../utils/sourceChips';

interface ScriptPanelProps {
  title: string;
  script: string;
  aspectRatio: AspectRatio;
  visualMix: VisualMix;
  visualStylePreset: VisualStylePresetId;
  customStylePrompt: string;
  audio: AudioSettings;
  narrator: NarratorAvatarSettings;
  isGenerating: boolean;
  generationStep: string;
  error: string | null;
  onChangeTitle: (title: string) => void;
  onChangeScript: (script: string) => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onChangeVisualMix: (mix: VisualMix) => void;
  onChangeVisualStylePreset: (preset: VisualStylePresetId) => void;
  onChangeCustomStylePrompt: (prompt: string) => void;
  onSelectVoicePersona: (personaId: string) => void;
  onChangeMusicMood: (mood: MusicMood) => void;
  onChangeNarrator: (next: NarratorAvatarSettings) => void;
  onGenerate: () => void;
  onCancelGeneration: () => void;
  onLog?: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

function formatEstimatedRuntime(totalSec: number): string {
  if (totalSec < 60) return `~${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `~${mins}m ${String(secs).padStart(2, '0')}s` : `~${mins}m`;
}

export function ScriptPanel({
  title,
  script,
  aspectRatio,
  visualMix,
  visualStylePreset,
  customStylePrompt,
  audio,
  narrator,
  isGenerating,
  generationStep,
  error,
  onChangeTitle,
  onChangeScript,
  onChangeAspectRatio,
  onChangeVisualMix,
  onChangeVisualStylePreset,
  onChangeCustomStylePrompt,
  onSelectVoicePersona,
  onChangeMusicMood,
  onChangeNarrator,
  onGenerate,
  onCancelGeneration,
  onLog,
}: ScriptPanelProps) {
  const [writerOpen, setWriterOpen] = useState(false);
  const [writerTopic, setWriterTopic] = useState('');
  const [writerTone, setWriterTone] = useState('Documentary');
  const [writerDuration, setWriterDuration] = useState<
    '30s' | '60s' | '2min' | '5min' | '10min' | '20min' | '30min'
  >('60s');
  const [writerLanguage, setWriterLanguage] = useState('English');
  const [writerFormat, setWriterFormat] = useState<'narration' | 'screenplay'>('narration');
  const [isWritingScript, setIsWritingScript] = useState(false);
  const [writerProgressText, setWriterProgressText] = useState('');
  const [writerError, setWriterError] = useState<string | null>(null);
  const [lastHookPreview, setLastHookPreview] = useState<string | null>(null);
  const [showCues, setShowCues] = useState(false);

  const metrics = useMemo(() => estimateScriptMetrics(script, aspectRatio), [script, aspectRatio]);
  const hookReport = useMemo(() => {
    if (!script.trim()) return null;
    try {
      return checkHook(parseUniversalScript(script).spokenScript);
    } catch {
      return null;
    }
  }, [script]);
  const sourceChipCount = useMemo(
    () => collectSourceCues(metrics.visualCues, metrics.visualCues.map(() => 0)).length,
    [metrics.visualCues],
  );
  const hasKnownPersona = VOICE_PERSONAS.some((p) => p.id === audio.voicePersonaId);
  const estimatedMinutes = metrics.estimatedDurationSec / 60;

  const handleWriteScript = async () => {
    const cleanTopic = writerTopic.trim();
    if (cleanTopic.length < 3 || isWritingScript) return;
    setIsWritingScript(true);
    setWriterError(null);
    setWriterProgressText('Drafting 3s Hook & Script...');
    onLog?.('Script Writer', `Drafting ${writerDuration} ${writerTone} script for "${cleanTopic}"...`);

    try {
      const isLongForm =
        writerDuration === '10min' || writerDuration === '20min' || writerDuration === '30min';

      if (!isLongForm) {
        const resp = await fetch('/api/script-writer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: cleanTopic,
            tone: writerTone,
            targetDuration: writerDuration,
            language: writerLanguage,
            format: writerFormat,
          }),
        });
        const data = await parseJsonResponse<{
          title?: string;
          hookPreview?: string;
          script?: string;
          error?: string;
        }>(resp);
        if (!resp.ok || !data.script) {
          throw new Error(data.error || 'Could not generate script from topic.');
        }
        if (data.title) onChangeTitle(data.title);
        onChangeScript(data.script);
        setLastHookPreview(data.hookPreview || null);
        setWriterOpen(false);
        onLog?.(
          'Script Writer',
          `Draft ready (${data.script.split(/\s+/).filter(Boolean).length} words) with 3-second hook.`,
          'success',
        );
        return;
      }

      // Multi-act progressive drafting for 10min, 20min, and 30min scripts
      setWriterProgressText(`Planning ${writerDuration} outline...`);
      const outlineResp = await fetch('/api/script-writer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'outline',
          topic: cleanTopic,
          tone: writerTone,
          targetDuration: writerDuration,
          language: writerLanguage,
          format: writerFormat,
        }),
      });
      const outline = await parseJsonResponse<{
        title?: string;
        hookPreview?: string;
        sections?: Array<{ title: string; summary: string; wordTarget: number }>;
        error?: string;
      }>(outlineResp);
      if (!outlineResp.ok || !outline.sections?.length) {
        throw new Error(outline.error || 'Could not plan long-form script outline.');
      }

      if (outline.title) onChangeTitle(outline.title);
      if (outline.hookPreview) setLastHookPreview(outline.hookPreview);

      const draftedSections: string[] = [];
      for (let i = 0; i < outline.sections.length; i++) {
        const sec = outline.sections[i];
        setWriterProgressText(`Drafting act ${i + 1} of ${outline.sections.length} (${writerDuration})...`);
        const prevText = draftedSections[draftedSections.length - 1] || '';

        const secResp = await fetch('/api/script-writer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'section',
            topic: cleanTopic,
            tone: writerTone,
            targetDuration: writerDuration,
            language: writerLanguage,
            format: writerFormat,
            sectionTitle: sec.title,
            sectionSummary: sec.summary,
            sectionIndex: i,
            totalSections: outline.sections.length,
            previousEnding: prevText.slice(-260),
            sectionWordTarget: sec.wordTarget,
          }),
        });
        const secData = await parseJsonResponse<{ script?: string; error?: string }>(secResp);
        if (!secResp.ok || !secData.script) {
          throw new Error(secData.error || `Could not draft section ${i + 1}.`);
        }
        draftedSections.push(secData.script.trim());
        onChangeScript(draftedSections.join('\n\n'));
      }

      const fullScript = draftedSections.join('\n\n');
      setWriterOpen(false);
      onLog?.(
        'Script Writer',
        `${writerDuration} script ready (${fullScript.split(/\s+/).filter(Boolean).length.toLocaleString()} words across ${outline.sections.length} acts).`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed generating script.';
      setWriterError(msg);
      onLog?.('Script Writer', msg, 'error');
    } finally {
      setIsWritingScript(false);
      setWriterProgressText('');
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5">
      <div>
        <label
          htmlFor="project-title"
          className="block text-xs font-medium text-[#9CA3AF] mb-2"
        >
          Project Title
        </label>
        <input
          id="project-title"
          type="text"
          value={title}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder="Untitled Video"
          className="w-full px-3 py-2 text-sm bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E85D2A] transition-colors"
        />
      </div>

      {/* Built-in AI Script Writer Drawer */}
      <div className="rounded-md border border-white/[0.08] bg-[#101318] overflow-hidden">
        <button
          type="button"
          onClick={() => setWriterOpen((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#F1F3F5]">
            <PenTool className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Write Script From a Topic</span>
          </span>
          {writerOpen ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#9CA3AF]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
          )}
        </button>

        {writerOpen && (
          <div className="px-3 pb-3 pt-1 border-t border-white/[0.06] flex flex-col gap-2.5">
            <input
              type="text"
              value={writerTopic}
              onChange={(e) => setWriterTopic(e.target.value)}
              placeholder="e.g. How ISRO reached Mars cheaper than a Hollywood movie"
              className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/[0.1] rounded text-[#F1F3F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E85D2A]"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Script tone"
                value={writerTone}
                onChange={(e) => setWriterTone(e.target.value)}
                className="px-2 py-1.5 text-xs bg-[#0B0D10] border border-white/[0.1] rounded text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                <option value="Documentary">Documentary</option>
                <option value="Fast Viral Reel">Fast Viral Reel</option>
                <option value="Business Case Study">Business Case Study</option>
                <option value="Science Explainer">Science Explainer</option>
                <option value="Motivational Story">Motivational Story</option>
              </select>

              <select
                aria-label="Target video length"
                value={writerDuration}
                onChange={(e) =>
                  setWriterDuration(
                    e.target.value as
                      | '30s'
                      | '60s'
                      | '2min'
                      | '5min'
                      | '10min'
                      | '20min'
                      | '30min',
                  )
                }
                className="px-2 py-1.5 text-xs bg-[#0B0D10] border border-white/[0.1] rounded text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                <option value="30s">30s Short</option>
                <option value="60s">60s Reel / Intro</option>
                <option value="2min">2 min Deep Dive</option>
                <option value="5min">5 min Feature</option>
                <option value="10min">10 min Documentary</option>
                <option value="20min">20 min Long-Form</option>
                <option value="30min">30 min Full Documentary</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Script language"
                value={writerLanguage}
                onChange={(e) => setWriterLanguage(e.target.value)}
                className="px-2 py-1.5 text-xs bg-[#0B0D10] border border-white/[0.1] rounded text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                <option value="English">English</option>
                <option value="Hinglish">Hinglish</option>
                <option value="Hindi">Hindi</option>
              </select>

              <select
                aria-label="Script format"
                value={writerFormat}
                onChange={(e) =>
                  setWriterFormat(e.target.value as 'narration' | 'screenplay')
                }
                className="px-2 py-1.5 text-xs bg-[#0B0D10] border border-white/[0.1] rounded text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
              >
                <option value="narration">Spoken Script</option>
                <option value="screenplay">Screenplay + Cues</option>
              </select>
            </div>

            {writerError && <div className="text-[11px] text-red-300">{writerError}</div>}

            <button
              type="button"
              onClick={() => void handleWriteScript()}
              disabled={isWritingScript || writerTopic.trim().length < 3}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-45 text-xs font-semibold text-white transition-colors"
            >
              {isWritingScript ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{writerProgressText || 'Drafting 3s Hook & Script...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Write High-Retention Script</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {lastHookPreview && (
        <div className="px-3 py-2 rounded-md border border-amber-500/25 bg-amber-500/[0.06] text-[11px] text-amber-100 leading-snug">
          <span className="font-semibold text-[#F59E0B]">3s Hook: </span>
          {lastHookPreview}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-1.5 gap-2">
          <label htmlFor="video-script" className="text-xs font-medium text-[#9CA3AF]">
            Script or Screenplay
          </label>
          <span className="text-[11px] font-mono tabular-nums text-[#8B93A1] truncate">
            {metrics.spokenWordCount.toLocaleString()} spoken words ·{' '}
            {formatEstimatedRuntime(metrics.estimatedDurationSec)} · ~{metrics.projectedScenes} scenes
          </span>
        </div>

        <textarea
          id="video-script"
          rows={8}
          value={script}
          onChange={(e) => onChangeScript(e.target.value)}
          placeholder={`Paste a script, or mark it up:\n'Narration the voice will read.'\n"Visual hint: what the scene should show"\n'''sound effect: whoosh'''\n\nPlain paragraphs and screenplays (EXT., INT., NARRATOR (V.O.), [SFX]) also work, up to ~30 minutes.`}
          className="w-full px-3.5 py-3 text-sm leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E85D2A] transition-colors resize-y"
        />

        <div className="mt-1.5 text-[11px] text-[#8B93A1] leading-relaxed">
          Optional markup:{' '}
          <code className="text-[#E5E7EB]">{"'narration'"}</code> ·{' '}
          <code className="text-[#E5E7EB]">{'"visual hint"'}</code> ·{' '}
          <code className="text-[#E5E7EB]">{"'''sound effect'''"}</code>
        </div>

        {metrics.isQuoteMarkup && (
          <div className="mt-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-200">
            Quote markup detected: <strong>{metrics.narrationLineCount}</strong> narration lines ·{' '}
            <strong>{metrics.visualCues.length}</strong> visual hints · <strong>{metrics.sfxCount}</strong> sound effects
          </div>
        )}

        {hookReport && hookReport.findings.length > 0 && (
          <div
            className={`mt-1.5 rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
              hookReport.score >= 80
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="font-semibold mb-0.5">Hook check (pehle ~30 sec): {hookReport.score}/100</div>
            <ul className="list-disc pl-4 space-y-0.5">
              {hookReport.findings.map((f) => (
                <li key={f.message}>{f.message}</li>
              ))}
            </ul>
          </div>
        )}

        {metrics.isQuoteMarkup && (
          <div className="mt-1.5 text-[11px] text-[#9CA3AF]">
            On-screen source chips: <strong className="text-[#E5E7EB]">{sourceChipCount}</strong>
            {sourceChipCount === 0 && ' (visual hint mein "Source: Naam" likhein to video par credit chip dikhega)'}
          </div>
        )}

        {estimatedMinutes > MAX_RECOMMENDED_VIDEO_MINUTES && (
          <div className="mt-1.5 text-[11px] text-amber-300/90">
            Estimated runtime exceeds {MAX_RECOMMENDED_VIDEO_MINUTES} min — large exports process in chapters and take longer to render.
          </div>
        )}

        {/* Live Screenplay Cue Telemetry */}
        {metrics.strippedCueCount > 0 && !metrics.isQuoteMarkup && (
          <div className="mt-2 rounded-md border border-white/[0.08] bg-[#101318] px-3 py-2 text-[11px] text-[#9CA3AF]">
            <div className="flex items-center justify-between gap-2">
              <span>
                Screenplay cues detected:{' '}
                <strong className="text-[#E5E7EB]">{metrics.strippedCueCount}</strong> stage
                directions stripped from voiceover into visual prompts
              </span>
              {metrics.visualCues.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCues((v) => !v)}
                  className="text-[#F59E0B] hover:text-[#FBBF24] shrink-0"
                >
                  {showCues ? 'Hide' : 'View'}
                </button>
              )}
            </div>
            {showCues && metrics.visualCues.length > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-white/[0.06] text-[10px] font-mono text-[#CBD5E1] flex flex-col gap-0.5 max-h-24 overflow-y-auto">
                {metrics.visualCues.slice(0, 8).map((c, idx) => (
                  <div key={idx} className="truncate">
                    • {c}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mt-3">
          <div className="text-xs text-[#6B7280] mb-2">Try a starter script</div>
          <div className="grid grid-cols-2 gap-1.5">
            {SAMPLE_SCRIPTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  onChangeTitle(sample.label);
                  onChangeScript(sample.script);
                  setLastHookPreview(null);
                }}
                className="text-left px-2.5 py-2 rounded-md border border-white/[0.08] bg-[#191D24] hover:border-white/[0.2] hover:bg-[#1F242D] transition-colors"
              >
                <div className="text-xs font-medium text-[#E5E7EB] truncate">{sample.label}</div>
                <div className="text-[11px] text-[#6B7280] truncate">{sample.category}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-4">
        <div>
          <div className="text-xs font-medium text-[#9CA3AF] mb-2">Aspect Ratio &amp; Pacing</div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
            {(
              [
                { id: '16:9', label: '16:9 Wide' },
                { id: '9:16', label: '9:16 Reel' },
                { id: '1:1', label: '1:1 Square' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeAspectRatio(item.id)}
                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  aspectRatio === item.id
                    ? 'bg-[#252B36] text-white'
                    : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Consistent Visual Style Preset + Custom Style Box */}
        <div>
          <label htmlFor="visual-style-preset" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
            Visual Style Theme
          </label>
          <select
            id="visual-style-preset"
            value={visualStylePreset}
            onChange={(e) => onChangeVisualStylePreset(e.target.value as VisualStylePresetId)}
            className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
          >
            {VISUAL_STYLE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name} — {preset.description}
              </option>
            ))}
          </select>

          {visualStylePreset === 'custom' && (
            <textarea
              rows={2}
              value={customStylePrompt}
              onChange={(e) => onChangeCustomStylePrompt(e.target.value)}
              placeholder="Describe your consistent visual theme across every scene (e.g. warm hand-painted watercolor cinema with golden rim lighting, no embedded text)"
              className="mt-2 w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E85D2A] resize-none"
            />
          )}
        </div>

        <div>
          <div className="text-xs font-medium text-[#9CA3AF] mb-2">Visual Storytelling Mix</div>
          <div className="flex flex-col gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'balanced', label: 'Balanced Hybrid' },
                  { id: 'motion-story', label: 'Moving Story' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeVisualMix(item.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    visualMix === item.id
                      ? 'bg-[#252B36] text-white'
                      : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'cinematic-doc', label: 'Cinematic' },
                  { id: 'celebrity-heavy', label: 'Celebrity' },
                  { id: 'stickman-heavy', label: 'Stickman' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeVisualMix(item.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    visualMix === item.id
                      ? 'bg-[#252B36] text-white'
                      : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="quick-voice" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
              Voice Persona
            </label>
            <select
              id="quick-voice"
              value={hasKnownPersona ? audio.voicePersonaId : 'custom'}
              onChange={(e) => onSelectVoicePersona(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            >
              {VOICE_PERSONAS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {!hasKnownPersona && <option value="custom">Custom Voice Direction</option>}
            </select>
          </div>
          <div>
            <label htmlFor="quick-music" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
              Background Music
            </label>
            <select
              id="quick-music"
              value={audio.musicMood}
              onChange={(e) => onChangeMusicMood(e.target.value as MusicMood)}
              className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            >
              {MUSIC_MOOD_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Narrator Avatar Picker */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-[#9CA3AF]">Narrator Avatar</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <span className="text-[11px] text-[#8B93A1]">
                {narrator.enabled ? 'On-Screen' : 'Hidden'}
              </span>
              <input
                type="checkbox"
                checked={narrator.enabled}
                onChange={(e) => onChangeNarrator({ ...narrator, enabled: e.target.checked })}
                className="w-3.5 h-3.5 accent-[#E85D2A] rounded"
              />
            </label>
          </div>

          {narrator.enabled && (
            <div className="grid grid-cols-4 gap-1.5">
              {NARRATOR_AVATAR_PRESETS.map((preset) => {
                const active = narrator.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeNarrator({
                        ...narrator,
                        enabled: true,
                        presetId: preset.id,
                        displayName: preset.name,
                        roleLabel: preset.roleLabel,
                      })
                    }
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-md border transition-colors ${
                      active
                        ? 'border-[#E85D2A] bg-[#221A18]'
                        : 'border-white/[0.08] bg-[#191D24] hover:border-white/[0.2]'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full overflow-hidden border border-white/[0.12] bg-[#0E1013] flex items-center justify-center shrink-0">
                      {preset.imageUrl ? (
                        <img
                          src={preset.imageUrl}
                          alt={preset.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <UserRound className="w-4 h-4 text-[#F59E0B]" />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[#E5E7EB] truncate max-w-full">
                      {preset.id === 'illustrated' ? 'Animated' : preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-md border border-red-500/30 bg-red-500/10 text-xs text-red-200 leading-relaxed"
        >
          {error}
        </div>
      )}

      <div className="pt-1">
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating || script.trim().length < 10}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold text-white bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="truncate">{generationStep || 'Generating video...'}</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4 shrink-0" />
                <span>Generate Storyboard & Voiceover</span>
              </>
            )}
          </button>
          {isGenerating && (
            <button
              type="button"
              onClick={onCancelGeneration}
              aria-label="Cancel generation"
              className="shrink-0 inline-flex items-center justify-center px-3 rounded-md border border-white/[0.14] bg-[#191D24] hover:bg-[#252B36] text-xs font-medium text-[#D1D5DB] hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-[#6B7280] flex items-center justify-center gap-1.5">
          <PlaySquare className="w-3.5 h-3.5 shrink-0" />
          <span>Supports short reels &amp; long-form videos up to 30 min with automatic chapter splitting</span>
        </p>
      </div>
    </div>
  );
}
