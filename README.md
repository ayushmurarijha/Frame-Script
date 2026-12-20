# FrameScript Studio

Turn a script into a narrated video. Paste or generate a script, and FrameScript Studio builds a storyboard (real photos, stat cards, motion scenes or animated stickmen), records an AI voiceover, adds word-by-word subtitles and music, and exports a Full HD MP4.

## Run locally

Requires Node.js 22.18 or newer and FFmpeg (for server-side MP4 export).

```bash
npm install
cp .env.example .env.local      # then set GEMINI_API_KEY
npm run dev                     # development, http://localhost:3000
```

Production:

```bash
npm run build
npm start                       # serves dist/ with the API
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API server plus Vite dev middleware |
| `npm run build` | Builds the web app into `dist/` |
| `npm start` | Runs the server in production mode (needs `npm run build` first) |
| `npm test` | Unit tests for the server protections and project storage |
| `npm run lint` | TypeScript type check |

## Configuration

Set in `.env.local` (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Required for storyboard, voice, art and script writing |
| `API_RATE_LIMIT_PER_MIN` | 90 | AI requests per minute per client |
| `MAX_CONCURRENT_AI` | 16 | AI requests running at once |
| `MAX_CONCURRENT_ENCODES` | 3 | MP4 encodes running at once |
| `TRUST_PROXY` | 1 | Reverse proxies in front of the server (use 0 with none) |

## What the studio does

- **Script to storyboard**: screenplay-aware parser, AI script writer, chapter-based planning for long scripts.
- **Visuals**: verified Wikimedia photos, stat cards, motion scenes, AI art, animated stickmen. No photo is reused across scenes.
- **Voice and audio**: Gemini voices, dead-air trimming, synthesized music with auto-ducking, transition sound effects.
- **Subtitles**: word-by-word highlight, safe zones for Shorts and Reels, `.srt` export.
- **Export**: server-side FFmpeg render in 1080p or 720p, 16:9, 9:16 or 1:1; browser export fallback.
- **YouTube kit**: titles, chapters, description, tags, thumbnail prompt.

## Improvements in this version

**Work is no longer lost**
- The storyboard and every manual scene edit autosave in the browser and come back after a refresh.
- New **Save project** and **Open project** buttons (top bar) write and read a `.framescript.json` file, so projects can be moved between machines or backed up. Voiceover audio is not stored; regenerate it after opening.

**Server hardening**
- Per-client rate limits on all AI routes and on rendering, plus a server-wide cap on concurrent AI calls and encodes, so one visitor cannot exhaust the Gemini quota.
- Request bodies are 2 MB by default (was 50 MB everywhere); only frame uploads accept larger bodies. Per-field size limits on prompts, scripts and segment lists.
- Render pipeline limits: at most 4 active jobs, frame count, frame size and total temporary storage per job, JPEG validation, a cap on master-audio size (a large `offset` could previously create a huge sparse file), and a background sweeper that deletes expired jobs.
- Image proxy re-checks every redirect against the Wikimedia allowlist, rejects non-image responses, and caps size and time. The allowlist also rejects credentials and non-default ports.
- Standard security headers, hidden `X-Powered-By`, and 5xx error details hidden in production.

**Tooling**
- `npm start` now actually serves the production build (it previously started the Vite dev server).
- Project metadata, Node engine requirement, test script and this README replace the AI Studio boilerplate.

## Project layout

```
server.ts                 Express API (storyboard, TTS, art, YouTube kit, render)
server/security.ts        Rate limits, input limits, safe image fetch
server/ffmpegPipeline.ts  Scene-by-scene FFmpeg render jobs
src/App.tsx               Studio UI and state
src/engine/               Canvas renderers, subtitles, music, export
src/utils/                Script parser, API client, project storage, Drive upload
```
