import { useMemo, useState } from 'react';
import {
  applySeriesFraming,
  computeScriptDiffAgainstScenes,
  computeSpokenClarityScore,
  computeTargetRuntimePacing,
  detectBusinessJargon,
  extractStressMarkers,
  findUncitedFactClaims,
  generateHookAbVariants,
  importMarkdownScript,
  loadSeriesTemplates,
} from '../utils/scriptResearchV2';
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
  SceneItem,
  StoryboardTonePreset,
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
import {
  STORYBOARD_TONE_PRESETS,
  generateBeatSheet,
  extractUnverifiedClaims,
  computeScriptSceneDiff,
  predictRetentionDropOffs,
  normalizeHinglish,
  analyzeCallbacks,
  analyzeReadingLevelAndJargon,
  type BeatAct,
  type SceneDiffItem,
} from '../utils/scriptIntelligence';

interface ScriptPanelProps {
  title: string;
  script: string;
  aspectRatio: AspectRatio;
  visualMix: VisualMix;
  visualStylePreset: VisualStylePresetId;
  tonePreset: StoryboardTonePreset;
  scenes?: SceneItem[];
  approvedBeatSheet?: BeatAct[];
  customStylePrompt: string;
  onChangeTonePreset: (preset: StoryboardTonePreset) => void;
  onApproveBeatSheet?: (beats: BeatAct[]) => void;
  onSyncChangedScenes?: (diffs: SceneDiffItem[]) => void;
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
  onRunFullProduction?: () => void;
  isRunningFullProduction?: boolean;
  uiMode?: 'simple' | 'pro';
  onInsertSponsorSlot?: (brandName: string, durationSec: 30 | 60) => void;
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
  tonePreset,
  scenes = [],
  approvedBeatSheet = [],
  customStylePrompt,
  onChangeTonePreset,
  onApproveBeatSheet,
  onSyncChangedScenes,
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
  onRunFullProduction,
  isRunningFullProduction = false,
  uiMode = 'pro',
  onInsertSponsorSlot,
  onCancelGeneration,
  onLog,
}: ScriptPanelProps) {
  const [writerOpen, setWriterOpen] = useState(false);
  const [intelOpen, setIntelOpen] = useState(false);
  const [intelTab, setIntelTab] = useState<'beats' | 'claims' | 'retention' | 'callbacks' | 'jargon'>('beats');
  const [draftBeats, setDraftBeats] = useState<BeatAct[]>([]);
  const [hinglishNote, setHinglishNote] = useState<string | null>(null);

  const unverifiedClaims = useMemo(() => extractUnverifiedClaims(script), [script]);
  const retentionBlocks = useMemo(() => predictRetentionDropOffs(script), [script]);
  const callbackLoops = useMemo(() => analyzeCallbacks(script), [script]);
  const readingReport = useMemo(() => analyzeReadingLevelAndJargon(script), [script]);
  const sceneDiffs = useMemo(() => computeScriptSceneDiff(script, scenes), [script, scenes]);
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

  const [researchLabOpen, setResearchLabOpen] = useState(false);
  const [targetMinutes, setTargetMinutes] = useState(8);
  const [sponsorBrand, setSponsorBrand] = useState('');
  const [sponsorDur, setSponsorDur] = useState<30 | 60>(30);
  const [selectedSeriesId, setSelectedSeriesId] = useState('business-case-study');
  const [stressSyncMsg, setStressSyncMsg] = useState<string | null>(null);
  const seriesTemplates = useMemo(() => loadSeriesTemplates(), []);
  const uncitedClaims = useMemo(() => findUncitedFactClaims(script), [script]);
  const clarityReport = useMemo(() => computeSpokenClarityScore(script), [script]);
  const hookVariants = useMemo(() => generateHookAbVariants(title, script), [title, script]);
  const jargonMatches = useMemo(() => detectBusinessJargon(script), [script]);
  const pacingReport = useMemo(() => computeTargetRuntimePacing(script, targetMinutes), [script, targetMinutes]);
  const stressInfo = useMemo(() => extractStressMarkers(script), [script]);
  const scriptDiff = useMemo(() => computeScriptDiffAgainstScenes(script, scenes), [script, scenes]);
  const modifiedSceneCount = scriptDiff.filter((d) => d.needsRevoice).length;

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

        {/* Custom System Prompt Tone Preset */}
        <div>
          <label htmlFor="storyboard-tone-preset" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
            Storyboard Tone Preset
          </label>
          <select
            id="storyboard-tone-preset"
            value={tonePreset}
            onChange={(e) => onChangeTonePreset(e.target.value as StoryboardTonePreset)}
            className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
          >
            {STORYBOARD_TONE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name} — {preset.description}
              </option>
            ))}
          </select>
        </div>

        {/* Script Intelligence Suite (Beat-Sheet, Claims, Retention, Hinglish, Callbacks, Jargon) */}
        <div className="rounded-md border border-white/[0.08] bg-[#101318] overflow-hidden">
          <button
            type="button"
            onClick={() => setIntelOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-[#E5E7EB] hover:bg-white/[0.03] transition-colors"
          >
            <span>Script Intelligence</span>
            <span className="text-[10px] font-mono text-[#9CA3AF]">
              {unverifiedClaims.length} claims · {readingReport.level}
            </span>
          </button>

          {intelOpen && (
            <div className="border-t border-white/[0.08] p-3 space-y-3">
              {/* Quick 1-click Hinglish Normalizer & Jargon Simplifier */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const res = normalizeHinglish(script);
                    if (res.replacements.length > 0) {
                      onChangeScript(res.text);
                      setHinglishNote(`Standardized ${res.replacements.reduce((a, b) => a + b.count, 0)} Hinglish spelling(s).`);
                    } else {
                      setHinglishNote('Hinglish spellings already look clean.');
                    }
                  }}
                  className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-white/[0.08]"
                >
                  Normalize Hinglish
                </button>
                {readingReport.jargonHits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeScript(readingReport.simplifiedScript);
                      setHinglishNote(`Simplified ${readingReport.jargonHits.length} academic term(s).`);
                    }}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30"
                  >
                    Simplify Jargon ({readingReport.jargonHits.length})
                  </button>
                )}
              </div>
              {hinglishNote && <div className="text-[11px] text-emerald-300">{hinglishNote}</div>}

              {/* Sub-tabs */}
              <div className="grid grid-cols-5 gap-1 bg-[#0A0C10] p-1 rounded border border-white/[0.06] text-[10px]">
                {(
                  [
                    { id: 'beats', label: 'Beats' },
                    { id: 'claims', label: `Claims (${unverifiedClaims.length})` },
                    { id: 'retention', label: 'Retention' },
                    { id: 'callbacks', label: 'Loops' },
                    { id: 'jargon', label: 'Reading' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setIntelTab(tab.id)}
                    className={`py-1 px-1 rounded font-medium truncate ${
                      intelTab === tab.id ? 'bg-[#252B36] text-white' : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {intelTab === 'beats' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftBeats(generateBeatSheet(script, title))}
                      className="px-2.5 py-1 rounded text-[11px] font-medium bg-white/[0.07] hover:bg-white/[0.14] text-white"
                    >
                      Generate 5–7 Act Outline
                    </button>
                    {draftBeats.length > 0 && onApproveBeatSheet && (
                      <button
                        type="button"
                        onClick={() => onApproveBeatSheet(draftBeats)}
                        className="px-2.5 py-1 rounded text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40"
                      >
                        {approvedBeatSheet.length > 0 ? 'Update Approved Arc' : 'Approve Arc'}
                      </button>
                    )}
                  </div>
                  {(draftBeats.length > 0 ? draftBeats : approvedBeatSheet).length === 0 ? (
                    <div className="text-[11px] text-[#6B7280]">
                      Generate a beat-sheet outline to review your narrative arc before building scenes.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {(draftBeats.length > 0 ? draftBeats : approvedBeatSheet).map((b, idx) => (
                        <div key={b.act} className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-[#9CA3AF]">
                            <span>Act {b.act} · {b.label}</span>
                            <span>{b.wordCount}w</span>
                          </div>
                          <input
                            type="text"
                            value={b.title}
                            onChange={(e) => {
                              const next = [...(draftBeats.length > 0 ? draftBeats : approvedBeatSheet)];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setDraftBeats(next);
                            }}
                            className="w-full px-1.5 py-0.5 text-[11px] bg-[#161A21] border border-white/[0.08] rounded text-white"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {intelTab === 'claims' && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {unverifiedClaims.length === 0 ? (
                    <div className="text-[11px] text-emerald-300">No unsourced statistics or dates detected.</div>
                  ) : (
                    unverifiedClaims.map((c, idx) => (
                      <div key={`${c.lineNumber}-${idx}`} className="p-2 rounded bg-[#0E1013] border border-amber-500/25 text-[11px]">
                        <div className="flex items-center justify-between text-amber-300 font-medium">
                          <span>Line {c.lineNumber}: {c.claim}</span>
                        </div>
                        <div className="text-[#9CA3AF] mt-0.5 truncate">{c.snippet}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {intelTab === 'retention' && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {retentionBlocks.length === 0 ? (
                    <div className="text-[11px] text-[#6B7280]">Add a script to score 30-second retention blocks.</div>
                  ) : (
                    retentionBlocks.map((blk) => (
                      <div key={blk.blockIndex} className="p-2 rounded bg-[#0E1013] border border-white/[0.06] text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[#E5E7EB]">{blk.timeRange}</span>
                          <span
                            className={
                              blk.level === 'high'
                                ? 'text-red-300 font-medium'
                                : blk.level === 'medium'
                                  ? 'text-amber-300 font-medium'
                                  : 'text-emerald-300 font-medium'
                            }
                          >
                            Risk {blk.riskScore}%
                          </span>
                        </div>
                        <div className="text-[#9CA3AF] mt-0.5">{blk.suggestion}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {intelTab === 'callbacks' && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {callbackLoops.length === 0 ? (
                    <div className="text-[11px] text-[#6B7280]">No open loops detected in the hook yet.</div>
                  ) : (
                    callbackLoops.map((loop, idx) => (
                      <div key={idx} className="p-2 rounded bg-[#0E1013] border border-white/[0.06] text-[11px]">
                        <div className={loop.paidOff ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                          {loop.paidOff ? 'Paid Off' : 'Unresolved Open Loop'}
                        </div>
                        <div className="text-[#D1D5DB] mt-0.5">{loop.hookLine}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {intelTab === 'jargon' && (
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-[#D1D5DB]">
                    <span>Reading Level: <strong>{readingReport.level}</strong></span>
                    <span className="font-mono text-[#9CA3AF]">{readingReport.avgWordsPerSentence} w/sent</span>
                  </div>
                  {readingReport.longSentenceCount > 0 && (
                    <div className="text-amber-300">
                      {readingReport.longSentenceCount} long sentence(s) (&gt;26 words) — consider splitting for spoken flow.
                    </div>
                  )}
                  {readingReport.jargonHits.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {readingReport.jargonHits.map((j) => (
                        <span key={j.word} className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 font-mono text-[10px]">
                          {j.word} → {j.replacement}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-emerald-300">No academic jargon flagged.</div>
                  )}
                </div>
              )}
            </div>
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

      <div className="pt-1 space-y-2">
        {sceneDiffs.length > 0 && onSyncChangedScenes && !isGenerating && (
          <button
            type="button"
            onClick={() => onSyncChangedScenes(sceneDiffs)}
            className="w-full py-2 px-3 rounded-md text-xs font-medium text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 transition-colors"
            title="Update only the edited scenes without regenerating the whole storyboard"
          >
            Sync Changed Scenes ({sceneDiffs.length})
          </button>
        )}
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
      {/* Script & Research Lab v2 (10 Pro Tools) */}
      {uiMode === 'pro' && (
        <div className="rounded-md border border-white/[0.08] bg-[#101318] p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => setResearchLabOpen((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-white"
          >
            <span>Research &amp; Script Lab (v2)</span>
            <span className="text-[10px] font-mono text-amber-300">
              Clarity {clarityReport.score}/100 · {uncitedClaims.length} uncited · {researchLabOpen ? 'Hide' : 'Open'}
            </span>
          </button>

          {researchLabOpen && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06] text-[11px]">
              {/* 1 & 2. Spoken Clarity + Fact-Check Claims */}
              <div className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#E5E7EB]">Spoken Clarity: {clarityReport.gradeLabel}</span>
                  <span className="font-mono text-emerald-300">{clarityReport.avgWordsPerSentence} words/sent</span>
                </div>
                <div className="text-[10px] text-[#9CA3AF]">{clarityReport.tip}</div>
                {uncitedClaims.length > 0 && (
                  <div className="pt-1 text-[10px] text-amber-300">
                    ⚠ {uncitedClaims.length} uncited figure(s): {uncitedClaims.slice(0, 3).map((c) => c.matchedFigures.join(', ')).join(' · ')}
                  </div>
                )}
              </div>

              {/* 3. Hook A/B Variant Generator */}
              <div className="space-y-1.5">
                <div className="font-medium text-[#E5E7EB]">Hook A/B Variants (1-click prepend)</div>
                <div className="space-y-1">
                  {hookVariants.map((hv) => (
                    <button
                      key={hv.id}
                      type="button"
                      onClick={() => onChangeScript(`${hv.text}

${script.trim()}`)}
                      className="w-full text-left p-2 rounded bg-[#0E1013] hover:bg-white/[0.06] border border-white/[0.06]"
                    >
                      <div className="flex items-center justify-between text-[10px] text-amber-300 font-mono">
                        <span>{hv.label}</span>
                        <span>~{hv.estimatedSec}s</span>
                      </div>
                      <div className="text-[10px] text-[#D1D5DB] line-clamp-2 mt-0.5">{hv.text}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Markdown / Notion Importer */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF]">Markdown / Notion Format</span>
                <button
                  type="button"
                  onClick={() => {
                    const imported = importMarkdownScript(script);
                    if (imported.title) onChangeTitle(imported.title);
                    onChangeScript(imported.normalizedScript);
                  }}
                  className="px-2 py-1 rounded bg-white/[0.07] hover:bg-white/[0.14] text-white text-[10px]"
                >
                  Convert Markdown → Script
                </button>
              </div>

              {/* 6. Jargon Simplifier */}
              {jargonMatches.length > 0 && (
                <div className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1">
                  <div className="font-medium text-sky-300">Jargon Detected ({jargonMatches.length})</div>
                  {jargonMatches.slice(0, 3).map((jm) => (
                    <div key={jm.term} className="text-[10px] text-[#CBD5E1]">
                      <strong>{jm.term}</strong>: {jm.hinglishExplanation}
                    </div>
                  ))}
                </div>
              )}

              {/* 7. Target-Length Auto-Pacer */}
              <div className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#E5E7EB]">Target Runtime (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={targetMinutes}
                    onChange={(e) => setTargetMinutes(Math.max(1, Number(e.target.value) || 5))}
                    className="w-14 px-1.5 py-0.5 rounded bg-[#151920] border border-white/[0.1] text-right font-mono text-white"
                  />
                </div>
                <div className="text-[10px] font-mono text-[#9CA3AF]">
                  {pacingReport.actualWords}/{pacingReport.targetWords} words ({pacingReport.deltaWords >= 0 ? `+${pacingReport.deltaWords}` : pacingReport.deltaWords}) ·{' '}
                  <span className={pacingReport.status === 'On Target' ? 'text-emerald-400' : 'text-amber-300'}>
                    {pacingReport.status}
                  </span>
                </div>
              </div>

              {/* 8. Recurring Series Intro/Outro Memory */}
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="flex-1 px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
                >
                  {seriesTemplates.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = seriesTemplates.find((t) => t.id === selectedSeriesId);
                    if (tpl) onChangeScript(applySeriesFraming(script, tpl));
                  }}
                  className="px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-white text-[10px] whitespace-nowrap"
                >
                  Apply Intro/Outro
                </button>
              </div>

              {/* 4. Sponsor / Ad-Read Slot Inserter */}
              {onInsertSponsorSlot && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={sponsorBrand}
                    onChange={(e) => setSponsorBrand(e.target.value)}
                    placeholder="Sponsor brand..."
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
                  />
                  <select
                    value={sponsorDur}
                    onChange={(e) => setSponsorDur(Number(e.target.value) === 60 ? 60 : 30)}
                    className="px-1.5 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[#E5E7EB]"
                  >
                    <option value={30}>30s</option>
                    <option value={60}>60s</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onInsertSponsorSlot(sponsorBrand || 'Sponsor', sponsorDur)}
                    className="px-2 py-1 rounded bg-[#E85D2A]/25 hover:bg-[#E85D2A]/40 text-amber-200 text-[10px] whitespace-nowrap"
                  >
                    + Ad Slot
                  </button>
                </div>
              )}

              {/* 9. Pronunciation Stress Marker Sync */}
              {stressInfo.markers.length > 0 && (
                <div className="flex items-center justify-between gap-2 p-2 rounded bg-[#0E1013] border border-white/[0.06]">
                  <span className="text-[10px] text-emerald-300">
                    {stressInfo.markers.length} stress cue(s) found (e.g. {stressInfo.markers[0].raw})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const existing = await fetch('/api/pronunciation').then((r) => (r.ok ? r.json() : { entries: {} }));
                        const merged = { ...(existing.entries || {}), ...stressInfo.pronunciationPatch };
                        await fetch('/api/pronunciation', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ entries: merged }),
                        });
                        onChangeScript(stressInfo.cleanedScript);
                        setStressSyncMsg('Synced to pronunciation.json!');
                      } catch {
                        setStressSyncMsg('Sync failed.');
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 text-[10px]"
                  >
                    Sync to Dict
                  </button>
                </div>
              )}
              {stressSyncMsg && <div className="text-[10px] text-emerald-300">{stressSyncMsg}</div>}

              {/* 10. Script Diff Viewer */}
              {scenes.length > 0 && (
                <div className="text-[10px] font-mono text-[#9CA3AF]">
                  Diff vs. Storyboard: <strong className={modifiedSceneCount > 0 ? 'text-amber-300' : 'text-emerald-400'}>{modifiedSceneCount}</strong> scene(s) modified and need re-voicing.
                </div>
              )}
            </div>
          )}
        </div>
      )}

          {onRunFullProduction && (
            <button
              type="button"
              disabled={isGenerating || isRunningFullProduction || !script.trim()}
              onClick={onRunFullProduction}
              className="w-full py-2 px-3 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 disabled:opacity-45 text-xs font-semibold text-emerald-200 transition-colors"
              title="1-Click Pipeline: Generate Storyboard -> Generate All Voices"
            >
              {isRunningFullProduction ? 'Running Full Production Pipeline...' : '⚡ 1-Click Full Production (Script → Voices)'}
            </button>
          )}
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
