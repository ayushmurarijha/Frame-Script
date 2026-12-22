# FrameScript Studio: 17-Feature Production Suite Upgrade

This plan details the full implementation of all 17 creator-grade script-to-video capabilities in FrameScript Studio, tailored to your preference for **Full HD 1080p** default export and a **balanced hybrid visual mix** (verified documentary photography, kinetic stat/quote callouts, and animated motion scenes with free fallback).

---

## 1. Universal Script & Screenplay Parser
- **Screenplay & Prose Parsing Engine** (`src/utils/scriptParser.ts`):
  - Detects screenplay syntax: sluglines (`INT.`, `EXT.`, `INT./EXT.`), character headers (`NARRATOR:`, `JOHN (V.O.):`, `SARAH (CONT'D)`), parentheticals (`(beat)`, `(whispering)`, `(smiling)`), and transitions (`FADE IN:`, `CUT TO:`, `FADE TO BLACK.`, `DISSOLVE TO:`).
  - Automatically strips stage directions and parentheticals from the spoken voiceover text to ensure audio is 100% natural and clean.
  - Extracts the stripped stage directions into structured `visualCues` that directly inform scene visual type, photo search queries, and prompt metadata.
  - Seamlessly handles plain narrative paragraphs and mixed markdown without losing formatting.

## 2. Built-in AI Script Writer
- **AI Hook & Script Generation** (`/api/script-writer`):
  - Accessible via a dedicated drawer in the Script workspace.
  - Allows users to enter a topic, select a tone (*High Energy*, *Documentary*, *Educational*, *Dramatic*, *Storytelling*), target duration (30s Short, 60s Reel, 2 min, 5+ min), and language.
  - Generates scripts engineered for high retention, starting with an immediate 3-second hook that captures attention.
  - Outputs structured title, hook preview, and full script ready to direct into storyboard scenes with one click.

## 3. Live Word & Duration Estimator
- **Real-Time Script Telemetry** (`src/components/ScriptPanel.tsx` & `src/utils/scriptParser.ts`):
  - Computes real-time word count, spoken word count (excluding stage directions), reading pace (140–160 WPM), and estimated video duration.
  - Dynamically projects the scene count based on aspect ratio (e.g., faster 2.5s–4s pacing for 9:16 vertical shorts vs. 4s–7s for 16:9 widescreen).
  - Displays a live breakdown banner when screenplay formatting is detected.

## 4. Chunked Long-Script Planner
- **Full-Length Video Support** (`server.ts` & `src/utils/apiClient.ts`):
  - Splits 5–15+ minute scripts into structured chapters (3–5 scenes per batch) to avoid API timeout or memory cutoff.
  - Maintains narrative continuity and consistent character/visual styling across all chapters.

## 5. 16:9 Landscape & 9:16 Vertical Toggle
- **Multi-Format Framing & Pacing** (`src/engine/videoCanvasRenderer.ts` & `src/types/video.ts`):
  - Instant toggle between **16:9 Landscape** (1920x1080 Full HD, 1280x720 HD) and **9:16 Vertical** (1080x1920 Full HD, 720x1280 HD).
  - Automatically adjusts scene pacing: 9:16 applies punchier scene transitions and cuts.
  - Enforces Shorts/Reels safe-zone positioning so bottom HUD controls, narrator avatar, and side buttons never occlude subtitles or essential visuals.

## 6. Multi-Voice Neural Text-to-Speech (TTS)
- **Natural Voiceover Pipeline** (`server.ts` & `src/engine/subtitleSync.ts`):
  - High-fidelity Gemini neural voices across diverse accents and tones (Indian English energetic, American documentary narrator, British scholarly, warm storyteller).
  - Captures exact word-level timing markers (`outputTranscription` + waveform energy alignment).
  - Includes automated fallback TTS engine and graceful recovery if network spikes occur.

## 7. Dead-Air & Pause Trimmer
- **Sample-Accurate Gap Tightener** (`server.ts` & `src/engine/subtitleSync.ts`):
  - Analyzes audio energy profiles to detect awkward pauses longer than ~0.4 seconds between sentences or clauses.
  - Trims internal silence gaps down to a brisk ~0.16s while preserving speech cadence and natural breathing.
  - Sample-accurately updates subtitle word timestamps and transcript chunks so visual-to-voice synchronization remains 100% locked.

## 8. Visual Style Presets & Custom Style Box
- **Theme Uniformity Engine** (`src/types/video.ts`, `server.ts`, and UI):
  - Visual theme presets: *Minimalist Stick-Figure Explainer*, *3D Storybook*, *Cinematic Documentary*, *Anime / Manga*, *Archival Noir*, and *Custom Style Prompt*.
  - Enforces negative prompting rules to prevent garbled AI text, random letters, or watermark artifacts.

## 9. Hybrid Visual Engine (AI Art + Stat Cards + Real Photos)
- **Multi-Source Visual Composition** (`src/engine/videoCanvasRenderer.ts` & `server.ts`):
  - Combines verified documentary photography (Wikimedia Commons), animated kinetic stat/quote callout cards (`stat-card`), motion story scenes, and AI art generation.
  - **Automatic Free Fallback**: Automatically falls back to high-resolution verified photography or stylized kinetic cards whenever an AI art API key is not present or rate limits occur.

## 10. Interactive Storyboard Editor
- **Full Visual Control** (`src/components/SceneInspector.tsx` & `src/components/TimelineStrip.tsx`):
  - Per-scene editing: modify voiceover lines, change visual style type, swap photos, or upload custom assets.
  - Includes a "Regenerate Visual" button for single scenes with live source badge indicators (*Verified Photo*, *Stat Card*, *Motion Scene*).

## 11. Animated Word-by-Word Subtitles
- **High-Visibility Caption System** (`src/engine/subtitleRenderer.ts`):
  - Real-time active word highlighting with bold outlines and customizable color styles (Yellow highlight, Cyan tech, Pure White).
  - Automatic font-size downscaling so long lines or complex words never overflow safe boundaries.
  - Built-in Shorts/Reels safety margins to avoid overlap with native platform UI.

## 12. Subtle Camera Motion & Transitions
- **Kinetic Depth & Motion** (`src/engine/videoCanvasRenderer.ts`):
  - Alternating Ken Burns motion patterns (zoom-in, pan-right, zoom-out, pan-left) automatically varied across adjacent scenes.
  - Smooth cinematic transitions (*crossfade*, *zoom-cut*, *whip-pan*, *film-dissolve*, *wipe-reveal*).

## 13. Background Music & SFX Mixer
- **Audio Post-Production Studio** (`src/engine/musicComposer.ts` & `src/engine/audioPlaybackController.ts`):
  - Seamlessly loops synthesized or uploaded .mp3/.wav music tracks to match the exact duration of the video.
  - Dynamic auto-ducking that lowers music volume by ~58% under speech.
  - Subtle procedural transition sound effects (crisp whoosh, film cut click, riser) between scenes with toggle and volume controls.
  - Clean 1.6-second master fade-out at the end of the video.

## 14. Memory-Safe FFmpeg Rendering Pipeline
- **Server-Side Full HD Video Exporter** (`server.ts` & `src/engine/ffmpegExporter.ts`):
  - Renders video frames scene-by-scene to disk in `/tmp/framescript-render-<jobId>/`, encodes individual `.mp4` chunks via `/usr/bin/ffmpeg`, and immediately purges raw frame bitmaps.
  - Stitches final Full HD (1080p) or HD (720p) video with high-quality AAC stereo audio and `+faststart` metadata.
  - Prevents browser tab crashes on long 40+ scene videos while retaining client-side WebM/MP4 MediaRecorder export as an instant fallback.

## 15. API Key Tester & Live Debug Log
- **Zero-Key-Input Diagnostic Suite** (`/api/diagnostics/test-key` & debug drawer):
  - Verifies server connectivity, text model latency, TTS readiness, and FFmpeg version with a single click.
  - Adheres strictly to AI Studio security rules: no UI input fields for entering keys.
  - Timestamped live debug log drawer displays every stage: script parsing, scene breakdown, image resolution, audio mixing, and FFmpeg encoding progress.

## 16. Automated YouTube Upload Kit
- **Metadata & Chapter Generator** (`/api/youtube-kit` & `src/components/YouTubeKitPanel.tsx`):
  - Generates 3 clickable, high-CTR YouTube title options.
  - Computes accurate YouTube chapter timestamps synced directly to the rendered scene durations (`00:00 Intro`, `00:45 Key Turning Point`, etc.).
  - Generates SEO-optimized descriptions, hashtag lists, and a 16:9 thumbnail concept prompt with 1-click preview generation.

## 17. One-Click Preview, MP4 Download & Cloud Backup
- **Player & Export Hub** (`src/components/VideoMonitor.tsx` & `src/utils/googleDrive.ts`):
  - In-browser playback of the final rendered MP4.
  - Direct 1-click **Download .mp4** button and **Download .srt** subtitles.
  - **Google Drive Cloud Backup**: Authenticates with real Google Sign-In using the provisioned `drive.file` OAuth client, saves the finished Full HD MP4 to Google Drive via resumable upload, and provides a direct link to view the file in Drive.

---

## Verification & Safety Plan
1. **Security & Secrets**: Confine all file paths inside `os.tmpdir()`, invoke FFmpeg strictly via `execFile` argument arrays (never `shell: true`), keep Google OAuth tokens exclusively in JS memory, and ensure no API key input UI exists.
2. **Build & Lint**: Verify clean compilation via `compile_applet` and `lint_applet`.
3. **End-to-End Test**: Verify screenplay parsing, Full HD 1080p FFmpeg rendering, subtitle sync, audio auto-ducking, transition SFX, and Google Drive upload flow.
