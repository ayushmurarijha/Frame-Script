import { type ChangeEvent, useRef } from 'react';
import { Loader2, Mic, Music, Play, Square, Upload, UserRound, X } from 'lucide-react';
import {
  MUSIC_MOOD_OPTIONS,
  NARRATOR_AVATAR_PRESETS,
  VOICE_OPTIONS,
  VOICE_PERSONAS,
} from '../data/sampleScripts';
import type {
  AudioSettings,
  MusicMood,
  NarratorAvatarPosition,
  NarratorAvatarSettings,
  NarratorAvatarShape,
  NarratorAvatarSize,
  VoiceName,
} from '../types/video';

interface AudioPanelProps {
  audio: AudioSettings;
  narrator: NarratorAvatarSettings;
  isGeneratingVoices: boolean;
  voiceProgressLabel: string;
  voiceError: string | null;
  isPreviewingMusic: boolean;
  hasScenes: boolean;
  totalScenes: number;
  missingVoiceCount: number;
  onChangeAudio: (next: AudioSettings) => void;
  onChangeNarrator: (next: NarratorAvatarSettings) => void;
  onUploadCustomAvatar: (file: File) => void;
  onRegenerateAllVoices: () => void;
  onGenerateMissingVoices: () => void;
  pacingIssueCount?: number;
  onSplitLongScenes?: () => void;
  onCancelGeneration: () => void;
  onUploadCustomVoiceover: (file: File) => void;
  onToggleMusicPreview: () => void;
  onUploadCustomMusic: (file: File) => void;
  onClearCustomMusic: () => void;
}

export function AudioPanel({
  audio,
  narrator,
  isGeneratingVoices,
  voiceProgressLabel,
  voiceError,
  isPreviewingMusic,
  hasScenes,
  totalScenes,
  missingVoiceCount,
  onChangeAudio,
  onChangeNarrator,
  onUploadCustomAvatar,
  onRegenerateAllVoices,
  onGenerateMissingVoices,
  pacingIssueCount = 0,
  onSplitLongScenes,
  onCancelGeneration,
  onUploadCustomVoiceover,
  onToggleMusicPreview,
  onUploadCustomMusic,
  onClearCustomMusic,
}: AudioPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const voiceFileRef = useRef<HTMLInputElement | null>(null);
  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const update = (patch: Partial<AudioSettings>) => onChangeAudio({ ...audio, ...patch });
  const updateNarrator = (patch: Partial<NarratorAvatarSettings>) =>
    onChangeNarrator({ ...narrator, ...patch });

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCustomMusic(file);
    }
    e.target.value = '';
  };

  const handleVoiceFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCustomVoiceover(file);
    }
    e.target.value = '';
  };

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCustomAvatar(file);
    }
    e.target.value = '';
  };

  return (
    <div className="flex flex-col gap-6 p-5">
      {/* Narrator Avatar Section */}
      <div className="flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Narrator Avatar</h2>
            <p className="text-xs text-[#8B93A1] mt-0.5">
              Voice-reactive studio presenter synced to your narration and included in export.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 pt-0.5">
            <span className="text-xs text-[#9CA3AF]">Show</span>
            <input
              type="checkbox"
              checked={narrator.enabled}
              onChange={(e) => updateNarrator({ enabled: e.target.checked })}
              className="w-4 h-4 accent-[#E85D2A] rounded"
            />
          </label>
        </div>

        {narrator.enabled && (
          <div className="flex flex-col gap-3.5">
            {/* Presenter Grid */}
            <div className="grid grid-cols-2 gap-2">
              {NARRATOR_AVATAR_PRESETS.map((preset) => {
                const active = narrator.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateNarrator({
                        presetId: preset.id,
                        displayName: preset.name,
                        roleLabel: preset.roleLabel,
                      })
                    }
                    className={`flex items-center gap-2.5 p-2 rounded-md border text-left transition-colors ${
                      active
                        ? 'border-[#E85D2A] bg-[#221A18]'
                        : 'border-white/[0.08] bg-[#14171D] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-white/[0.12] bg-[#1B202A] flex items-center justify-center">
                      {preset.imageUrl ? (
                        <img
                          src={preset.imageUrl}
                          alt={preset.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <UserRound className="w-5 h-5 text-[#F59E0B]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{preset.name}</div>
                      <div className="text-[11px] text-[#8B93A1] truncate">{preset.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom Portrait Upload */}
            {narrator.presetId === 'custom' && narrator.customImageUrl ? (
              <div className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-md border border-[#E85D2A]/70 bg-[#221A18]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={narrator.customImageUrl}
                    alt="Custom narrator"
                    className="w-9 h-9 rounded-full object-cover object-top border border-white/[0.15] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      Custom Host Photo
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] truncate">
                      Active on video canvas
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => avatarFileRef.current?.click()}
                  className="px-2.5 py-1 text-xs font-medium text-[#E5E7EB] hover:text-white border border-white/[0.12] rounded bg-[#181C24] hover:bg-[#222733] transition-colors shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => avatarFileRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-dashed border-white/[0.16] hover:border-white/[0.3] text-xs text-[#9CA3AF] hover:text-white transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Your Own Narrator Photo</span>
              </button>
            )}
            <input
              ref={avatarFileRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFile}
              className="hidden"
            />

            {/* Frame Style & Size */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-xs font-medium text-[#9CA3AF] mb-1.5">Frame Style</div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                  {(
                    [
                      { id: 'circle', label: 'Circle' },
                      { id: 'rounded-card', label: 'Card' },
                      { id: 'studio-pip', label: 'Cam' },
                    ] as Array<{ id: NarratorAvatarShape; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateNarrator({ shape: item.id })}
                      className={`py-1 px-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                        narrator.shape === item.id
                          ? 'bg-[#252B36] text-white'
                          : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-[#9CA3AF] mb-1.5">Size</div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                  {(
                    [
                      { id: 'compact', label: 'S' },
                      { id: 'medium', label: 'M' },
                      { id: 'large', label: 'L' },
                    ] as Array<{ id: NarratorAvatarSize; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateNarrator({ size: item.id })}
                      className={`py-1 px-1.5 text-[11px] font-medium rounded transition-colors ${
                        narrator.size === item.id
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

            {/* Corner Position */}
            <div>
              <div className="text-xs font-medium text-[#9CA3AF] mb-1.5">Screen Placement</div>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#0E1013] rounded-md border border-white/[0.08]">
                {(
                  [
                    { id: 'bottom-right', label: 'Bot Right' },
                    { id: 'bottom-left', label: 'Bot Left' },
                    { id: 'top-right', label: 'Top Right' },
                    { id: 'top-left', label: 'Top Left' },
                  ] as Array<{ id: NarratorAvatarPosition; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateNarrator({ position: item.id })}
                    className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      narrator.position === item.id
                        ? 'bg-[#252B36] text-white'
                        : 'text-[#8B93A1] hover:text-[#E5E7EB]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Nameplate Inputs */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="narrator-name" className="block text-xs font-medium text-[#9CA3AF] mb-1">
                  Presenter Name
                </label>
                <input
                  id="narrator-name"
                  type="text"
                  value={narrator.displayName}
                  onChange={(e) => updateNarrator({ displayName: e.target.value })}
                  placeholder="Aarav"
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
              <div>
                <label htmlFor="narrator-role" className="block text-xs font-medium text-[#9CA3AF] mb-1">
                  Role Tag
                </label>
                <input
                  id="narrator-role"
                  type="text"
                  value={narrator.roleLabel}
                  onChange={(e) => updateNarrator({ roleLabel: e.target.value })}
                  placeholder="Host"
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
                />
              </div>
            </div>

            {/* Display Toggles */}
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs text-[#D1D5DB]">Show Nameplate</span>
                <input
                  type="checkbox"
                  checked={narrator.showNameplate}
                  onChange={(e) => updateNarrator({ showNameplate: e.target.checked })}
                  className="w-4 h-4 accent-[#E85D2A] rounded"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs text-[#D1D5DB]">Voice Wave</span>
                <input
                  type="checkbox"
                  checked={narrator.showAudioWave}
                  onChange={(e) => updateNarrator({ showAudioWave: e.target.checked })}
                  className="w-4 h-4 accent-[#E85D2A] rounded"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Voiceover Section */}
      <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-3.5">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Voiceover Persona</h2>
          <p className="text-xs text-[#8B93A1] mt-0.5">
            Choose an Indian energetic creator or global narrator style, locked to your timeline.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {VOICE_PERSONAS.map((persona) => {
            const active = audio.voicePersonaId === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                onClick={() =>
                  update({
                    voicePersonaId: persona.id,
                    voiceName: persona.voiceName,
                    voiceStyle: persona.style,
                  })
                }
                className={`flex flex-col px-3 py-2 rounded-md border text-left transition-colors ${
                  active
                    ? 'border-[#E85D2A] bg-[#221A18]'
                    : 'border-white/[0.08] bg-[#14171D] hover:border-white/[0.18]'
                }`}
              >
                <span className="text-xs font-semibold text-white">{persona.name}</span>
                <span className="text-[11px] text-[#8B93A1] mt-0.5">{persona.regionTag}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-2.5 pt-1">
          <div>
            <label htmlFor="base-voice-select" className="block text-xs font-medium text-[#9CA3AF] mb-1">
              Base Studio Voice
            </label>
            <select
              id="base-voice-select"
              value={audio.voiceName}
              onChange={(e) =>
                update({
                  voicePersonaId: 'custom',
                  voiceName: e.target.value as VoiceName,
                })
              }
              className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.tone}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="voice-accent-direction" className="block text-xs font-medium text-[#9CA3AF] mb-1">
              Accent &amp; Delivery Direction
            </label>
            <textarea
              id="voice-accent-direction"
              rows={2}
              value={audio.voiceStyle}
              onChange={(e) =>
                update({
                  voicePersonaId: 'custom',
                  voiceStyle: e.target.value,
                })
              }
              placeholder="Describe accent, energy, and storytelling pace..."
              className="w-full px-3 py-1.5 text-xs leading-relaxed bg-[#0E1013] border border-white/[0.1] rounded-md text-[#F1F3F5] focus:outline-none focus:border-[#E85D2A] resize-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="voice-vol" className="text-xs text-[#9CA3AF] whitespace-nowrap">
            Voice Level
          </label>
          <input
            id="voice-vol"
            type="range"
            min={0}
            max={1.2}
            step={0.05}
            value={audio.voiceVolume}
            onChange={(e) => update({ voiceVolume: Number(e.target.value) })}
            className="flex-1"
          />
          <span className="text-xs font-mono tabular-nums text-[#E5E7EB] w-10 text-right">
            {Math.round(audio.voiceVolume * 100)}%
          </span>
        </div>

        <label className="flex items-center justify-between cursor-pointer pt-0.5">
          <div>
            <div className="text-xs font-medium text-[#E5E7EB]">Dead-Air &amp; Pause Trimmer</div>
            <div className="text-[11px] text-[#6B7280]">
              Compacts silent gaps over 0.4s during voice synthesis
            </div>
          </div>
          <input
            type="checkbox"
            checked={audio.trimDeadAir !== false}
            onChange={(e) => update({ trimDeadAir: e.target.checked })}
            className="w-4 h-4 accent-[#E85D2A] rounded shrink-0"
          />
        </label>

        {voiceError && (
          <div
            role="alert"
            className="px-3 py-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-xs text-amber-200 leading-relaxed"
          >
            {voiceError}
          </div>
        )}

        {!isGeneratingVoices && pacingIssueCount > 0 && onSplitLongScenes && (
          <div className="px-3 py-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-xs text-amber-200 leading-relaxed space-y-2">
            <div>
              {pacingIssueCount} scene(s) bahut der tak ek hi visual par ruke rehte hain. Dhruv Rathee style mein
              har 4-8 second par visual badalta hai.
            </div>
            <button
              type="button"
              onClick={onSplitLongScenes}
              className="w-full py-1.5 px-3 rounded-md bg-amber-500/90 hover:bg-amber-400 text-[#1a1203] font-semibold transition-colors"
            >
              Split long scenes ({pacingIssueCount})
            </button>
          </div>
        )}

        {!isGeneratingVoices && missingVoiceCount > 0 && missingVoiceCount < totalScenes && (
          <button
            type="button"
            onClick={onGenerateMissingVoices}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#E85D2A] hover:bg-[#D45020] text-xs font-semibold text-white transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Generate Missing Voices ({missingVoiceCount})</span>
          </button>
        )}

        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={onRegenerateAllVoices}
            disabled={!hasScenes || isGeneratingVoices}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-white/[0.12] bg-[#1D2129] hover:bg-[#252B36] disabled:opacity-45 text-xs font-semibold text-white transition-colors"
          >
            {isGeneratingVoices ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{voiceProgressLabel || 'Generating voiceovers...'}</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span>Generate Voiceover for All Scenes</span>
              </>
            )}
          </button>
          {isGeneratingVoices && (
            <button
              type="button"
              onClick={onCancelGeneration}
              aria-label="Stop voiceover generation"
              className="shrink-0 inline-flex items-center justify-center px-3 rounded-md border border-white/[0.14] bg-[#191D24] hover:bg-[#252B36] text-xs font-medium text-[#D1D5DB] hover:text-white transition-colors"
            >
              Stop
            </button>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={() => voiceFileRef.current?.click()}
            disabled={!hasScenes}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-dashed border-white/[0.16] hover:border-white/[0.3] disabled:opacity-40 text-xs text-[#9CA3AF] hover:text-white transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Custom Voiceover (.mp3, .wav)</span>
          </button>
          <input
            ref={voiceFileRef}
            type="file"
            accept="audio/*"
            onChange={handleVoiceFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Background Music Section */}
      <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">Background Music</h3>
            <p className="text-[11px] text-[#8B93A1] mt-0.5">
              Composed studio score or your own audio track.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMusicPreview}
            disabled={audio.musicMood === 'none' && !audio.customMusicName}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/[0.12] bg-[#191D24] hover:bg-[#252B36] disabled:opacity-40 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            {isPreviewingMusic ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Audition</span>
              </>
            )}
          </button>
        </div>

        {audio.customMusicName ? (
          <div className="flex items-center justify-between px-3 py-2.5 rounded-md border border-[#E85D2A]/60 bg-[#221A18]">
            <div className="flex items-center gap-2 min-w-0">
              <Music className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">
                  {audio.customMusicName}
                </div>
                <div className="text-[11px] text-[#9CA3AF]">Custom uploaded soundtrack</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearCustomMusic}
              aria-label="Remove custom music"
              className="p-1 text-[#9CA3AF] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {MUSIC_MOOD_OPTIONS.map((m) => {
              const active = audio.musicMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update({ musicMood: m.id as MusicMood })}
                  className={`text-left px-2.5 py-2 rounded-md border transition-colors ${
                    active
                      ? 'border-[#E85D2A] bg-[#221A18]'
                      : 'border-white/[0.08] bg-[#14171D] hover:border-white/[0.18]'
                  }`}
                >
                  <div className="text-xs font-medium text-white truncate">{m.name}</div>
                  <div className="text-[11px] text-[#8B93A1] truncate mt-0.5">{m.description}</div>
                </button>
              );
            })}
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-dashed border-white/[0.16] hover:border-white/[0.3] text-xs text-[#9CA3AF] hover:text-white transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Custom Music (.mp3, .wav, .ogg)</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            onChange={handleFile}
            className="hidden"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="music-vol" className="text-xs text-[#9CA3AF] whitespace-nowrap">
            Music Level
          </label>
          <input
            id="music-vol"
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={audio.musicVolume}
            onChange={(e) => update({ musicVolume: Number(e.target.value) })}
            className="flex-1"
          />
          <span className="text-xs font-mono tabular-nums text-[#E5E7EB] w-10 text-right">
            {Math.round(audio.musicVolume * 100)}%
          </span>
        </div>

        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[#E5E7EB]">Auto-Duck Under Voiceover</div>
            <div className="text-[11px] text-[#6B7280]">Lowers music while the narrator speaks</div>
          </div>
          <input
            type="checkbox"
            checked={audio.autoDucking}
            onChange={(e) => update({ autoDucking: e.target.checked })}
            className="w-4 h-4 accent-[#E85D2A] rounded"
          />
        </label>

        <div className="border-t border-white/[0.06] pt-3 flex flex-col gap-2.5">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[#E5E7EB]">Scene Transition SFX</div>
              <div className="text-[11px] text-[#6B7280]">
                Subtle whoosh &amp; film cut accents synced to scene cuts
              </div>
            </div>
            <input
              type="checkbox"
              checked={audio.sfxEnabled !== false}
              onChange={(e) => update({ sfxEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#E85D2A] rounded"
            />
          </label>

          {audio.sfxEnabled !== false && (
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="sfx-vol" className="text-xs text-[#9CA3AF] whitespace-nowrap">
                SFX Level
              </label>
              <input
                id="sfx-vol"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.sfxVolume ?? 0.45}
                onChange={(e) => update({ sfxVolume: Number(e.target.value) })}
                className="flex-1"
              />
              <span className="text-xs font-mono tabular-nums text-[#E5E7EB] w-10 text-right">
                {Math.round((audio.sfxVolume ?? 0.45) * 100)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
