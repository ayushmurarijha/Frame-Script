import { extractViralShortsCandidates } from '../utils/autoClipperAndCloudSync';
import {
  computeSceneTypeDistribution,
  estimateProductionQuota,
  formatEpisodeBadge,
  isWeeklyBackupDue,
  LAST_BACKUP_TIMESTAMP_KEY,
  mapDropOffMarkersToScenes,
} from '../utils/creatorAnalyticsV2';
import { useMemo, useState } from 'react';
import {
  analyzeTitleCtr,
  buildAttributionCreditsBlock,
  generateCommunityPoll,
  generatePinnedComments,
  repurposeScriptToSocial,
} from '../utils/distributionTools';
import { Check, Copy, Image as ImageIcon, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type { SceneItem, VisualStylePresetId, YouTubeKitResult } from '../types/video';
import { parseJsonResponse } from '../utils/apiClient';
import { ThumbnailFramePicker } from './ThumbnailFramePicker';
import { buildSourcesBlock, findUnsourcedNumbers, withSourcesBlock } from '../utils/sourceList';
import {
  convertScriptToNewsletterMarkdown,
  DEFAULT_DESCRIPTION_TEMPLATE,
  LAUNCH_DAY_CHECKLIST,
  renderDescriptionTemplate,
  validateAndPruneSeoTags,
  validateYouTubeChapters,
} from '../utils/distributionV2';

interface YouTubeKitPanelProps {
  title: string;
  script: string;
  visualStylePreset: VisualStylePresetId;
  customStylePrompt: string;
  scenes: SceneItem[];
  imageCache: Map<string, HTMLImageElement>;
  youtubeKit: YouTubeKitResult | null;
  onChangeYoutubeKit: (next: YouTubeKitResult) => void;
  onApplyTitle: (newTitle: string) => void;
  onSpinOffClip?: (sceneIds: string[], label: string) => void;
  onAppendOutroScene?: () => void;
  onSaveSelectedAsOutro?: () => void;
  onLog?: (stage: string, message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

export function YouTubeKitPanel({
  title,
  script,
  visualStylePreset,
  customStylePrompt,
  scenes,
  imageCache,
  youtubeKit,
  onChangeYoutubeKit,
  onApplyTitle,
  onSpinOffClip,
  onAppendOutroScene,
  onSaveSelectedAsOutro,
  onLog,
}: YouTubeKitPanelProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingThumb, setIsGeneratingThumb] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [distV2Open, setDistV2Open] = useState(false);
  const [checkedLaunchIds, setCheckedLaunchIds] = useState<Record<string, boolean>>({});
  const [descTemplate, setDescTemplate] = useState(DEFAULT_DESCRIPTION_TEMPLATE);
  const [newsletterCopied, setNewsletterCopied] = useState(false);
  const [analyticsV2Open, setAnalyticsV2Open] = useState(false);
  const [dropOffInput, setDropOffInput] = useState('');
  const [episodeNum, setEpisodeNum] = useState(1);

  const pacingDist = useMemo(() => computeSceneTypeDistribution(scenes), [scenes]);
  const quotaEst = useMemo(() => estimateProductionQuota(script), [script]);
  const dropMarkers = useMemo(() => mapDropOffMarkersToScenes(dropOffInput, scenes), [dropOffInput, scenes]);
  const backupDue = useMemo(() => {
    try {
      return isWeeklyBackupDue(localStorage.getItem(LAST_BACKUP_TIMESTAMP_KEY));
    } catch {
      return false;
    }
  }, []);

  const chapterCheck = useMemo(() => {
    const raw = (youtubeKit?.chapters || []).map((c) => `${c.timestamp} ${c.label}`).join('\n');
    return validateYouTubeChapters(raw);
  }, [youtubeKit]);

  const seoTagStats = useMemo(() => validateAndPruneSeoTags(youtubeKit?.tags || []), [youtubeKit]);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const sourcesBlock = buildSourcesBlock(scenes);
  const unsourced = findUnsourcedNumbers(scenes);
  const shortClips = useMemo(() => extractViralShortsCandidates(scenes, { maxClips: 5 }), [scenes]);
  const pinnedComments = useMemo(() => generatePinnedComments(title, script), [title, script]);
  const communityPoll = useMemo(() => generateCommunityPoll(title, script), [title, script]);
  const attributionCredits = useMemo(() => buildAttributionCreditsBlock(scenes), [scenes]);
  const socialPack = useMemo(() => repurposeScriptToSocial(title, script), [title, script]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGenerateKit = async () => {
    if (scenes.length === 0 && script.trim().length < 10) return;
    setIsGenerating(true);
    setError(null);
    onLog?.('YouTube Kit', 'Generating clickable titles, exact chapters, description, and tags...');
    try {
      const resp = await fetch('/api/youtube-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          script,
          visualStylePreset,
          scenes: scenes.map((s) => ({
            narration: s.narration,
            photoCaption: s.photoCaption,
            headline: s.storyMotion?.headline || '',
            duration: s.duration,
          })),
        }),
      });
      const data = await parseJsonResponse<YouTubeKitResult & { error?: string }>(resp);
      if (!resp.ok) {
        throw new Error(data.error || 'Could not build YouTube upload kit.');
      }
      onChangeYoutubeKit({
        ...data,
        thumbnailPreviewUrl: youtubeKit?.thumbnailPreviewUrl,
      });
      onLog?.(
        'YouTube Kit',
        `Generated ${data.titles.length} title ideas and ${data.chapters.length} synced chapters.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed generating YouTube kit.';
      setError(msg);
      onLog?.('YouTube Kit', msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateThumbnail = async () => {
    if (!youtubeKit?.thumbnailPrompt) return;
    setIsGeneratingThumb(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai-art', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: youtubeKit.thumbnailPrompt,
          visualStylePreset,
          customStylePrompt,
          aspectRatio: '16:9',
          fallbackQuery: scenes[0]?.brollQuery || scenes[0]?.celebrityName || title,
          mode: 'broll',
        }),
      });
      const data = await parseJsonResponse<{
        imageUrl?: string;
        fallbackReason?: string;
        error?: string;
      }>(resp);
      if (!resp.ok) {
        throw new Error(data.error || 'Thumbnail generation failed.');
      }
      if (data.imageUrl) {
        onChangeYoutubeKit({
          ...youtubeKit,
          thumbnailPreviewUrl: data.imageUrl,
        });
        onLog?.(
          'Thumbnail',
          data.fallbackReason || 'Generated 16:9 thumbnail preview.',
          data.fallbackReason ? 'warn' : 'success',
        );
      } else {
        setError('No thumbnail visual returned for this prompt. Try refining the prompt.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Thumbnail generation failed.';
      setError(msg);
    } finally {
      setIsGeneratingThumb(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">YouTube Upload Kit</h2>
          <p className="text-xs text-[#8B93A1] mt-0.5">
            Clickable titles, exact scene-synced chapters, SEO description, tags, and 16:9 thumbnail prompt.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleGenerateKit()}
        disabled={isGenerating || (scenes.length === 0 && script.trim().length < 10)}
        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#E85D2A] hover:bg-[#D45020] disabled:opacity-45 text-xs font-semibold text-white transition-colors"
      >
        {isGenerating ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Building Upload Kit...</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" />
            <span>{youtubeKit ? 'Refresh Upload Kit' : 'Generate Upload Kit'}</span>
          </>
        )}
      </button>

      {error && (
        <div
          role="alert"
          className="px-3 py-2 rounded-md border border-red-500/30 bg-red-500/10 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      <ThumbnailFramePicker
        scenes={scenes}
        imageCache={imageCache}
        title={title}
        script={scenes.length > 0 ? scenes.map((sc) => sc.narration).join(' ') : script}
        suggestedTexts={youtubeKit?.thumbnailTexts}
      />

      {!youtubeKit ? (
        <div className="text-xs text-[#6B7280] leading-relaxed border border-white/[0.06] bg-[#101318] rounded-md p-3.5">
          Generate scenes first, then click <strong>Generate Upload Kit</strong> to lock chapter
          timestamps to your exact rendered scene durations.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* 3 Clickable Titles */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-medium text-[#9CA3AF]">Title Options</div>
            <div className="flex flex-col gap-1.5">
              {youtubeKit.titles.map((opt, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-white/[0.08] bg-[#101318]"
                >
                  <button
                    type="button"
                    onClick={() => onApplyTitle(opt)}
                    className="flex-1 min-w-0 text-left text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors"
                    title="Click to apply as project title"
                  >
                    <div>{opt}</div>
                    {(() => {
                      const ctr = analyzeTitleCtr(opt);
                      return (
                        <div className="mt-1 flex items-center gap-2 text-[10px] font-mono">
                          <span
                            className={
                              ctr.verdict === 'Strong'
                                ? 'text-emerald-400'
                                : ctr.verdict === 'Good'
                                  ? 'text-sky-300'
                                  : 'text-amber-300'
                            }
                          >
                            CTR {ctr.score}/100 ({ctr.verdict})
                          </span>
                          <span className="text-[#6B7280]">{ctr.length} chars</span>
                        </div>
                      );
                    })()}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(`title-${idx}`, opt)}
                    aria-label={`Copy title ${idx + 1}`}
                    className="p-1 text-[#8B93A1] hover:text-white shrink-0"
                  >
                    {copiedKey === `title-${idx}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Description + Exact Chapters */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#9CA3AF]">
                Description &amp; Synced Chapters ({youtubeKit.chapters.length})
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('desc', youtubeKit.description)}
                className="inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24]"
              >
                {copiedKey === 'desc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'desc' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <textarea
              rows={7}
              value={youtubeKit.description}
              onChange={(e) => onChangeYoutubeKit({ ...youtubeKit, description: e.target.value })}
              className="w-full px-3 py-2 text-xs leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#E5E7EB] focus:outline-none focus:border-[#E85D2A] resize-y"
            />
            {sourcesBlock ? (
              <button
                type="button"
                onClick={() =>
                  onChangeYoutubeKit({
                    ...youtubeKit,
                    description: withSourcesBlock(youtubeKit.description, scenes),
                  })
                }
                className="self-start text-xs text-[#F59E0B] hover:text-[#FBBF24]"
              >
                Add / refresh Sources list in description ({sourcesBlock.split('\n').length - 1})
              </button>
            ) : (
              <div className="text-[11px] text-[#9CA3AF]">
                Koi source chip nahi mila. Script ke visual hint mein "Source: Naam" likhein.
              </div>
            )}
            {unsourced.length > 0 && (
              <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                {unsourced.length} scene(s) mein number dikhta hai par paas mein koi source nahi:{' '}
                {unsourced
                  .slice(0, 6)
                  .map((c) => `#${c.index + 1} (${c.stat})`)
                  .join(', ')}
                {unsourced.length > 6 ? '…' : ''}. Credibility ke liye source jodein.
              </div>
            )}
          </div>

          {/* SEO Tags */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#9CA3AF]">YouTube Tags</span>
              <button
                type="button"
                onClick={() => void handleCopy('tags', youtubeKit.tags.join(', '))}
                className="inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24]"
              >
                {copiedKey === 'tags' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'tags' ? 'Copied' : 'Copy All'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={youtubeKit.tags.join(', ')}
              onChange={(e) =>
                onChangeYoutubeKit({
                  ...youtubeKit,
                  tags: e.target.value
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean),
                })
              }
              className="w-full px-3 py-2 text-xs leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#D1D5DB] focus:outline-none focus:border-[#E85D2A] resize-none"
            />
          </div>

          {/* 16:9 Thumbnail Concept & Generator */}
          <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#9CA3AF]">16:9 Thumbnail Prompt</span>
              <button
                type="button"
                onClick={() => void handleCopy('thumb', youtubeKit.thumbnailPrompt)}
                className="inline-flex items-center gap-1 text-xs text-[#8B93A1] hover:text-white"
              >
                {copiedKey === 'thumb' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={youtubeKit.thumbnailPrompt}
              onChange={(e) =>
                onChangeYoutubeKit({ ...youtubeKit, thumbnailPrompt: e.target.value })
              }
              className="w-full px-3 py-2 text-xs leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#E5E7EB] focus:outline-none focus:border-[#E85D2A] resize-none"
            />

            <button
              type="button"
              onClick={() => void handleGenerateThumbnail()}
              disabled={isGeneratingThumb}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] disabled:opacity-45 text-xs font-medium text-white transition-colors"
            >
              {isGeneratingThumb ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Creating 16:9 Preview...</span>
                </>
              ) : youtubeKit.thumbnailPreviewUrl ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate Thumbnail Visual</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Generate 16:9 Thumbnail Visual</span>
                </>
              )}
            </button>

            {youtubeKit.thumbnailPreviewUrl && (
              <div className="relative rounded-md overflow-hidden border border-white/[0.1] bg-black">
                <img
                  src={youtubeKit.thumbnailPreviewUrl}
                  alt="Thumbnail preview"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Distribution & Growth Suite */}
      <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-4">
        {/* 1. Multi-Short Auto-Extractor */}
        {shortClips.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#E5E7EB]">Top 5 Viral Short Candidates (20–60s)</div>
            <div className="space-y-1.5">
              {shortClips.map((clip) => (
                <div key={clip.id} className="p-2.5 rounded-md bg-[#101318] border border-white/[0.08] space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-white">{clip.label}</span>
                    <span className="font-mono text-emerald-400">{clip.durationSec}s · Score {clip.score}</span>
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] truncate">{clip.hookLine}</div>
                  {clip.reasons.length > 0 && (
                    <div className="text-[10px] text-[#6B7280]">{clip.reasons.slice(0, 3).join(' · ')}</div>
                  )}
                  {onSpinOffClip && (
                    <button
                      type="button"
                      onClick={() => onSpinOffClip(clip.sceneIds, clip.label)}
                      className="mt-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[#E85D2A]/20 hover:bg-[#E85D2A]/35 text-amber-200 border border-[#E85D2A]/40"
                    >
                      Spin Off as 9:16 Short
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 10. Custom Outro / CTA Template Scene */}
        {(onAppendOutroScene || onSaveSelectedAsOutro) && (
          <div className="p-3 rounded-md bg-[#101318] border border-white/[0.08] space-y-2">
            <div className="text-xs font-medium text-[#E5E7EB]">Reusable Outro / CTA Scene (8s)</div>
            <div className="flex gap-2">
              {onAppendOutroScene && (
                <button
                  type="button"
                  onClick={onAppendOutroScene}
                  className="flex-1 py-1.5 px-2.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white"
                >
                  + Append Outro Scene
                </button>
              )}
              {onSaveSelectedAsOutro && scenes.length > 0 && (
                <button
                  type="button"
                  onClick={onSaveSelectedAsOutro}
                  className="py-1.5 px-2.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-xs text-[#D1D5DB]"
                >
                  Save Current as Outro
                </button>
              )}
            </div>
          </div>
        )}

        {/* 8. Automatic Attribution Credits Block */}
        {attributionCredits && (
          <div className="p-3 rounded-md bg-[#101318] border border-white/[0.08] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#E5E7EB]">Photo Attribution Credits</span>
              <button
                type="button"
                onClick={() => void handleCopy('credits', attributionCredits)}
                className="text-[11px] text-[#F59E0B] hover:text-[#FBBF24]"
              >
                {copiedKey === 'credits' ? 'Copied' : 'Copy Credits'}
              </button>
            </div>
            <pre className="text-[10px] font-mono text-[#9CA3AF] whitespace-pre-wrap max-h-24 overflow-y-auto">
              {attributionCredits}
            </pre>
          </div>
        )}

        {/* 3. Pinned Comment Generator */}
        <div className="p-3 rounded-md bg-[#101318] border border-white/[0.08] space-y-2">
          <div className="text-xs font-medium text-[#E5E7EB]">Pinned Comment Ideas</div>
          <div className="space-y-1.5">
            {pinnedComments.map((c, idx) => (
              <div key={idx} className="flex items-start justify-between gap-2 text-[11px] text-[#D1D5DB]">
                <span>{c}</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(`pin-${idx}`, c)}
                  className="text-[#F59E0B] shrink-0"
                >
                  {copiedKey === `pin-${idx}` ? '✓' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Community Post / Poll Generator */}
        <div className="p-3 rounded-md bg-[#101318] border border-white/[0.08] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">Upload-Day Community Poll</span>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'poll',
                  `${communityPoll.question}
${communityPoll.options.map((o, i) => `${i + 1}. ${o}`).join("\n")}`,
                )
              }
              className="text-[11px] text-[#F59E0B]"
            >
              {copiedKey === 'poll' ? 'Copied' : 'Copy Poll'}
            </button>
          </div>
          <div className="text-[11px] text-[#D1D5DB]">{communityPoll.question}</div>
          <ul className="text-[10px] text-[#9CA3AF] list-disc pl-4">
            {communityPoll.options.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>

        {/* 9. LinkedIn / X Thread Repurposer */}
        <div className="p-3 rounded-md bg-[#101318] border border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">Repurpose: X Thread &amp; LinkedIn</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopy('xthread', socialPack.xThread.join("\n\n---\n\n"))}
                className="text-[11px] text-[#F59E0B]"
              >
                {copiedKey === 'xthread' ? 'Copied X' : 'Copy 6-Post X'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    'linkedin',
                    socialPack.linkedInCarousel.map((s) => `Slide ${s.slide}: ${s.heading}
${s.body}`).join("\n\n"),
                  )
                }
                className="text-[11px] text-sky-300"
              >
                {copiedKey === 'linkedin' ? 'Copied LI' : 'Copy LinkedIn'}
              </button>
            </div>
          </div>
          <div className="text-[10px] text-[#9CA3AF] line-clamp-3">{socialPack.xThread[0]}</div>
        </div>
      </div>
      {/* Distribution & Launch Lab (v2: Items 61-70) */}
      <div className="rounded-md border border-white/[0.08] bg-[#101318] p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => setDistV2Open((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-white"
        >
          <span>Distribution &amp; Launch Lab (v2)</span>
          <span className="text-[10px] font-mono text-amber-300">
            Tags {seoTagStats.totalChars}/500 · {chapterCheck.valid ? 'Chapters OK' : `${chapterCheck.issues.length} issue(s)`} · {distV2Open ? 'Hide' : 'Open'}
          </span>
        </button>

        {distV2Open && (
          <div className="space-y-3 pt-2 border-t border-white/[0.06] text-[11px]">
            {/* 62. Live YouTube Feed Mockup */}
            <div className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1.5">
              <div className="text-[10px] font-medium text-[#9CA3AF]">YouTube Feed Preview (Dark Mode)</div>
              <div className="flex gap-2.5 items-start">
                <div className="w-24 h-14 rounded bg-gradient-to-br from-[#E85D2A]/40 to-[#1E293B] border border-white/[0.1] flex items-end justify-end p-1 shrink-0">
                  <span className="px-1 rounded bg-black/80 text-[9px] font-mono text-white">
                    {Math.max(1, Math.round(scenes.reduce((a, s) => a + (s.duration || 3), 0) / 60))}:00
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                    {title || 'Your Video Title Here'}
                  </div>
                  <div className="text-[10px] text-[#9CA3AF] mt-0.5">Your Channel · 12K views · 2 hours ago</div>
                </div>
              </div>
            </div>

            {/* 63 & 64. Chapter Validator + SEO Tag Counter */}
            <div className="p-2 rounded bg-[#0E1013] border border-white/[0.06] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[#E5E7EB]">SEO Tags: {seoTagStats.totalChars} / 500 chars</span>
                <span className={seoTagStats.overLimit ? 'text-rose-400 font-mono' : 'text-emerald-400 font-mono'}>
                  {seoTagStats.overLimit ? `Over by ${seoTagStats.totalChars - 500}` : 'Safe'}
                </span>
              </div>
              {!chapterCheck.valid && (
                <div className="text-[10px] text-amber-300">
                  {chapterCheck.issues[0]}
                </div>
              )}
            </div>

            {/* 67 & 68. Description Template + Newsletter Converter */}
            <div className="space-y-1.5">
              <div className="text-[10px] text-[#9CA3AF]">Description Template Variables</div>
              <textarea
                rows={3}
                value={descTemplate}
                onChange={(e) => setDescTemplate(e.target.value)}
                className="w-full p-1.5 rounded bg-[#0E1013] border border-white/[0.1] text-[10px] font-mono text-[#D1D5DB]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rendered = renderDescriptionTemplate(descTemplate, {
                      title: title || 'Untitled',
                      chapters: (youtubeKit?.chapters || []).map((c) => `${c.timestamp} ${c.label}`).join('\n'),
                      credits: buildAttributionCreditsBlock(scenes),
                      socialLinks: 'Subscribe for weekly breakdowns!',
                    });
                    void navigator.clipboard?.writeText(rendered);
                  }}
                  className="flex-1 px-2 py-1.5 rounded bg-white/[0.07] hover:bg-white/[0.14] text-white text-[10px]"
                >
                  Copy Rendered Description
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const md = convertScriptToNewsletterMarkdown(title, scenes);
                    void navigator.clipboard?.writeText(md);
                    setNewsletterCopied(true);
                    setTimeout(() => setNewsletterCopied(false), 1800);
                  }}
                  className="flex-1 px-2 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[10px]"
                >
                  {newsletterCopied ? 'Copied Markdown!' : 'Copy Newsletter Post'}
                </button>
              </div>
            </div>

            {/* 70. Launch-Day Checklist */}
            <div className="space-y-1 pt-1 border-t border-white/[0.06]">
              <div className="text-[10px] font-medium text-[#E5E7EB]">
                Launch-Day Checklist ({Object.values(checkedLaunchIds).filter(Boolean).length}/{LAUNCH_DAY_CHECKLIST.length})
              </div>
              {LAUNCH_DAY_CHECKLIST.map((item) => (
                <label key={item.id} className="flex items-center gap-1.5 text-[10px] text-[#D1D5DB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(checkedLaunchIds[item.id])}
                    onChange={(e) => setCheckedLaunchIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  />
                  <span className={checkedLaunchIds[item.id] ? 'line-through text-[#6B7280]' : ''}>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
      {/* Creator Analytics & Learning Loops (v2: Items 81-90) */}
      <div className="rounded-md border border-white/[0.08] bg-[#101318] p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => setAnalyticsV2Open((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-white"
        >
          <span>Creator Analytics &amp; Learning (v2)</span>
          <span className="text-[10px] font-mono text-sky-300">
            {formatEpisodeBadge(episodeNum)} · ~{quotaEst.estimatedTotalCalls} calls · {analyticsV2Open ? 'Hide' : 'Open'}
          </span>
        </button>

        {analyticsV2Open && (
          <div className="space-y-2.5 pt-2 border-t border-white/[0.06] text-[11px]">
            {/* 84. Scene-Type Pacing Distribution */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#9CA3AF]">Scene-Type Distribution</div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                {pacingDist.map((slice) => (
                  <div key={slice.category} className="px-2 py-1 rounded bg-[#0E1013] border border-white/[0.06] flex justify-between">
                    <span className="text-[#D1D5DB]">{slice.category}</span>
                    <span className="font-mono text-amber-300">{slice.pct}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 85. Quota Estimator */}
            <div className="text-[10px] text-emerald-300 bg-[#0E1013] p-2 rounded border border-white/[0.06]">
              {quotaEst.note}
            </div>

            {/* 81. Manual Retention Drop-Off Marker Import */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#9CA3AF]">Paste Retention Drop-Off Timestamps (e.g. 0:24, 1:15)</div>
              <input
                type="text"
                value={dropOffInput}
                onChange={(e) => setDropOffInput(e.target.value)}
                placeholder="0:18, 1:05, 2:30"
                className="w-full px-2 py-1 rounded bg-[#0E1013] border border-white/[0.1] text-[10px] font-mono text-white"
              />
              {dropMarkers.length > 0 && (
                <div className="text-[10px] text-rose-300">
                  Flagged {dropMarkers.length} scene(s): {dropMarkers.map((m) => `Scene ${m.sceneIndex + 1} (${m.label})`).join(' · ')}
                </div>
              )}
            </div>

            {/* 88. Series Episode Numbering */}
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[#9CA3AF]">Series Episode Badge:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={episodeNum}
                  onChange={(e) => setEpisodeNum(Math.max(1, Number(e.target.value) || 1))}
                  className="w-14 px-1.5 py-0.5 rounded bg-[#0E1013] border border-white/[0.1] text-right font-mono text-white"
                />
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 font-mono">
                  {formatEpisodeBadge(episodeNum)}
                </span>
              </div>
            </div>

            {/* 90. Weekly Backup Reminder */}
            {backupDue && (
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-200 flex items-center justify-between gap-2">
                <span>Weekly backup due (7+ days since last archive).</span>
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.setItem(LAST_BACKUP_TIMESTAMP_KEY, new Date().toISOString()); } catch {}
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-500/25 text-white shrink-0"
                >
                  Mark Done
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
