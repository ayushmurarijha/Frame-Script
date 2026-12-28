import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, type LiveServerMessage, Modality, ThinkingLevel, Type } from '@google/genai';
import { tightenInternalPcmGaps } from './server/audioPostProcess.ts';
import {
  detectOfflineTtsEngines,
  isOfflineFallbackStatus,
  offlineTtsAvailable,
  synthesizeOfflineClip,
} from './server/localOfflineTts.ts';
import {
  appendSceneFrames,
  checkFfmpegStatus,
  cleanupRenderJob,
  encodeSceneSegment,
  finalizeRenderJob,
  getRenderedMp4Path,
  initRenderJob,
  isValidJobId,
  saveJobMasterAudio,
  startRenderJobSweeper,
} from './server/ffmpegPipeline.ts';
import {
  apiInputGuard,
  clampInt,
  createConcurrencyLimiter,
  createRateLimiter,
  fetchAllowlistedImage,
  HttpError,
  isAllowedHttpsUrl,
  securityHeaders,
} from './server/security.ts';
import { createDistinctPicker } from './server/photoPicker.ts';
import { parsePhotoYear, scorePhotoQuality } from './server/photoQuality.ts';
import { EXTERNAL_IMAGE_HOSTS, fetchExternalPhotos, fetchExternalVideoBroll } from './server/photoSources.ts';
import { deduplicateSimilarItems } from './src/utils/visualIntelligence.ts';
import { parseInlineVoiceTags } from './src/utils/voiceIntelligence.ts';
import { recordApiCall, logStructuredError } from './server/opsTelemetry.ts';
import { registerRenderRoutes } from './server/routes/render.ts';
import { registerMediaRoutes } from './server/routes/media.ts';
import { registerPronunciationRoutes } from './server/routes/tts.ts';
import { registerDiagnosticsRoutes } from './server/routes/storyboard.ts';
import { parseUniversalScript, sanitizeSpokenLine } from './src/utils/scriptParser.ts';
import {
  normalizeHinglish,
  expandBrollQueries,
  resolveEntityCoreferenceInQuery,
  STORYBOARD_TONE_PRESETS,
} from './src/utils/scriptIntelligence.ts';
import { splitSentences } from './src/utils/sentences.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === '--port' || arg === '-p') && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }
  if (Number.isInteger(defaultAppPort) && defaultAppPort > 0) {
    return defaultAppPort;
  }
  return 3000;
}

function resolveServerHost(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--host' && args[i + 1] && !args[i + 1].startsWith('-')) {
      return args[i + 1];
    } else if (arg.startsWith('--host=')) {
      const val = arg.slice('--host='.length).trim();
      if (val) return val;
    }
  }
  return '0.0.0.0';
}

const PORT = resolveServerPort();
const HOST = resolveServerHost();
// `npm start` runs the server with --production so it serves the built app instead of the Vite dev server.
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
const WIKI_USER_AGENT = 'FrameScriptStudio/1.0 (https://aistudio.google.com; educational video generator)';

// Lazy server-side Gemini clients so startup never fails or warns if GEMINI_API_KEY is injected later
let cachedAiClient: { key: string; client: GoogleGenAI } | null = null;
let cachedTtsAiClient: { key: string; client: GoogleGenAI } | null = null;

function getAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!cachedAiClient || cachedAiClient.key !== apiKey) {
    cachedAiClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedAiClient.client;
}

// Dedicated v1beta client for Gemini 3.8 TTS & Live (speechMetadata / speechConfig require v1beta)
function getTtsAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!cachedTtsAiClient || cachedTtsAiClient.key !== apiKey) {
    cachedTtsAiClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedTtsAiClient.client;
}

interface PhotoCandidate {
  url: string;
  proxyUrl: string;
  thumbProxyUrl: string;
  title: string;
  credit: string;
  width: number;
  height: number;
}

const DISK_CACHE_DIR = path.join(__dirname, '.cache');
const PHOTO_CACHE_FILE = path.join(DISK_CACHE_DIR, 'photo-cache.json');
const PHOTO_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours on disk
const photoCache = new Map<string, { expires: number; photos: PhotoCandidate[] }>();

// Load persisted photo cache on startup
try {
  if (fs.existsSync(PHOTO_CACHE_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(PHOTO_CACHE_FILE, 'utf-8')) as Record<
      string,
      { expires: number; photos: PhotoCandidate[] }
    >;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.expires === 'number' && v.expires > now && Array.isArray(v.photos)) {
        photoCache.set(k, v);
      }
    }
  }
} catch (err) {
  console.warn('Could not load disk photo cache:', err);
}

let photoCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePhotoCacheSave() {
  if (photoCacheSaveTimer) return;
  photoCacheSaveTimer = setTimeout(() => {
    photoCacheSaveTimer = null;
    try {
      fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
      const now = Date.now();
      const entries = Array.from(photoCache.entries())
        .filter(([, v]) => v.expires > now)
        .slice(-400);
      fs.writeFileSync(PHOTO_CACHE_FILE, JSON.stringify(Object.fromEntries(entries)), 'utf-8');
    } catch (err) {
      console.warn('Could not save disk photo cache:', err);
    }
  }, 1500);
}

function makeProxyUrl(url: string): string {
  return `/api/media/image-proxy?url=${encodeURIComponent(url)}`;
}

const WIKIMEDIA_HOSTS = ['upload.wikimedia.org', 'commons.wikimedia.org'] as const;

function isAllowedWikimediaUrl(rawUrl: string): boolean {
  return isAllowedHttpsUrl(rawUrl, WIKIMEDIA_HOSTS);
}

function stripHtmlTags(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyBadImageTitle(title: string): boolean {
  const lower = title.toLowerCase();
  const bannedTokens = [
    'signature',
    'autograph',
    'logo',
    'flag_of',
    'coat_of_arms',
    'seal_of',
    'icon',
    'map',
    'diagram',
    'emblem',
    'grave',
    'tombstone',
    'plaque',
    'stamp',
    'coin',
    'collage',
    'screenshot',
    'newspaper',
    'book_cover',
    'album_cover',
    'poster',
    'chart',
    'graph',
    'banner',
    'infobox',
    'locator',
    'family_tree',
    'timetable',
    'scan',
    'watermark',
    'bollywood_hungama',
    'bollywood hungama',
    'hungama',
    'indiaglitz',
    'filmibeat',
    'tellychakkar',
    'pinkvilla',
    'koimoi',
    'santabanta',
    'glamsham',
    'hamaraphotos',
    'bharatstudent',
    'idlebrain',
    'ragalahari',
    '.svg',
    '.pdf',
    '.djvu',
    '.ogg',
    '.ogv',
    '.webm',
    '.tif',
  ];
  return bannedTokens.some((token) => lower.includes(token));
}

/**
 * Strictly detects watermarked, tabloid-branded, or sponsor-overlaid media
 * (e.g., Bollywood Hungama, Disney/Hungama, IndiaGlitz, FilmiBeat, Getty/Alamy,
 * and Wikimedia's "Images with watermarks" category).
 */
function isWatermarkedOrTabloidMetadata(
  fields: {
    title?: string;
    url?: string;
    artist?: string;
    credit?: string;
    categories?: string;
    description?: string;
  },
  query: string,
): boolean {
  const queryLower = query.toLowerCase();
  const combined = [
    fields.title,
    fields.url,
    stripHtmlTags(fields.artist),
    stripHtmlTags(fields.credit),
    stripHtmlTags(fields.categories),
    stripHtmlTags(fields.description),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const hardBlockedSources = [
    'bollywood hungama',
    'bollywoodhungama',
    'hungama.com',
    'files from bollywood hungama',
    'hungama',
    'indiaglitz',
    'filmibeat',
    'tellychakkar',
    'pinkvilla',
    'koimoi',
    'santabanta',
    'glamsham',
    'hamaraphotos',
    'bharatstudent',
    'idlebrain',
    'ragalahari',
    'behindwoods',
    'galatta',
    'sify.com',
    'rediff.com',
    'mid-day',
    'dna india',
    'instantbollywood',
    'viralbhayani',
    'viral bhayani',
    'manav manglani',
    'yogen shah',
    'prokerala',
    'cinejosh',
    '123telugu',
    'tupaki',
    'gulte',
    'greatandhra',
    'nowrunning',
    'desimartini',
    'missmalini',
    'zoomtv',
    'solarispix',
    'fotocorp',
    'getty images',
    'gettyimages',
    'shutterstock',
    'alamy',
    'istockphoto',
    'dreamstime',
    'depositphotos',
    '123rf',
    'images with watermarks',
    'watermarked',
    'watermark',
  ];

  if (hardBlockedSources.some((token) => combined.includes(token))) {
    return true;
  }

  // Block Disney / Hotstar / Star / Zee press-wall & TV promo watermarks unless the user specifically searched for them
  const conditionalBrandWalls = ['disney', 'hotstar', 'star plus', 'colors tv', 'zee tv'];
  for (const brand of conditionalBrandWalls) {
    if (!queryLower.includes(brand) && combined.includes(brand)) {
      return true;
    }
  }

  return false;
}

/**
 * Penalizes cluttered red-carpet / press-wall / party candids where sponsor logos
 * often clutter the background behind the celebrity, and rewards crisp editorial/official portraits.
 */
function computeEditorialPortraitQualityBonus(
  title: string,
  artist: string,
  credit: string,
  categories: string,
): number {
  const text = `${title} ${artist} ${credit} ${categories}`.toLowerCase();
  let bonus = 0;

  // Reward crisp, clean official / DSLR / Wikimedia portrait sources
  if (
    /own work|self-published work|featured pictures|quality images|valued images|world economic forum|prime minister's office|president's secretariat|vice president's secretariat|press information bureau|government of india|nasa|isro|official portrait|headshot/.test(
      text,
    )
  ) {
    bonus += 26;
  }
  if (/portrait|close-up|closeup|speaking|summit|forum|keynote|batting|fielding|match|stadium|award/.test(text)) {
    bonus += 12;
  }

  // Penalize noisy press-wall / wedding / party / launch events that often have sponsor logos behind faces
  if (
    /reception|wedding|dinner bash|party|parties-and-events|red carpet|premiere|screening|trailer launch|audio launch|music launch|success meet|promotion|graces|spotted|snapped|arrives at|step and repeat|press meet/.test(
      text,
    )
  ) {
    bonus -= 34;
  }

  return bonus;
}

const SEARCH_STOP_WORDS = new Set([
  'the',
  'of',
  'in',
  'at',
  'and',
  'for',
  'with',
  'to',
  'on',
  'from',
  'by',
  'into',
  'over',
  'under',
  'near',
  'photo',
  'image',
  'picture',
  'scene',
  'background',
  'cinematic',
  'dramatic',
  'wide',
  'shot',
  'closeup',
  'view',
  'style',
  'concept',
  'editorial',
  'documentary',
  'high',
  'resolution',
]);

function stemToken(tok: string): string {
  if (tok.length <= 4) return tok;
  if (tok.endsWith('ies') && tok.length > 5) return tok.slice(0, -3);
  if (tok.endsWith('ing') && tok.length > 6) return tok.slice(0, -3);
  if (tok.endsWith('es') && tok.length > 5) return tok.slice(0, -2);
  if (tok.endsWith('s') && !tok.endsWith('ss') && tok.length > 4) return tok.slice(0, -1);
  return tok;
}

function extractCoreSearchTokens(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));
  if (tokens.length > 0) return Array.from(new Set(tokens));
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function tokenPresentInText(textLower: string, token: string): boolean {
  if (textLower.includes(token)) return true;
  const stem = stemToken(token);
  if (stem.length >= 4 && textLower.includes(stem)) return true;
  return false;
}

function titleMatchesQueryTokens(title: string, query: string): boolean {
  const qTokens = extractCoreSearchTokens(query).filter((t) => t.length >= 3);
  if (qTokens.length === 0) return true;
  const tLower = title.toLowerCase();
  const hits = qTokens.filter((tok) => tokenPresentInText(tLower, tok)).length;
  return hits >= Math.max(1, Math.ceil(qTokens.length * 0.5));
}

/**
 * Computes a topical relevance score for documentary B-roll candidates so on-topic
 * photos always outrank higher-resolution but off-topic Wikimedia files.
 */
function computeBrollRelevanceScore(params: {
  title: string;
  categories: string;
  description: string;
  pageTitle?: string;
  isWikipediaLead?: boolean;
  query: string;
}): { score: number; matchedCoreCount: number; coreCount: number } {
  const coreTokens = extractCoreSearchTokens(params.query);
  if (coreTokens.length === 0) {
    return { score: 40, matchedCoreCount: 1, coreCount: 1 };
  }

  const titleLower = params.title.toLowerCase().replace(/_/g, ' ');
  const catLower = params.categories.toLowerCase();
  const descLower = params.description.toLowerCase();
  const pageLower = (params.pageTitle || '').toLowerCase();
  const ownMetadata = `${titleLower} ${catLower} ${descLower}`;
  const fullPool = `${ownMetadata} ${pageLower}`;

  let score = 0;
  let matchedOwnCount = 0;
  let matchedFullCount = 0;

  for (const tok of coreTokens) {
    const inTitle = tokenPresentInText(titleLower, tok);
    const inCat = tokenPresentInText(catLower, tok);
    const inDesc = tokenPresentInText(descLower, tok);
    const inPage = pageLower ? tokenPresentInText(pageLower, tok) : false;

    if (inTitle) score += 36;
    else if (inCat) score += 24;
    else if (inDesc) score += 16;
    else if (inPage && params.isWikipediaLead) score += 22;

    if (inTitle || inCat || inDesc) matchedOwnCount++;
    if (inTitle || inCat || inDesc || (inPage && params.isWikipediaLead)) matchedFullCount++;
  }

  // Big bonus when ALL core tokens are represented in the photo's own metadata
  if (matchedOwnCount === coreTokens.length) {
    score += 42;
  } else if (matchedFullCount === coreTokens.length) {
    score += 24;
  }

  // Exact contiguous phrase match in filename or description is a gold-standard hit
  const cleanPhrase = coreTokens.join(' ');
  if (cleanPhrase.length >= 5 && (titleLower.includes(cleanPhrase) || catLower.includes(cleanPhrase))) {
    score += 32;
  }

  const queryLower = params.query.toLowerCase();

  // Penalize non-photographic archival illustrations / signboards / maps unless the query asked for them
  const wantsIllustration = /sketch|drawing|painting|engraving|historical|ancient|map|statue|monument|vintage/.test(
    queryLower,
  );
  if (
    !wantsIllustration &&
    /\b(engraving|etching|lithograph|woodcut|caricature|cartoon|drawing|sketch|painting|signboard|road sign|street sign|ticket|receipt|certificate|manuscript|statue of|bust of|monument to|cemetery|gravestone|headstone)\b/.test(
      ownMetadata,
    )
  ) {
    score -= 48;
  }

  // Penalize archival / black-and-white / pre-2000 photos unless the query asked for history.
  // Without this, a modern topic like "IPL teams combined value" could pull a 1930s cricket photo.
  const wantsArchival = /vintage|historic|history|archiv|retro|black and white|monochrome|b&w|\b(?:18|19)\d\d\b/.test(
    queryLower,
  );
  if (
    !wantsArchival &&
    /\b(black and white|black-and-white|monochrome|b&w|sepia|vintage|historic photograph|archive photo|(?:18|19)\d\d)\b/.test(
      ownMetadata,
    )
  ) {
    score -= 44;
  }

  // Penalize random executive/politician headshots when searching for a place, object, or environment B-roll
  const wantsPeopleScene = /crowd|fans|audience|team|players|workers|protest|speech|keynote|summit|meeting|engineers|students|politician|leader|president|minister/.test(
    queryLower,
  );
  if (
    !wantsPeopleScene &&
    /\b(portrait of|headshot|speaking at|at the premiere|press conference|selfie|interview)\b/.test(
      ownMetadata,
    )
  ) {
    score -= 36;
  }

  // Reward Wikimedia curated photography (Featured / Quality / DSLR photography)
  if (/featured pictures|quality images|valued images|panoramas|aerial photographs/.test(catLower)) {
    score += 14;
  }

  return {
    score,
    matchedCoreCount: params.isWikipediaLead ? matchedFullCount : matchedOwnCount,
    coreCount: coreTokens.length,
  };
}

async function fetchJsonWithWikiRetry<T>(url: string, attempts = 3): Promise<T | null> {
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': WIKI_USER_AGENT },
      });
      if (resp.status === 429 || resp.status >= 500) {
        await new Promise((r) => setTimeout(r, 450 * (i + 1)));
        continue;
      }
      if (!resp.ok) return null;
      const data = (await resp.json()) as T & { error?: { code?: string } };
      if (
        data?.error?.code === 'cirrussearch-too-busy-error' ||
        data?.error?.code === 'maxlag' ||
        data?.error?.code === 'ratelimited'
      ) {
        await new Promise((r) => setTimeout(r, 550 * (i + 1)));
        continue;
      }
      return data;
    } catch {
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }
  return null;
}

interface CommonsImageInfoPage {
  index?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    width?: number;
    height?: number;
    thumbwidth?: number;
    thumbheight?: number;
    mime?: string;
    extmetadata?: {
      Artist?: { value?: string };
      Credit?: { value?: string };
      Categories?: { value?: string };
      ImageDescription?: { value?: string };
      LicenseShortName?: { value?: string };
      DateTimeOriginal?: { value?: string };
      DateTime?: { value?: string };
    };
  }>;
}

async function inspectCommonsFilesByName(
  fileNames: string[],
): Promise<Map<string, CommonsImageInfoPage>> {
  const map = new Map<string, CommonsImageInfoPage>();
  const unique = Array.from(new Set(fileNames.map((f) => f.trim()).filter(Boolean))).slice(0, 24);
  if (unique.length === 0) return map;

  const titlesParam = unique.map((f) => (f.startsWith('File:') ? f : `File:${f}`)).join('|');
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  u.searchParams.set('action', 'query');
  u.searchParams.set('titles', titlesParam);
  u.searchParams.set('prop', 'imageinfo');
  u.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  u.searchParams.set('iiurlwidth', '1600');
  u.searchParams.set('format', 'json');
  u.searchParams.set('origin', '*');

  const data = await fetchJsonWithWikiRetry<{
    query?: { pages?: Record<string, CommonsImageInfoPage> };
  }>(u.toString(), 2);

  for (const page of Object.values(data?.query?.pages ?? {})) {
    if (!page.title || !page.imageinfo?.[0]) continue;
    const normalizedKey = page.title.replace(/^File:/i, '').replace(/_/g, ' ').toLowerCase();
    map.set(normalizedKey, page);
  }
  return map;
}

type ScoredPhoto = PhotoCandidate & { score: number };

const scoredPhotoCache = new Map<string, { expires: number; photos: ScoredPhoto[] }>();

/** Wikipedia + Wikimedia Commons search. Returns scored candidates, best first. */
async function fetchWikimediaScored(
  query: string,
  limit: number,
  mode: 'portrait' | 'broll',
): Promise<ScoredPhoto[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const cacheKey = `v5::${mode}::${cleanQuery.toLowerCase()}::${limit}`;
  const cached = scoredPhotoCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.photos;
  }

  const results: Array<PhotoCandidate & { score: number }> = [];
  const seenUrls = new Set<string>();

  const considerCommonsPage = (
    page: CommonsImageInfoPage,
    baseScore: number,
    options: {
      requireQueryMatch: boolean;
      sourcePageTitle?: string;
      isWikipediaLead?: boolean;
    },
  ) => {
    const info = page.imageinfo?.[0];
    if (!info) return;
    const mime = info.mime ?? '';
    if (
      !mime.startsWith('image/jpeg') &&
      !mime.startsWith('image/png') &&
      !mime.startsWith('image/webp')
    ) {
      return;
    }

    const nativeW = info.width || info.thumbwidth || 0;
    const nativeH = info.height || info.thumbheight || 0;
    const deliveredW = info.thumbwidth || nativeW;
    const deliveredH = info.thumbheight || nativeH;
    const imageUrl = info.thumburl || info.url;
    if (!imageUrl || !isAllowedWikimediaUrl(imageUrl)) return;

    const rawTitle = page.title ?? '';
    if (isLikelyBadImageTitle(rawTitle) || isLikelyBadImageTitle(imageUrl)) return;

    const em = info.extmetadata ?? {};
    const artist = stripHtmlTags(em.Artist?.value);
    const credit = stripHtmlTags(em.Credit?.value);
    const categories = stripHtmlTags(em.Categories?.value);
    const description = stripHtmlTags(em.ImageDescription?.value);

    // STRICT: Reject Bollywood Hungama, Disney/Hungama, IndiaGlitz, FilmiBeat & any watermarked media
    if (
      isWatermarkedOrTabloidMetadata(
        {
          title: rawTitle,
          url: imageUrl,
          artist,
          credit,
          categories,
          description,
        },
        cleanQuery,
      )
    ) {
      return;
    }

    // Reject tiny blurry images outright
    const minNativeW = mode === 'broll' ? 680 : 480;
    const minNativeH = mode === 'broll' ? 420 : 420;
    if (nativeW < minNativeW || nativeH < minNativeH) return;
    if (nativeW * nativeH < (mode === 'broll' ? 320_000 : 220_000)) return;

    const ratio = deliveredW / Math.max(1, deliveredH);
    if (ratio < 0.52 || ratio > 2.45) return;

    let relevanceScore = 0;

    if (mode === 'portrait') {
      const matchPool = `${rawTitle} ${categories} ${description}`;
      if (options.requireQueryMatch && !titleMatchesQueryTokens(matchPool, cleanQuery)) return;
      // Reward exact name match in filename/categories for portraits too
      const portraitCore = extractCoreSearchTokens(cleanQuery);
      const portraitHits = portraitCore.filter((tok) =>
        tokenPresentInText(matchPool.toLowerCase(), tok),
      ).length;
      relevanceScore = portraitHits * 18;
    } else {
      const rel = computeBrollRelevanceScore({
        title: rawTitle,
        categories,
        description,
        pageTitle: options.sourcePageTitle,
        isWikipediaLead: options.isWikipediaLead,
        query: cleanQuery,
      });
      const minRequiredMatches =
        rel.coreCount >= 3 ? 2 : rel.coreCount >= 1 ? 1 : 0;
      if (
        options.requireQueryMatch &&
        (rel.matchedCoreCount < minRequiredMatches || rel.score < 24)
      ) {
        return;
      }
      // Even for non-lead Wikipedia article images, require at least 1 core token in the image's own metadata
      if (!options.isWikipediaLead && rel.matchedCoreCount < 1) {
        return;
      }
      relevanceScore = rel.score;
    }

    if (seenUrls.has(imageUrl)) return;
    seenUrls.add(imageUrl);

    const rawLicense = stripHtmlTags(em.LicenseShortName?.value) || 'Wikimedia Commons';
    const cleanTitle = rawTitle
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ');

    const isLandscape = ratio >= 1.18 && ratio <= 2.15;
    const isCleanPortrait = ratio >= 0.65 && ratio <= 1.55;

    // Favor razor-sharp HD native resolution, balanced so topical relevance always stays #1
    const resScore =
      nativeW >= 1400 && nativeH >= 950
        ? 42
        : nativeW >= 1000 && nativeH >= 750
          ? 30
          : nativeW >= 760 && nativeH >= 600
            ? 16
            : -18;

    const qualityBonus =
      mode === 'portrait'
        ? computeEditorialPortraitQualityBonus(cleanTitle, artist, credit, categories)
        : 0;

    const shapeScore =
      mode === 'broll'
        ? isLandscape
          ? 24
          : -14
        : isCleanPortrait
          ? 22
          : -10;

    const photoQualityBonus =
      mode === 'broll'
        ? scorePhotoQuality({
            nativeW,
            nativeH,
            metadata: `${rawTitle} ${categories} ${description}`.toLowerCase().replace(/_/g, ' '),
            query: cleanQuery.toLowerCase(),
            year: parsePhotoYear(
              stripHtmlTags(em.DateTimeOriginal?.value) || stripHtmlTags(em.DateTime?.value),
            ),
          })
        : 0;

    const score = baseScore + relevanceScore + resScore + shapeScore + qualityBonus + photoQualityBonus;

    results.push({
      url: imageUrl,
      proxyUrl: makeProxyUrl(imageUrl),
      thumbProxyUrl: makeProxyUrl(imageUrl),
      title: cleanTitle || cleanQuery,
      credit: rawLicense.slice(0, 48),
      width: deliveredW,
      height: deliveredH,
      score,
    });
  };

  // 1. Curated Wikipedia article lead image + relevance-verified article gallery images
  try {
    const wikiUrl = new URL('https://en.wikipedia.org/w/api.php');
    wikiUrl.searchParams.set('action', 'query');
    wikiUrl.searchParams.set('generator', 'search');
    wikiUrl.searchParams.set('gsrsearch', cleanQuery);
    wikiUrl.searchParams.set('gsrlimit', mode === 'portrait' ? '2' : '3');
    wikiUrl.searchParams.set('prop', 'pageimages|images');
    wikiUrl.searchParams.set('piprop', 'name');
    // Request 40 article images for portraits so real JPEGs past Wikipedia's SVG UI icons are included
    wikiUrl.searchParams.set('imlimit', mode === 'portrait' ? '40' : '12');
    wikiUrl.searchParams.set('format', 'json');
    wikiUrl.searchParams.set('origin', '*');

    const data = await fetchJsonWithWikiRetry<{
      query?: {
        pages?: Record<
          string,
          {
            index?: number;
            title?: string;
            pageimage?: string;
            images?: Array<{ title?: string }>;
          }
        >;
      };
    }>(wikiUrl.toString(), 2);

    const pages = Object.values(data?.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99),
    );

    const candidateFileNames: Array<{
      name: string;
      isLead: boolean;
      pageIndex: number;
      pageTitle: string;
    }> = [];
    for (const page of pages) {
      const pageTitle = page.title || '';
      // Verify the Wikipedia article itself matches the query in BOTH portrait and broll modes!
      if (!titleMatchesQueryTokens(pageTitle, cleanQuery)) continue;

      if (page.pageimage && !isLikelyBadImageTitle(page.pageimage)) {
        candidateFileNames.push({
          name: page.pageimage,
          isLead: true,
          pageIndex: page.index ?? 10,
          pageTitle,
        });
      }
      for (const imgEntry of page.images ?? []) {
        const fname = (imgEntry.title || '').replace(/^File:/i, '');
        if (!fname || isLikelyBadImageTitle(fname)) continue;
        if (!/\.(jpe?g|png|webp)$/i.test(fname)) continue;
        candidateFileNames.push({
          name: fname,
          isLead: false,
          pageIndex: page.index ?? 10,
          pageTitle,
        });
      }
    }

    if (candidateFileNames.length > 0) {
      const commonsMetaMap = await inspectCommonsFilesByName(
        candidateFileNames.map((c) => c.name),
      );
      for (const item of candidateFileNames) {
        const key = item.name.replace(/^File:/i, '').replace(/_/g, ' ').toLowerCase();
        const commonsPage = commonsMetaMap.get(key);
        if (!commonsPage) continue;
        const baseScore = item.isLead
          ? item.pageIndex === 1
            ? 140
            : 112
          : 96 - item.pageIndex * 3;
        considerCommonsPage(commonsPage, baseScore, {
          requireQueryMatch: mode === 'broll' && !item.isLead,
          sourcePageTitle: item.pageTitle,
          isWikipediaLead: item.isLead,
        });
      }
    }
  } catch (err) {
    console.warn('Wikipedia photo search error:', err);
  }

  // 2. Wikimedia Commons high-resolution search (strict relevance + watermark/tabloid exclusion)
  try {
    const commonsUrl = new URL('https://commons.wikimedia.org/w/api.php');
    commonsUrl.searchParams.set('action', 'query');
    commonsUrl.searchParams.set('generator', 'search');
    commonsUrl.searchParams.set('gsrnamespace', '6');
    const searchExpr =
      mode === 'portrait'
        ? `${cleanQuery} filetype:bitmap -"Bollywood Hungama" -watermark`
        : `${cleanQuery} filetype:bitmap -watermark -diagram -map -logo`;
    commonsUrl.searchParams.set('gsrsearch', searchExpr);
    commonsUrl.searchParams.set('gsrlimit', mode === 'broll' ? '26' : '26');
    commonsUrl.searchParams.set('prop', 'imageinfo');
    commonsUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
    commonsUrl.searchParams.set('iiurlwidth', '1600');
    commonsUrl.searchParams.set('format', 'json');
    commonsUrl.searchParams.set('origin', '*');

    const data = await fetchJsonWithWikiRetry<{
      query?: { pages?: Record<string, CommonsImageInfoPage> };
    }>(commonsUrl.toString(), 3);

    const pages = Object.values(data?.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99),
    );

    for (const page of pages) {
      const rankPenalty = (page.index ?? 12) * 1.4;
      considerCommonsPage(page, 102 - rankPenalty, {
        requireQueryMatch: true,
      });
    }
  } catch (err) {
    console.warn('Wikimedia Commons search error:', err);
  }

  // 3. Direct Commons Category fallback (fast SQL lookup — works for BOTH portraits AND iconic B-roll subjects!)
  if (results.length < 3) {
    try {
      const catTitle = `Category:${cleanQuery.replace(/\s+/g, '_')}`;
      const catUrl = new URL('https://commons.wikimedia.org/w/api.php');
      catUrl.searchParams.set('action', 'query');
      catUrl.searchParams.set('generator', 'categorymembers');
      catUrl.searchParams.set('gcmtitle', catTitle);
      catUrl.searchParams.set('gcmtype', 'file');
      catUrl.searchParams.set('gcmlimit', '25');
      catUrl.searchParams.set('prop', 'imageinfo');
      catUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
      catUrl.searchParams.set('iiurlwidth', '1600');
      catUrl.searchParams.set('format', 'json');
      catUrl.searchParams.set('origin', '*');

      const data = await fetchJsonWithWikiRetry<{
        query?: { pages?: Record<string, CommonsImageInfoPage> };
      }>(catUrl.toString(), 2);

      for (const page of Object.values(data?.query?.pages ?? {})) {
        considerCommonsPage(page, 98, {
          requireQueryMatch: false,
          sourcePageTitle: cleanQuery,
          isWikipediaLead: true,
        });
      }
    } catch {
      // ignore category lookup failures
    }
  }

  const trimmed = results.sort((a, b) => b.score - a.score).slice(0, limit);
  scoredPhotoCache.set(cacheKey, { expires: Date.now() + 1000 * 60 * 30, photos: trimmed });
  return trimmed;
}

const STOCK_PROVIDERS = new Set(['pexels', 'pixabay', 'unsplash']);

/**
 * Candidates from Openverse, NASA and the free stock APIs, scored on the same scale as
 * Wikimedia results so the best match wins whatever site it came from.
 */
async function fetchExternalScored(query: string): Promise<ScoredPhoto[]> {
  const cleanQuery = query.trim();
  const raw = await fetchExternalPhotos(cleanQuery, process.env);
  const out: ScoredPhoto[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    if (seen.has(p.url) || !isAllowedHttpsUrl(p.url, EXTERNAL_IMAGE_HOSTS)) continue;
    if (isLikelyBadImageTitle(p.title) && p.title.length > 0) continue;
    if (p.width < 960 || p.height < 540) continue;
    const ratio = p.width / Math.max(1, p.height);
    if (ratio < 1.2 || ratio > 2.3) continue;

    const rel = computeBrollRelevanceScore({
      title: p.title,
      categories: '',
      description: p.description,
      query: cleanQuery,
    });
    const isOpenverse = p.provider === 'openverse';
    const minRequired = isOpenverse
      ? Math.max(2, rel.coreCount >= 3 ? 2 : rel.coreCount)
      : rel.coreCount >= 3 ? 2 : rel.coreCount >= 1 ? 1 : 0;
    const minScore = isOpenverse ? 42 : 24;
    if (rel.matchedCoreCount < minRequired || rel.score < minScore) continue;

    seen.add(p.url);
    const resScore =
      p.width >= 1800 && p.height >= 1000 ? 42 : p.width >= 1200 && p.height >= 750 ? 30 : 16;
    const quality = scorePhotoQuality({
      nativeW: p.width,
      nativeH: p.height,
      metadata: `${p.title} ${p.description}`.toLowerCase(),
      query: cleanQuery.toLowerCase(),
      year: p.year ?? null,
    });
    // Stock sites rarely carry archival or watermarked pictures, so a clean match is worth a little more.
    const stockBonus = STOCK_PROVIDERS.has(p.provider) ? 16 : 0;
    out.push({
      url: p.url,
      proxyUrl: makeProxyUrl(p.url),
      thumbProxyUrl: makeProxyUrl(p.url),
      title: p.title || cleanQuery,
      credit: p.credit.slice(0, 64),
      width: p.width,
      height: p.height,
      score: 92 + rel.score + resScore + 24 + quality + stockBonus,
    });
  }
  return out;
}

/**
 * Best photos for a query. Portraits of named people come from Wikimedia only. B-roll searches
 * Wikimedia and the extra sources together, so a polished modern photo can beat an archival one.
 */
const LOCAL_ENTITIES_DIR = path.join(__dirname, 'public', 'assets', 'entities');
const LOCAL_ENTITY_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'] as const;

const LOCAL_ENTITY_ALIASES_FILE = path.join(LOCAL_ENTITIES_DIR, 'entities.json');
let cachedEntityAliasesMtime = 0;
let cachedEntityAliases: Record<string, string> = {};

function loadLocalEntityAliases(): Record<string, string> {
  try {
    if (!fs.existsSync(LOCAL_ENTITY_ALIASES_FILE)) return cachedEntityAliases;
    const stat = fs.statSync(LOCAL_ENTITY_ALIASES_FILE);
    if (stat.mtimeMs !== cachedEntityAliasesMtime) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_ENTITY_ALIASES_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        cachedEntityAliases = parsed as Record<string, string>;
        cachedEntityAliasesMtime = stat.mtimeMs;
      }
    }
  } catch {
    // ignore invalid entities.json
  }
  return cachedEntityAliases;
}

function findLocalEntityAsset(query: string): PhotoCandidate | null {
  const rawLower = query.trim().toLowerCase();
  const aliases = loadLocalEntityAliases();
  const aliasedFile = aliases[rawLower];
  if (aliasedFile) {
    const aliasedPath = path.join(LOCAL_ENTITIES_DIR, path.basename(aliasedFile));
    if (fs.existsSync(aliasedPath)) {
      const publicUrl = `/assets/entities/${path.basename(aliasedFile)}`;
      return {
        url: publicUrl,
        proxyUrl: publicUrl,
        thumbProxyUrl: publicUrl,
        title: query,
        credit: 'Local Entity Asset',
        width: 1280,
        height: 720,
      };
    }
  }

  const slug = rawLower
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return null;
  for (const ext of LOCAL_ENTITY_EXTS) {
    const filename = `${slug}${ext}`;
    const fullPath = path.join(LOCAL_ENTITIES_DIR, filename);
    if (fs.existsSync(fullPath)) {
      const publicUrl = `/assets/entities/${filename}`;
      return {
        url: publicUrl,
        proxyUrl: publicUrl,
        thumbProxyUrl: publicUrl,
        title: query,
        credit: 'Local Entity Asset',
        width: 1280,
        height: 720,
      };
    }
  }
  return null;
}

async function fetchWikimediaPhotos(
  query: string,
  limit = 6,
  mode: 'portrait' | 'broll' = 'portrait',
): Promise<PhotoCandidate[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const localAsset = findLocalEntityAsset(cleanQuery);
  if (localAsset) {
    return [localAsset];
  }
  const strip = ({ score: _score, ...photo }: ScoredPhoto): PhotoCandidate => photo;

  const wikiPromise = fetchWikimediaScored(cleanQuery, Math.max(limit, 10), mode);
  if (mode !== 'broll') return (await wikiPromise).slice(0, limit).map(strip);

  const cacheKey = `v5m::${cleanQuery.toLowerCase()}::${limit}`;
  const cached = photoCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.photos;

  const [wiki, extra] = await Promise.all([
    wikiPromise,
    fetchExternalScored(cleanQuery).catch((err) => {
      console.warn('External photo sources error:', err);
      return [] as ScoredPhoto[];
    }),
  ]);
  const merged = deduplicateSimilarItems([...wiki, ...extra].sort((a, b) => b.score - a.score).map(strip)).slice(0, limit);
  photoCache.set(cacheKey, { expires: Date.now() + PHOTO_CACHE_TTL_MS, photos: merged });
  schedulePhotoCacheSave();
  return merged;
}

function parseRetryDelaySeconds(raw: string): number | undefined {
  const retryDelayMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    return Math.ceil(Number(retryDelayMatch[1]));
  }
  // Matches e.g. "Please retry in 13h11m0.34s" or "Please retry in 27.6s"
  const hmsMatch = raw.match(
    /Please retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i,
  );
  if (hmsMatch) {
    const h = Number(hmsMatch[1] || 0);
    const m = Number(hmsMatch[2] || 0);
    const s = Number(hmsMatch[3] || 0);
    return Math.ceil(h * 3600 + m * 60 + s);
  }
  return undefined;
}

function formatDurationHuman(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.ceil((seconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = Math.ceil(seconds % 60);
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return `${seconds}s`;
}

function formatGeminiError(
  err: unknown,
  context: 'tts' | 'storyboard' = 'tts',
): {
  status: number;
  message: string;
  retryAfterSeconds?: number;
  quotaType?: 'daily' | 'minute';
} {
  const raw = err instanceof Error ? err.message : String(err);
  const serviceLabel = context === 'storyboard' ? 'Gemini storyboard' : 'Gemini TTS';
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Invalid or unauthorized Gemini API key. Please check Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    const retryAfterSeconds = parseRetryDelaySeconds(raw);
    const isDaily =
      raw.includes('PerDay') ||
      raw.toLowerCase().includes('per day') ||
      (retryAfterSeconds !== undefined && retryAfterSeconds > 300);

    if (isDaily) {
      const resetHint = retryAfterSeconds
        ? ` (resets in ~${formatDurationHuman(retryAfterSeconds)})`
        : '';
      const extraHint =
        context === 'tts'
          ? ' Select a billing-enabled API key in Settings > Secrets for higher limits, or upload a custom voiceover in Voice & Music.'
          : ' Select a billing-enabled API key in Settings > Secrets for higher limits.';
      return {
        status: 429,
        retryAfterSeconds,
        quotaType: 'daily',
        message: `Free-tier daily ${serviceLabel} quota reached${resetHint}.${extraHint}`,
      };
    }

    const waitHint = retryAfterSeconds
      ? ` Please wait ~${formatDurationHuman(retryAfterSeconds)} and try again`
      : ' Please wait a moment and try again';
    return {
      status: 429,
      retryAfterSeconds,
      quotaType: 'minute',
      message: `${serviceLabel} rate limit reached.${waitHint} (or select a billing-enabled API key in Settings > Secrets).`,
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand') ||
    raw.toLowerCase().includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'Gemini is experiencing a temporary high-demand spike. Please wait a few seconds and try again.',
    };
  }
  // Unwrap nested JSON error messages so the UI never displays raw JSON payloads
  let cleanMessage = raw;
  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) cleanMessage = parsed.error.message;
      else if (parsed?.message) cleanMessage = parsed.message;
    }
  } catch {
    // keep raw message
  }
  return {
    status: 500,
    message: cleanMessage || 'Unexpected server error while calling Gemini API.',
  };
}

interface TranscriptChunkServer {
  startSec: number;
  text: string;
}

interface CachedTtsEntry {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  transcriptChunks?: TranscriptChunkServer[];
}

// Persistent + in-memory TTS cache so repeated generations or server restarts cost zero quota
const ttsCache = new Map<string, CachedTtsEntry>();
const TTS_CACHE_MAX = 250;
const TTS_DISK_CACHE_DIR = path.join(os.tmpdir(), 'framescript-tts-cache');
const modelCooldownUntil = new Map<string, { until: number; lastErr: unknown }>();

function getDiskCachePath(cacheKey: string): string {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex').slice(0, 32);
  return path.join(TTS_DISK_CACHE_DIR, `${hash}.json`);
}

function readCachedTts(cacheKey: string): CachedTtsEntry | undefined {
  const mem = ttsCache.get(cacheKey);
  if (mem) return mem;
  try {
    const filePath = getDiskCachePath(cacheKey);
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as CachedTtsEntry;
      if (parsed?.audioBase64) {
        ttsCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore corrupt disk cache
  }
  return undefined;
}

function writeCachedTts(cacheKey: string, value: CachedTtsEntry) {
  if (ttsCache.size >= TTS_CACHE_MAX) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(cacheKey, value);
  try {
    fs.mkdirSync(TTS_DISK_CACHE_DIR, { recursive: true });
    fs.writeFileSync(getDiskCachePath(cacheKey), JSON.stringify(value));
  } catch {
    // ignore disk write issues
  }
}

const PCM_SAMPLE_RATE = 24000;
const PCM_CHANNELS = 1;
const PCM_BITS_PER_SAMPLE = 16;
const PCM_BYTE_RATE = (PCM_SAMPLE_RATE * PCM_CHANNELS * PCM_BITS_PER_SAMPLE) / 8; // 48000 bytes/sec

function extractPcmFromChunk(chunk: Buffer): Buffer {
  // If a chunk happens to carry a RIFF/WAVE header, extract only the raw PCM "data" chunk
  if (chunk.length >= 44 && chunk.slice(0, 4).toString('latin1') === 'RIFF') {
    let off = 12;
    while (off + 8 <= chunk.length) {
      const id = chunk.slice(off, off + 4).toString('latin1');
      const sz = chunk.readUInt32LE(off + 4);
      if (id === 'data') {
        const end = Math.min(chunk.length, off + 8 + sz);
        return chunk.subarray(off + 8, end);
      }
      off += 8 + sz + (sz % 2);
    }
    return chunk.subarray(44);
  }
  return chunk;
}

function trimPcmSilence(
  pcm: Buffer,
  leadMs = 45,
  tailMs = 120,
): { pcm: Buffer; trimmedStartSec: number } {
  const safePcm = pcm.length % 2 === 1 ? pcm.subarray(0, pcm.length - 1) : pcm;
  const bytesPerMs = PCM_BYTE_RATE / 1000; // 48 bytes/ms
  const frameBytes = Math.round(bytesPerMs * 10); // 10ms = 480 bytes (240 samples)
  const numFrames = Math.floor(safePcm.length / frameBytes);
  if (numFrames < 25) return { pcm: safePcm, trimmedStartSec: 0 };

  const rms = new Float32Array(numFrames);
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const base = f * frameBytes;
    let sumSq = 0;
    const samples = frameBytes / 2;
    for (let s = 0; s < samples; s++) {
      const val = safePcm.readInt16LE(base + s * 2) / 32768;
      sumSq += val * val;
    }
    const r = Math.sqrt(sumSq / samples);
    rms[f] = r;
    if (r > maxRms) maxRms = r;
  }

  if (maxRms < 0.002) return { pcm: safePcm, trimmedStartSec: 0 };
  const thresh = maxRms * 0.045;

  let firstFrame = 0;
  while (firstFrame < numFrames - 1 && rms[firstFrame] < thresh) firstFrame++;
  let lastFrame = numFrames - 1;
  while (lastFrame > firstFrame + 1 && rms[lastFrame] < thresh) lastFrame--;

  const leadFrames = Math.ceil(leadMs / 10);
  const tailFrames = Math.ceil(tailMs / 10);
  const startByte = Math.max(0, (firstFrame - leadFrames) * frameBytes);
  const endByte = Math.min(safePcm.length, (lastFrame + 1 + tailFrames) * frameBytes);

  if (endByte - startByte < frameBytes * 15) return { pcm: safePcm, trimmedStartSec: 0 };
  const sliced = Buffer.from(safePcm.subarray(startByte, endByte));

  // Tiny 8ms anti-click linear fade at edges
  const fadeSamples = Math.min(Math.round(PCM_SAMPLE_RATE * 0.008), Math.floor(sliced.length / 8));
  const totalSamples = sliced.length / 2;
  for (let i = 0; i < fadeSamples; i++) {
    const gain = i / fadeSamples;
    const headVal = Math.round(sliced.readInt16LE(i * 2) * gain);
    sliced.writeInt16LE(Math.max(-32768, Math.min(32767, headVal)), i * 2);

    const tailIdx = (totalSamples - 1 - i) * 2;
    const tailVal = Math.round(sliced.readInt16LE(tailIdx) * gain);
    sliced.writeInt16LE(Math.max(-32768, Math.min(32767, tailVal)), tailIdx);
  }
  return {
    pcm: sliced,
    trimmedStartSec: Number((startByte / PCM_BYTE_RATE).toFixed(3)),
  };
}

function cleanLiveTranscriptText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shiftAndCleanTranscriptChunks(
  rawChunks: TranscriptChunkServer[],
  trimmedStartSec: number,
  durationSec: number,
): TranscriptChunkServer[] {
  const cleaned: TranscriptChunkServer[] = [];
  for (const ch of rawChunks) {
    const text = cleanLiveTranscriptText(ch.text);
    if (!text) continue;
    cleaned.push({
      startSec: Number(Math.max(0, Math.min(durationSec, ch.startSec - trimmedStartSec)).toFixed(3)),
      text,
    });
  }
  return cleaned;
}

function estimateSpokenWordCount(text: string): number {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const tok of tokens) {
    // Multi-digit numbers/years (e.g. "1996", "100,000", "₹2.5") expand into 2-3 spoken words in ASR
    if (/\d{3,}/.test(tok)) {
      total += 2.5;
    } else if (/\d/.test(tok)) {
      total += 1.5;
    } else if (tok.includes('-') && tok.length > 4) {
      total += tok.split('-').filter(Boolean).length;
    } else {
      total += 1;
    }
  }
  return Math.max(tokens.length, Math.round(total));
}

function indicAndLatinPhoneticSkeleton(raw: string): string {
  const norm = raw
    .normalize('NFKD')
    .replace(/[\u093C\u09BC\u0A3C\u09CD\u09CD\u0A4D]/g, '')
    .toLowerCase();

  let out = '';
  for (let i = 0; i < norm.length; i++) {
    const cp = norm.codePointAt(i)!;
    if (cp > 0xffff) i++;

    if (cp >= 0x30 && cp <= 0x39) {
      out += String.fromCharCode(cp);
      continue;
    }
    if (cp >= 0x61 && cp <= 0x7a) {
      out += String.fromCharCode(cp);
      continue;
    }
    // Map Devanagari (0x0900), Bengali (0x0980), Gurmukhi (0x0A00) uniformly via block offset
    let off = -1;
    if (cp >= 0x0900 && cp <= 0x097f) off = cp - 0x0900;
    else if (cp >= 0x0980 && cp <= 0x09ff) off = cp - 0x0980;
    else if (cp >= 0x0a00 && cp <= 0x0a7f) off = cp - 0x0a00;

    if (off >= 0) {
      if (off >= 0x66 && off <= 0x6f) {
        out += String(off - 0x66);
      } else if (off === 0x05 || off === 0x06) out += 'a';
      else if (off === 0x07 || off === 0x08 || off === 0x3f || off === 0x40) out += 'i';
      else if (off === 0x09 || off === 0x0a || off === 0x41 || off === 0x42) out += 'u';
      else if (off === 0x0f || off === 0x10 || off === 0x47 || off === 0x48) out += 'e';
      else if (off === 0x13 || off === 0x14 || off === 0x4b || off === 0x4c) out += 'o';
      else if (off === 0x15 || off === 0x16 || off === 0x58 || off === 0x59) out += 'k';
      else if (off === 0x17 || off === 0x18 || off === 0x5a) out += 'g';
      else if (off === 0x1a || off === 0x1b) out += 'c';
      else if (off === 0x1c || off === 0x1d || off === 0x5b) out += 'j';
      else if (off === 0x1f || off === 0x20 || off === 0x24 || off === 0x25) out += 't';
      else if (off === 0x21 || off === 0x22 || off === 0x26 || off === 0x27) out += 'd';
      else if (off === 0x19 || off === 0x1e || off === 0x23 || off === 0x28 || off === 0x02 || off === 0x70) out += 'n';
      else if (off === 0x2a || off === 0x2b || off === 0x5e) out += 'p';
      else if (off === 0x2c || off === 0x2d) out += 'b';
      else if (off === 0x2e) out += 'm';
      else if (off === 0x2f || off === 0x5f) out += 'y';
      else if (off === 0x30 || off === 0x5c || off === 0x5d) out += 'r';
      else if (off === 0x32 || off === 0x33) out += 'l';
      else if (off === 0x35) out += 'v';
      else if (off === 0x36 || off === 0x37 || off === 0x38) out += 's';
      else if (off === 0x39) out += 'h';
    }
  }

  return out
    .replace(/ph/g, 'p')
    .replace(/(sh|ch|kh|gh|jh|th|dh|bh)/g, (m) => m[0])
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[aeiou]/g, '');
}

function isLiveTurnCorruptedOrTruncated(
  expectedText: string,
  rawTranscript: string,
  pcmDurationSec: number,
): boolean {
  // 1. Detect SSML/prosody tag hallucinations (which cause spoken garble or 1.5s lead-in shift)
  if (/<prosody|<speak|<break/i.test(rawTranscript)) {
    return true;
  }
  const expectedWords = countWords(expectedText);
  if (expectedWords < 4) return false;

  const spokenEstimate = estimateSpokenWordCount(expectedText);

  // 2. Clearly cut-off audio (far too short to have spoken the sentence)
  if (pcmDurationSec < expectedWords * 0.16) {
    return true;
  }

  // 3. Clearly runaway / conversational-rambling audio (e.g. 22s for a 15-word sentence)
  if (pcmDurationSec > Math.max(15, spokenEstimate * 0.9)) {
    return true;
  }

  const spokenClean = cleanLiveTranscriptText(rawTranscript);
  const spokenWords = countWords(spokenClean);
  if (spokenWords === 0 && expectedWords >= 6 && pcmDurationSec > 2.5) {
    return true;
  }
  if (spokenWords > 0) {
    // Catch repetitions, greetings/preamble hallucinations, or truncated endings
    if (spokenWords > spokenEstimate * 1.55) return true;
    if (
      expectedWords >= 6 &&
      spokenWords < expectedWords * 0.65 &&
      pcmDurationSec < expectedWords * 0.28
    ) {
      return true;
    }

    // Verify core word overlap between expected script and spoken ASR transcript (supports cross-script Hinglish)
    if (expectedWords >= 5 && spokenWords >= 4) {
      const norm = (s: string) =>
        s
          .normalize('NFKD')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2);
      const expWords = norm(expectedText).filter((w) => w.length >= 3);
      const spkWords = norm(spokenClean);
      const spkSet = new Set(spkWords);
      const spkSkelSet = new Set(
        spkWords.map((w) => indicAndLatinPhoneticSkeleton(w).replace(/v/g, 'b')).filter((k) => k.length >= 2),
      );
      if (expWords.length >= 4 && spkSet.size >= 3) {
        let hits = 0;
        for (const t of expWords) {
          if (spkSet.has(t)) {
            hits++;
            continue;
          }
          const skel = indicAndLatinPhoneticSkeleton(t).replace(/v/g, 'b');
          if (skel.length >= 2 && spkSkelSet.has(skel)) {
            hits++;
          }
        }
        if (hits / expWords.length < 0.42) {
          return true;
        }
      }
    }
  }
  return false;
}

function wrapPcmInCanonicalWav(pcm: Buffer): Buffer {
  // Ensure even byte length for 16-bit PCM
  const safePcm = pcm.length % 2 === 1 ? pcm.subarray(0, pcm.length - 1) : pcm;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(36 + safePcm.length, 4);
  header.write('WAVE', 8, 'latin1');
  header.write('fmt ', 12, 'latin1');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(PCM_BYTE_RATE, 28);
  header.writeUInt16LE((PCM_CHANNELS * PCM_BITS_PER_SAMPLE) / 8, 32); // BlockAlign
  header.writeUInt16LE(PCM_BITS_PER_SAMPLE, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(safePcm.length, 40);
  return Buffer.concat([header, safePcm]);
}

async function streamTtsPcmWithModel(params: {
  model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  text: string;
  voiceName: string;
  style: string;
}): Promise<Buffer> {
  const responseStream = await getTtsAi().models.generateContentStream({
    model: params.model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.text,
            speechMetadata: {
              style: params.style,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: params.voiceName,
          },
        },
      },
    },
  });

  const pcmChunks: Buffer[] = [];
  for await (const chunk of responseStream) {
    const parts = chunk.candidates?.[0]?.content?.parts ?? [];
    for (const p of parts) {
      if (p.inlineData?.data) {
        const rawBuf = Buffer.from(p.inlineData.data, 'base64');
        const pcm = extractPcmFromChunk(rawBuf);
        if (pcm.length > 0) {
          pcmChunks.push(pcm);
        }
      }
    }
  }

  return Buffer.concat(pcmChunks);
}

interface LivePresetVoice {
  id?: string;
  display_name?: string;
  description?: string;
  gender?: string;
  language_code?: string;
  accent?: string;
}

let cachedIndianLiveVoices: { fetchedAt: number; voices: LivePresetVoice[] } | null = null;

async function pickLiveVoiceForStyle(safeVoice: string, safeStyle: string): Promise<string> {
  const wantsIndian = /indian|hinglish|hindi/i.test(safeStyle);
  if (!wantsIndian) return safeVoice;

  try {
    const now = Date.now();
    if (!cachedIndianLiveVoices || now - cachedIndianLiveVoices.fetchedAt > 1000 * 60 * 60) {
      const resp = await getTtsAi().voices.list({
        type: ['prebuilt'],
        language_code: ['en-IN'],
        page_size: 50,
      });
      cachedIndianLiveVoices = {
        fetchedAt: now,
        voices: (resp.voices ?? []) as LivePresetVoice[],
      };
    }

    const voices = cachedIndianLiveVoices.voices;
    if (voices.length > 0) {
      const wantsFemale = /female|woman|kore|zephyr/i.test(safeStyle) || safeVoice === 'Kore';
      const targetGender = wantsFemale ? 'female' : 'male';
      const energeticMatch = voices.find((v) => {
        const g = (v.gender ?? '').toLowerCase();
        const desc = `${v.display_name ?? ''} ${v.description ?? ''}`.toLowerCase();
        return g.includes(targetGender) && /energetic|upbeat|lively|bright|clear|warm|expressive|young/.test(desc);
      });
      if (energeticMatch?.id) return energeticMatch.id;

      const genderMatch = voices.find((v) => (v.gender ?? '').toLowerCase().includes(targetGender));
      if (genderMatch?.id) return genderMatch.id;

      if (voices[0]?.id) return voices[0].id;
    }
  } catch (err) {
    console.warn('Could not list en-IN Live voices, using standard preset voice:', err);
  }

  return safeVoice;
}

async function synthesizePcmViaLiveApi(params: {
  text: string;
  voiceName: string;
  style: string;
}): Promise<{ pcm: Buffer; rawTranscriptChunks: TranscriptChunkServer[]; rawTranscript: string }> {
  const liveVoice = await pickLiveVoiceForStyle(params.voiceName, params.style);
  const pcmChunks: Buffer[] = [];
  const rawTranscriptChunks: TranscriptChunkServer[] = [];
  let bytesInTurn = 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    let sessionRef: { close: () => void; sendClientContent?: (args: unknown) => void; sendRealtimeInput: (args: unknown) => void } | null = null;
    let firstAudioTimer: ReturnType<typeof setTimeout> | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;

    const clearAllTimers = () => {
      if (firstAudioTimer) clearTimeout(firstAudioTimer);
      if (idleTimer) clearTimeout(idleTimer);
      if (hardTimer) clearTimeout(hardTimer);
      firstAudioTimer = null;
      idleTimer = null;
      hardTimer = null;
    };

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      clearAllTimers();
      try {
        sessionRef?.close();
      } catch {
        // ignore close errors
      }
      if (err) {
        reject(err);
      } else {
        resolve({
          pcm: Buffer.concat(pcmChunks),
          rawTranscriptChunks,
          rawTranscript: rawTranscriptChunks.map((c) => c.text).join(''),
        });
      }
    };

    const bumpIdleTimer = (ms = 3500) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (pcmChunks.length > 0) finish();
      }, ms);
    };

    firstAudioTimer = setTimeout(() => {
      if (pcmChunks.length === 0) {
        finish(new Error('Gemini Live voiceover stalled before returning audio.'));
      }
    }, 15000);

    hardTimer = setTimeout(() => {
      if (pcmChunks.length > 0) {
        finish();
      } else {
        finish(new Error('Gemini Live voiceover timed out.'));
      }
    }, 45000);

    getTtsAi().live
      .connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: liveVoice,
              },
            },
          },
          systemInstruction:
            `You are a professional voiceover recording narrator. Read the user's text aloud verbatim word-for-word from start to finish in the exact same language (English, Hindi, or Hinglish). ` +
            `Apply this vocal style: ${params.style}. ` +
            `CRITICAL RULES: Output plain spoken speech only. Never output SSML tags, XML tags, prosody tags, commentary, translations, greetings, or acknowledgements. Read all the way to the final word without stopping early.`,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const sc = message.serverContent;
            if (sc?.outputTranscription?.text) {
              // Compensate Gemini Live ~1s chunk buffering lag so startSec tracks phrase onset instead of packet end
              const estimatedBytes = Math.max(0, bytesInTurn - Math.round(PCM_BYTE_RATE * 0.44));
              rawTranscriptChunks.push({
                startSec: Number((estimatedBytes / PCM_BYTE_RATE).toFixed(3)),
                text: sc.outputTranscription.text,
              });
              if (pcmChunks.length > 0) bumpIdleTimer(3500);
            }
            const parts = sc?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                const rawBuf = Buffer.from(part.inlineData.data, 'base64');
                const pcm = extractPcmFromChunk(rawBuf);
                if (pcm.length > 0) {
                  if (firstAudioTimer) {
                    clearTimeout(firstAudioTimer);
                    firstAudioTimer = null;
                  }
                  pcmChunks.push(pcm);
                  bytesInTurn += pcm.length;
                  bumpIdleTimer(3500);
                }
              }
            }
            if (sc?.turnComplete) {
              finish();
            } else if ((sc as { generationComplete?: boolean } | undefined)?.generationComplete && pcmChunks.length > 0) {
              bumpIdleTimer(1200);
            }
          },
          onerror: (ev: unknown) => {
            finish(ev instanceof Error ? ev : new Error(String((ev as { message?: string })?.message || 'Gemini Live audio error')));
          },
          onclose: () => {
            if (!settled) {
              if (pcmChunks.length > 0) {
                finish();
              } else {
                finish(new Error('Gemini Live voiceover connection closed before returning audio.'));
              }
            }
          },
        },
      })
      .then((session) => {
        if (settled) {
          try {
            session.close();
          } catch {
            // ignore
          }
          return;
        }
        sessionRef = session as unknown as typeof sessionRef;
        // Send plain narration text without XML tags so the model never hallucinates <prosody> SSML tags
        const promptText = params.text.trim();
        if (typeof session.sendClientContent === 'function') {
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: promptText }] }],
            turnComplete: true,
          });
        } else {
          session.sendRealtimeInput({ text: promptText });
        }
      })
      .catch((err) => {
        finish(err);
      });
  });
}

/**
 * Synthesizes every scene individually in sequence over Gemini 4 Live sessions with real-time
 * outputAudioTranscription enabled, producing exact per-scene WAV clips + millisecond transcript
 * anchors with zero <prosody> garble, smart stall watchdogs, and automatic fresh-session recovery.
 */
async function synthesizeScenesIndividuallyViaLiveApi(params: {
  segments: string[];
  voiceName: string;
  style: string;
  trimDeadAir?: boolean;
}): Promise<
  Array<{
    sceneIndex: number;
    audioBase64: string;
    mimeType: string;
    durationSec: number;
    transcriptChunks?: TranscriptChunkServer[];
  }>
> {
  const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
  const safeVoice = allowedVoices.has(params.voiceName) ? params.voiceName : 'Puck';
  const safeStyle = params.style.trim() || 'Clear, engaging documentary narrator';
  const trimDeadAir = params.trimDeadAir !== false;
  const trimTag = trimDeadAir ? 'tight' : 'raw';
  const liveVoice = await pickLiveVoiceForStyle(safeVoice, safeStyle);

  const resultsByIndex = new Map<
    number,
    {
      sceneIndex: number;
      audioBase64: string;
      mimeType: string;
      durationSec: number;
      transcriptChunks?: TranscriptChunkServer[];
    }
  >();

  const pendingIndices: number[] = [];
  for (let i = 0; i < params.segments.length; i++) {
    const seg = params.segments[i].trim();
    if (!seg) continue;
    const cacheKey = `v5_${trimTag}::${safeVoice}::${safeStyle}::${seg}`;
    const cached = readCachedTts(cacheKey);
    if (cached) {
      resultsByIndex.set(i, {
        sceneIndex: i,
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        durationSec: cached.durationSec,
        transcriptChunks: cached.transcriptChunks,
      });
    } else {
      pendingIndices.push(i);
    }
  }

  if (pendingIndices.length === 0) {
    return Array.from(resultsByIndex.values()).sort((a, b) => a.sceneIndex - b.sceneIndex);
  }

  type TurnOutput = {
    pcm: Buffer;
    rawTranscriptChunks: TranscriptChunkServer[];
    rawTranscript: string;
  };

  const runSessionBatch = async (
    indicesToRun: number[],
    allowIntegrityRetry: boolean,
  ): Promise<number[]> => {
    const todo = indicesToRun.filter((idx) => !resultsByIndex.has(idx));
    if (todo.length === 0) return [];

    let activeResolve: ((res: TurnOutput) => void) | null = null;
    let activeReject: ((err: unknown) => void) | null = null;
    let activeBumpIdle: ((ms?: number) => void) | null = null;
    let activeClearFirstByte: (() => void) | null = null;
    let activeChunks: Buffer[] = [];
    let activeTranscriptChunks: TranscriptChunkServer[] = [];
    let bytesInTurn = 0;
    let sessionClosed = false;

    const session = await getTtsAi().live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        outputAudioTranscription: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: liveVoice,
            },
          },
        },
        systemInstruction:
          `You are a voiceover recording booth narrator. For each user message, read ONLY the exact text in that single message aloud verbatim once, word-for-word, in the exact same language (English, Hindi, or Hinglish), and stop immediately after the final word. ` +
          `Apply this vocal style consistently: ${safeStyle}. ` +
          `CRITICAL RULES: Output plain spoken speech only. Never output SSML tags, XML tags, prosody tags, commentary, elaborations, summaries, translations, greetings, or acknowledgements. Never repeat earlier messages. Read every word of the current message all the way to the final punctuation mark and then stop.`,
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          const sc = message.serverContent;
          if (sc?.outputTranscription?.text) {
            // Compensate Gemini Live ~1s chunk buffering lag so startSec tracks phrase onset instead of packet end
            const estimatedBytes = Math.max(0, bytesInTurn - Math.round(PCM_BYTE_RATE * 0.44));
            activeTranscriptChunks.push({
              startSec: Number((estimatedBytes / PCM_BYTE_RATE).toFixed(3)),
              text: sc.outputTranscription.text,
            });
            if (activeChunks.length > 0) activeBumpIdle?.(3500);
          }
          const parts = sc?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              const rawBuf = Buffer.from(part.inlineData.data, 'base64');
              const pcm = extractPcmFromChunk(rawBuf);
              if (pcm.length > 0) {
                activeClearFirstByte?.();
                activeChunks.push(pcm);
                bytesInTurn += pcm.length;
                activeBumpIdle?.(3500);
              }
            }
          }
          if (sc?.turnComplete && activeResolve) {
            const done = activeResolve;
            activeResolve = null;
            activeReject = null;
            done({
              pcm: Buffer.concat(activeChunks),
              rawTranscriptChunks: [...activeTranscriptChunks],
              rawTranscript: activeTranscriptChunks.map((c) => c.text).join(''),
            });
          } else if (
            (sc as { generationComplete?: boolean } | undefined)?.generationComplete &&
            activeChunks.length > 0
          ) {
            activeBumpIdle?.(1200);
          }
        },
        onerror: (ev: unknown) => {
          sessionClosed = true;
          if (activeReject) {
            const fail = activeReject;
            activeResolve = null;
            activeReject = null;
            fail(ev instanceof Error ? ev : new Error(String((ev as { message?: string })?.message || 'Gemini Live error')));
          }
        },
        onclose: () => {
          sessionClosed = true;
          if (activeResolve && activeChunks.length > 0) {
            const done = activeResolve;
            activeResolve = null;
            activeReject = null;
            done({
              pcm: Buffer.concat(activeChunks),
              rawTranscriptChunks: [...activeTranscriptChunks],
              rawTranscript: activeTranscriptChunks.map((c) => c.text).join(''),
            });
          } else if (activeReject) {
            const fail = activeReject;
            activeResolve = null;
            activeReject = null;
            fail(new Error('Gemini Live session closed mid-batch.'));
          }
        },
      },
    });

    const remaining: number[] = [];
    try {
      for (let k = 0; k < todo.length; k++) {
        const sceneIndex = todo[k];
        if (sessionClosed) {
          remaining.push(...todo.slice(k));
          break;
        }
        const seg = params.segments[sceneIndex].trim();
        activeChunks = [];
        activeTranscriptChunks = [];
        bytesInTurn = 0;

        let turnResult: TurnOutput | null = null;
        try {
          turnResult = await new Promise<TurnOutput>((resolve, reject) => {
            let firstByteTimer: ReturnType<typeof setTimeout> | null = null;
            let idleTimer: ReturnType<typeof setTimeout> | null = null;
            let hardTimer: ReturnType<typeof setTimeout> | null = null;

            const clearTurnTimers = () => {
              if (firstByteTimer) clearTimeout(firstByteTimer);
              if (idleTimer) clearTimeout(idleTimer);
              if (hardTimer) clearTimeout(hardTimer);
              firstByteTimer = null;
              idleTimer = null;
              hardTimer = null;
              activeBumpIdle = null;
              activeClearFirstByte = null;
            };

            const resolveClean = (res: TurnOutput) => {
              clearTurnTimers();
              resolve(res);
            };
            const rejectClean = (err: unknown) => {
              clearTurnTimers();
              reject(err);
            };

            activeResolve = resolveClean;
            activeReject = rejectClean;

            activeClearFirstByte = () => {
              if (firstByteTimer) {
                clearTimeout(firstByteTimer);
                firstByteTimer = null;
              }
            };

            activeBumpIdle = (ms = 3500) => {
              if (idleTimer) clearTimeout(idleTimer);
              idleTimer = setTimeout(() => {
                if (activeResolve && activeChunks.length > 0) {
                  const done = activeResolve;
                  activeResolve = null;
                  activeReject = null;
                  done({
                    pcm: Buffer.concat(activeChunks),
                    rawTranscriptChunks: [...activeTranscriptChunks],
                    rawTranscript: activeTranscriptChunks.map((c) => c.text).join(''),
                  });
                }
              }, ms);
            };

            // Fast first-byte watchdog (14s): detect stalled WebSocket early so we can recycle cleanly
            firstByteTimer = setTimeout(() => {
              if (activeReject && activeChunks.length === 0) {
                const fail = activeReject;
                activeResolve = null;
                activeReject = null;
                fail(new Error('Scene voiceover turn stalled before audio.'));
              }
            }, 14000);

            // Hard safety cap (45s) for very long narrations
            hardTimer = setTimeout(() => {
              if (activeResolve) {
                const done = activeResolve;
                const fail = activeReject;
                activeResolve = null;
                activeReject = null;
                if (activeChunks.length > 0) {
                  done({
                    pcm: Buffer.concat(activeChunks),
                    rawTranscriptChunks: [...activeTranscriptChunks],
                    rawTranscript: activeTranscriptChunks.map((c) => c.text).join(''),
                  });
                } else {
                  fail?.(new Error('Scene voiceover turn timed out.'));
                }
              }
            }, 45000);

            // Send plain clean text (never XML-wrapped) so the voice never hallucinates <prosody> tags
            const sessAny = session as unknown as {
              sendClientContent?: (args: unknown) => void;
              sendRealtimeInput: (args: unknown) => void;
            };
            if (typeof sessAny.sendClientContent === 'function') {
              sessAny.sendClientContent({
                turns: [{ role: 'user', parts: [{ text: seg }] }],
                turnComplete: true,
              });
            } else {
              sessAny.sendRealtimeInput({ text: seg });
            }
          });
        } catch (turnErr) {
          const msg = turnErr instanceof Error ? turnErr.message : String(turnErr);
          const isFatalAuthOrQuota = /429|RESOURCE_EXHAUSTED|403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg);
          if (isFatalAuthOrQuota) {
            throw turnErr;
          }
          // Transient stall or mid-batch close: recycle into a fresh WebSocket for this + remaining scenes
          console.log(`Live session recycled at scene ${sceneIndex + 1} (${msg}); retrying remaining scene(s)...`);
          remaining.push(...todo.slice(k));
          break;
        }

        if (!turnResult || turnResult.pcm.length === 0) {
          remaining.push(sceneIndex);
          continue;
        }

        const rawDurationSec = turnResult.pcm.length / PCM_BYTE_RATE;
        if (
          allowIntegrityRetry &&
          isLiveTurnCorruptedOrTruncated(seg, turnResult.rawTranscript, rawDurationSec)
        ) {
          console.log(
            `Re-recording scene ${sceneIndex + 1} in fresh session (len=${rawDurationSec.toFixed(2)}s)...`,
          );
          remaining.push(sceneIndex);
          continue;
        }

        const { pcm: edgeTrimmedPcm, trimmedStartSec } = trimPcmSilence(turnResult.pcm, 45, 115);
        const edgeDurSec = Number((edgeTrimmedPcm.length / PCM_BYTE_RATE).toFixed(3));
        const shiftedChunks = shiftAndCleanTranscriptChunks(
          turnResult.rawTranscriptChunks,
          trimmedStartSec,
          edgeDurSec,
        );
        const compacted = trimDeadAir
          ? tightenInternalPcmGaps(edgeTrimmedPcm, shiftedChunks, 380, 150)
          : { pcm: edgeTrimmedPcm, transcriptChunks: shiftedChunks };
        const finalPcm = compacted.pcm;
        const wavBuffer = wrapPcmInCanonicalWav(finalPcm);
        const durationSec = Number((finalPcm.length / PCM_BYTE_RATE).toFixed(3));
        const transcriptChunks = compacted.transcriptChunks;
        const entry: CachedTtsEntry = {
          audioBase64: wavBuffer.toString('base64'),
          mimeType: 'audio/wav',
          durationSec,
          transcriptChunks: transcriptChunks.length > 0 ? transcriptChunks : undefined,
        };
        const cacheKey = `v5_${trimTag}::${safeVoice}::${safeStyle}::${seg}`;
        writeCachedTts(cacheKey, entry);
        resultsByIndex.set(sceneIndex, {
          sceneIndex,
          ...entry,
        });
      }
    } finally {
      try {
        session.close();
      } catch {
        // ignore
      }
    }

    return remaining;
  };

  // Run with brief backoff on transient connection/503/timeout drops
  const runWithRetry = async (indices: number[], allowIntegrityRetry: boolean): Promise<number[]> => {
    try {
      return await runSessionBatch(indices, allowIntegrityRetry);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/503|UNAVAILABLE|closed mid-batch|timed out|stalled/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 1000));
        return await runSessionBatch(indices, allowIntegrityRetry);
      }
      throw err;
    }
  };

  // Use lean 2-scene fresh sessions so WebSocket context stays tiny, avoiding multi-turn rambling & stalls
  const SESSION_TURN_LIMIT = 2;
  for (let offset = 0; offset < pendingIndices.length; offset += SESSION_TURN_LIMIT) {
    const slice = pendingIndices.slice(offset, offset + SESSION_TURN_LIMIT);
    let left = await runWithRetry(slice, true);

    // Retry unfinished/retried scenes in a fresh session
    if (left.length > 0) {
      await new Promise((r) => setTimeout(r, 450));
      left = await runWithRetry(left, false);
    }

    // Final solo-session fallback for any stubborn scene so one hiccup never fails the batch
    if (left.length > 0) {
      const stillMissing: number[] = [];
      for (const sceneIdx of left) {
        if (resultsByIndex.has(sceneIdx)) continue;
        await new Promise((r) => setTimeout(r, 350));
        const rem = await runWithRetry([sceneIdx], false);
        if (rem.length > 0) stillMissing.push(sceneIdx);
      }
      left = stillMissing;
    }

    if (left.length > 0) {
      throw new Error(`Could not complete voiceover for ${left.length} scene(s).`);
    }
  }

  return Array.from(resultsByIndex.values()).sort((a, b) => a.sceneIndex - b.sceneIndex);
}

const PRONUNCIATION_FILE = path.join(__dirname, 'pronunciation.json');
let cachedPronMtime = 0;
let cachedPronDict: Record<string, string> = {};

function loadPronunciationDict(): Record<string, string> {
  try {
    if (!fs.existsSync(PRONUNCIATION_FILE)) return cachedPronDict;
    const stat = fs.statSync(PRONUNCIATION_FILE);
    if (stat.mtimeMs !== cachedPronMtime) {
      const parsed = JSON.parse(fs.readFileSync(PRONUNCIATION_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        cachedPronDict = parsed as Record<string, string>;
        cachedPronMtime = stat.mtimeMs;
      }
    }
  } catch (err) {
    console.warn('Could not load pronunciation.json:', err);
  }
  return cachedPronDict;
}

/** Cleans Hinglish/English narration before TTS to prevent stumbles and spacing glitches. */
function normalizeTextForTts(raw: string): string {
  let t = parseInlineVoiceTags(raw || '').ttsText;
  // Fix missing spaces after punctuation (avoiding decimals like 20.6)
  t = t.replace(/([!?,।])([A-Za-z])/g, '$1 $2');
  t = t.replace(/([A-Za-z])\.([A-Za-z])/g, '$1. $2');
  // Standardize Romanized Hinglish spellings before TTS
  t = normalizeHinglish(t).text;
  // Remove accidental consecutive duplicate words (e.g. "value value")
  t = t.replace(/\b([A-Za-z]+)\s+\1\b/gi, '$1');
  // Expand currency symbols
  t = t.replace(/₹\s*/g, 'rupees ');
  // Apply editable pronunciation.json replacements (hot-reloaded on file change)
  const dict = loadPronunciationDict();
  for (const [term, spoken] of Object.entries(dict)) {
    if (!term || typeof spoken !== 'string') continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`\\b${escaped}\\b`, 'g'), spoken);
  }
  return t.replace(/\s+/g, ' ').trim();
}

/** Flags likely TTS hallucinations (way too long) or early cutoffs (way too short). */
function isDurationSuspicious(text: string, durationSec: number): boolean {
  const words = (text || '').trim().split(/\s+/).filter(Boolean).length;
  if (words < 5 || !Number.isFinite(durationSec) || durationSec <= 0) return false;
  const expected = words / 2.6;
  return durationSec > expected * 1.75 + 1.5 || durationSec < expected * 0.42;
}

async function synthesizeSpeechWav(params: {
  text: string;
  voiceName: string;
  style: string;
  trimDeadAir?: boolean;
  bypassCache?: boolean;
}): Promise<CachedTtsEntry> {
  const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
  const safeVoice = allowedVoices.has(params.voiceName) ? params.voiceName : 'Kore';
  const safeStyle = params.style.trim() || 'Clear, engaging documentary narrator';
  const cleanText = params.text.trim();
  const trimDeadAir = params.trimDeadAir !== false;
  const trimTag = trimDeadAir ? 'tight' : 'raw';

  const cacheKey = `v5_${trimTag}::${safeVoice}::${safeStyle}::${cleanText}`;
  if (!params.bypassCache) {
    const cached = readCachedTts(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // Primary path for single-scene voiceover: use the same Gemini 4 Live en-IN voice + real-time transcriptChunks
  const liveCooldown = modelCooldownUntil.get('gemini-4-live');
  if (!liveCooldown || liveCooldown.until <= Date.now()) {
    try {
      const clips = await synthesizeScenesIndividuallyViaLiveApi({
        segments: [cleanText],
        voiceName: safeVoice,
        style: safeStyle,
        trimDeadAir,
      });
      if (clips[0]?.audioBase64) {
        return {
          audioBase64: clips[0].audioBase64,
          mimeType: clips[0].mimeType,
          durationSec: clips[0].durationSec,
          transcriptChunks: clips[0].transcriptChunks,
        };
      }
    } catch (liveErr) {
      const liveMsg = liveErr instanceof Error ? liveErr.message : String(liveErr);
      console.warn('Single-scene gemini-4-live failed, falling back to standard TTS:', liveMsg);
      if (liveMsg.includes('429') || liveMsg.includes('RESOURCE_EXHAUSTED')) {
        modelCooldownUntil.set('gemini-4-live', {
          until: Date.now() + 60 * 1000,
          lastErr: liveErr,
        });
      }
    }
  }

  const needsVoiceDesign = /indian|hinglish|hindi|accent|persona|british|australian/i.test(safeStyle);
  const models: Array<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'> = needsVoiceDesign
    ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
    : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

  let pcmBuffer: Buffer | null = null;
  let liveRawTranscriptChunks: TranscriptChunkServer[] = [];
  let lastError: unknown = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const cooldown = modelCooldownUntil.get(model);
    if (cooldown && cooldown.until > Date.now()) {
      lastError = cooldown.lastErr;
      continue;
    }

    try {
      pcmBuffer = await streamTtsPcmWithModel({
        model,
        text: cleanText,
        voiceName: safeVoice,
        style: safeStyle,
      });
      if (pcmBuffer.length > 0) break;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('UNAVAILABLE');

      if (isTransient) {
        await new Promise((r) => setTimeout(r, 900));
        try {
          pcmBuffer = await streamTtsPcmWithModel({
            model,
            text: cleanText,
            voiceName: safeVoice,
            style: safeStyle,
          });
          if (pcmBuffer.length > 0) break;
        } catch (retryErr) {
          lastError = retryErr;
        }
      }

      if (isRateLimit) {
        const retrySec = parseRetryDelaySeconds(msg);
        if (retrySec !== undefined && retrySec > 10) {
          modelCooldownUntil.set(model, {
            until: Date.now() + Math.min(retrySec, 600) * 1000,
            lastErr: err,
          });
        }
        if (mIdx < models.length - 1) {
          continue;
        }
        if (retrySec !== undefined && retrySec <= 10) {
          await new Promise((r) => setTimeout(r, (retrySec + 0.5) * 1000));
          try {
            pcmBuffer = await streamTtsPcmWithModel({
              model,
              text: cleanText,
              voiceName: safeVoice,
              style: safeStyle,
            });
            if (pcmBuffer.length > 0) break;
          } catch (retryErr) {
            lastError = retryErr;
          }
        }
      }
    }
  }

  // Fallback to one-shot Live API if standard TTS failed
  if (!pcmBuffer || pcmBuffer.length === 0) {
    const liveCd = modelCooldownUntil.get('gemini-4-live');
    if (!liveCd || liveCd.until <= Date.now()) {
      try {
        const liveRes = await synthesizePcmViaLiveApi({
          text: cleanText,
          voiceName: safeVoice,
          style: safeStyle,
        });
        pcmBuffer = liveRes.pcm;
        liveRawTranscriptChunks = liveRes.rawTranscriptChunks;
      } catch (liveErr) {
        const liveMsg = liveErr instanceof Error ? liveErr.message : String(liveErr);
        console.warn('gemini-4-live fallback error:', liveMsg);
        if (liveMsg.includes('429') || liveMsg.includes('RESOURCE_EXHAUSTED')) {
          modelCooldownUntil.set('gemini-4-live', {
            until: Date.now() + 60 * 1000,
            lastErr: liveErr,
          });
        }
        if (!lastError) lastError = liveErr;
      }
    }
  }

  if (!pcmBuffer || pcmBuffer.length === 0) {
    if (lastError) throw lastError;
    throw new Error('Voiceover model returned no audio data.');
  }

  const { pcm: trimmedPcm, trimmedStartSec } = trimPcmSilence(pcmBuffer, 45, 115);
  const edgeDurSec = Number((trimmedPcm.length / PCM_BYTE_RATE).toFixed(3));
  const shiftedChunks = shiftAndCleanTranscriptChunks(
    liveRawTranscriptChunks,
    trimmedStartSec,
    edgeDurSec,
  );
  const compacted = trimDeadAir
    ? tightenInternalPcmGaps(trimmedPcm, shiftedChunks, 380, 150)
    : { pcm: trimmedPcm, transcriptChunks: shiftedChunks };
  const finalPcm = compacted.pcm;
  const wavBuffer = wrapPcmInCanonicalWav(finalPcm);
  const durationSec = Number((finalPcm.length / PCM_BYTE_RATE).toFixed(3));
  const transcriptChunks = compacted.transcriptChunks;
  const result: CachedTtsEntry = {
    audioBase64: wavBuffer.toString('base64'),
    mimeType: 'audio/wav',
    durationSec,
    transcriptChunks: transcriptChunks.length > 0 ? transcriptChunks : undefined,
  };

  writeCachedTts(cacheKey, result);
  return result;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function groupSegmentsIntoChunks(segments: string[], maxWordsPerChunk = 110): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let currentWords = 0;

  segments.forEach((seg, idx) => {
    const words = countWords(seg);
    if (current.length > 0 && currentWords + words > maxWordsPerChunk) {
      chunks.push(current);
      current = [idx];
      currentWords = words;
    } else {
      current.push(idx);
      currentWords += words;
    }
  });

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function splitScriptIntoChapters(script: string, maxWordsPerChapter = 280): string[] {
  const clean = script.trim();
  if (countWords(clean) <= maxWordsPerChapter) {
    return [clean];
  }

  // First split by blank lines / paragraphs; further split overly long paragraphs by sentences
  const rawParagraphs = clean
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const units: string[] = [];
  for (const para of rawParagraphs) {
    if (countWords(para) <= maxWordsPerChapter) {
      units.push(para);
    } else {
      const sentences = splitSentences(para);
      for (const s of sentences) {
        const trimmed = s.trim();
        if (trimmed) units.push(trimmed);
      }
    }
  }

  const chapters: string[] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (const unit of units) {
    const w = countWords(unit);
    if (current.length > 0 && currentWords + w > maxWordsPerChapter) {
      chapters.push(current.join('\n\n'));
      current = [unit];
      currentWords = w;
    } else {
      current.push(unit);
      currentWords += w;
    }
  }
  if (current.length > 0) {
    chapters.push(current.join('\n\n'));
  }

  return chapters;
}

/**
 * Safely parses JSON returned by Gemini structured outputs, repairing common minor
 * LLM JSON glitches (markdown fences, raw newlines inside string literals,
 * trailing commas, or missing commas between adjacent properties like `... "beats": [`).
 */
function sanitizeJsonStringLiterals(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        inString = false;
        out += ch;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else if (ch.charCodeAt(0) < 0x20) {
        out += ' ';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

function parseStoryboardJson<T>(rawText: string): T {
  let candidate = rawText.trim();
  // Strip optional markdown code fences
  if (candidate.startsWith('```')) {
    candidate = candidate.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidate = candidate.slice(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(candidate) as T;
  } catch (firstErr) {
    // Attempt safe structural repairs before retrying the model
    let repaired = sanitizeJsonStringLiterals(candidate);
    // Remove trailing commas before closing brackets/braces
    repaired = repaired.replace(/,\s*([}\]])/g, '$1');
    // Insert missing comma between a value and the next `"key":` property
    repaired = repaired.replace(
      /("(?:\\.|[^"\\])*"|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\]|\})\s+(?="(?:\\.|[^"\\])*"\s*:)/g,
      '$1, ',
    );
    // Insert missing comma between adjacent array string items on separate lines
    repaired = repaired.replace(
      /("(?:\\.|[^"\\])*")\s*\n\s*(?=")/g,
      '$1,\n',
    );
    try {
      return JSON.parse(repaired) as T;
    } catch {
      throw firstErr;
    }
  }
}

// Track temporary model cooldowns separately for 429 quota locks vs brief 503 high-demand spikes
// so multi-chapter long scripts route around rate-limited models without locking out 503 recovery.
const storyboardModelCooldownUntil = new Map<string, { until: number; reason: 'quota' | 'overload' }>();

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind Cloud Run / nginx the client address arrives in X-Forwarded-For; without this every
  // visitor would share one rate-limit bucket. Set TRUST_PROXY=0 when running without a proxy.
  const trustProxy = Number(process.env.TRUST_PROXY ?? 1);
  app.set('trust proxy', Number.isFinite(trustProxy) ? trustProxy : 1);
  app.use(securityHeaders);

  // Small default body size; only the frame upload endpoint carries base64 JPEG batches.
  const jsonDefault = express.json({ limit: '2mb' });
  const jsonFrames = express.json({ limit: '40mb' });
  app.use((req, res, next) =>
    (req.path === '/api/render/scene-frames' ? jsonFrames : jsonDefault)(req, res, next),
  );

  // Abuse protection: per-client rate limits plus a server-wide cap on concurrent expensive work.
  const aiPerMinute = clampInt(process.env.API_RATE_LIMIT_PER_MIN, 10, 10_000, 90);
  app.use('/api', createRateLimiter({ windowMs: 60_000, max: aiPerMinute * 12 }));
  const aiLimiter = createRateLimiter({ windowMs: 60_000, max: aiPerMinute });
  const aiConcurrency = createConcurrencyLimiter(clampInt(process.env.MAX_CONCURRENT_AI, 1, 64, 16));
  const renderLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 1_200,
    message: 'Too many render requests. Please wait a moment.',
  });
  const renderConcurrency = createConcurrencyLimiter(
    clampInt(process.env.MAX_CONCURRENT_ENCODES, 1, 16, 3),
    'The server is encoding other videos right now. Please retry shortly.',
  );
  for (const route of [
    '/api/storyboard',
    '/api/tts', // also covers /api/tts/batch (Express prefix match)
    '/api/script-writer',
    '/api/ai-art',
    '/api/youtube-kit',
    '/api/diagnostics/test-key',
  ]) {
    app.use(route, aiLimiter);
  }
  for (const route of ['/api/storyboard', '/api/tts', '/api/script-writer', '/api/ai-art', '/api/youtube-kit']) {
    app.use(route, aiConcurrency);
  }
  app.use('/api/render', renderLimiter);
  app.use('/api/render/encode-scene', renderConcurrency);
  app.use('/api/render/finalize', renderConcurrency);
  app.use('/api/celebrity-photos', createRateLimiter({ windowMs: 60_000, max: 240 }));
  app.use('/api/media/image-proxy', createRateLimiter({ windowMs: 60_000, max: 900 }));
  app.use(apiInputGuard);
  startRenderJobSweeper();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  registerDiagnosticsRoutes(app);
  registerPronunciationRoutes(app, {
    pronunciationFile: PRONUNCIATION_FILE,
    loadPronunciationDict,
    onUpdated: (next, mtimeMs) => {
      cachedPronDict = next;
      cachedPronMtime = mtimeMs;
    },
  });
  registerMediaRoutes(app, {
    rootDir: __dirname,
    wikiUserAgent: WIKI_USER_AGENT,
    wikimediaHosts: WIKIMEDIA_HOSTS,
    fetchWikimediaPhotos,
  });
  registerRenderRoutes(app);

  // 1. Storyboard generation from user script (supports short reels AND long 30-min scripts via multi-chapter chunking)
  app.post('/api/storyboard', async (req, res) => {
    recordApiCall('gemini', 1);
    try {
      const {
        script,
        visualMix = 'balanced',
        visualStylePreset = 'auto',
        tonePreset = 'documentary',
        beatSheet = [],
        customStylePrompt = '',
        parsedCues = [],
        excludePhotoUrls = [],
        aspectRatio = '16:9',
        chapterIndex,
        totalChapters: requestedTotalChapters,
      } = req.body as {
        script?: string;
        visualMix?: string;
        visualStylePreset?: string;
        tonePreset?: string;
        beatSheet?: Array<{ act: number; label?: string; title: string; summary: string }>;
        customStylePrompt?: string;
        parsedCues?: string[];
        excludePhotoUrls?: string[];
        aspectRatio?: string;
        chapterIndex?: number;
        totalChapters?: number;
      };

      if (!script || typeof script !== 'string' || script.trim().length < 10) {
        return res.status(400).json({ error: 'Please provide a script with at least 10 characters.' });
      }

      // Defense-in-depth: strip any visual/stage directions even if caller skipped client parser
      const serverParsed = parseUniversalScript(script, { quoteMarkup: false });
      const effectiveScript =
        serverParsed.spokenScript.trim().length >= 10 ? serverParsed.spokenScript : script.trim();
      const mergedParsedCues = Array.from(
        new Set([
          ...(Array.isArray(parsedCues) ? parsedCues : []),
          ...serverParsed.visualCues,
        ].filter((c): c is string => typeof c === 'string' && c.trim().length >= 2)),
      );

      const styleThemeDesc =
        visualStylePreset === 'stickman-explainer'
          ? 'Consistent Minimalist Stick-Figure Explainer aesthetic (crisp editorial sketches, punchy stat cards, clean kinetic beats).'
          : visualStylePreset === '3d-storybook'
            ? 'Consistent Stylized 3D Storybook animation aesthetic (warm volumetric lighting, tactile miniature worlds, expressive characters).'
            : visualStylePreset === 'documentary'
              ? 'Consistent Gritty Cinematic Documentary aesthetic (real archival & Wikimedia photography, analytical stat cards, investigative motion).'
              : visualStylePreset === 'anime'
                ? 'Consistent High-Detail Anime cinematic aesthetic (dramatic cel-shaded atmosphere, bold kinetic motion lines, neon rim highlights).'
                : visualStylePreset === 'noir-editorial'
                  ? 'Consistent High-Contrast Editorial Noir aesthetic (monochrome archival textures, gold/amber spotlights, minimalist stat typography).'
                  : visualStylePreset === 'custom' && customStylePrompt.trim()
                    ? `Enforce this custom visual theme across EVERY scene: "${customStylePrompt.trim()}".`
                    : 'Cohesive high-retention documentary creator visual theme matching the script tone.';

      const pacingRule =
        aspectRatio === '9:16'
          ? 'VERTICAL SHORTS/REELS PACING: Cut fast! Keep scenes tight (1 short sentence or punchy clause per scene, ~8-18 words, ~2.2s to 4.5s per scene) so visual momentum stays rapid.'
          : 'Break the provided script section into a complete sequence of tight, punchy video scenes (about 1 scene per 1-2 sentences, ~12-28 words per scene, 3 to 9 seconds each — create as many scenes as needed to cover 100% of this section without summarizing or skipping ANY line).';

      const activeToneObj =
        STORYBOARD_TONE_PRESETS.find((t) => t.id === tonePreset) || STORYBOARD_TONE_PRESETS[0];
      const beatSheetNote =
        Array.isArray(beatSheet) && beatSheet.length > 0
          ? `\nAPPROVED BEAT-SHEET ARC (align pacing and visual transitions to these approved acts):\n${beatSheet
              .slice(0, 7)
              .map((b) => `- Act ${b.act} (${b.label || 'Beat'}): ${b.title} — ${b.summary}`)
              .join('\n')}`
          : '';
      const cueNote =
        (mergedParsedCues.length > 0
          ? `\nVisual / Stage Directions detected (NEVER include these in "narration" or "subtitleText"; use ONLY to drive brollQuery/storyMotion/stickman): ${mergedParsedCues.slice(0, 60).join(' | ')}`
          : '') +
        `\n${activeToneObj.promptGuidance}` +
        beatSheetNote;

      const mixGuidance =
        visualMix === 'motion-story'
          ? 'Create an animated Moving Visual Storytelling film: ~55% "motion-story" scenes, ~15% "stat-card" bold metric/quote cards, ~20% "cinematic"/"celebrity" real-world photography, and ~10% "split" or "stickman". Never repeat the exact same motion-story template on consecutive scenes!'
          : visualMix === 'cinematic-doc'
            ? 'Create a cinematic documentary look: ~35% "cinematic" wide B-roll scenes, ~25% "motion-story", ~15% "stat-card" milestone/quote overlays, ~15% "celebrity" portraits, and ~10% "split" or "stickman".'
            : visualMix === 'celebrity-heavy'
              ? 'Prioritize "celebrity" and "split" visuals (~45% celebrity/split, ~20% "motion-story", ~15% "stat-card", ~20% "cinematic") whenever real people or historical icons are referenced.'
              : visualMix === 'stickman-heavy'
                ? 'Prioritize expressive "stickman" and "split" visuals (~50% stickman/split, ~25% "motion-story", ~15% "stat-card", ~10% cinematic) for energetic explainer storytelling.'
                : 'Use a balanced hybrid visual engine mix: ~30% "cinematic" / "celebrity" verified photography, ~30% "motion-story" animated visual worlds, ~20% "stat-card" bold metric/quote callout visuals, ~10% "ai-art" conceptual frames, and ~10% "split" or "stickman".';

      const systemInstruction = `You are an elite documentary, YouTube, and moving-visuals film director.
${pacingRule}
Theme Rule: ${styleThemeDesc}${cueNote}
Rules:
1. Preserve the user's complete spoken narrative message, language, AND exact writing alphabet (Romanized Hinglish stays Romanized, Devanagari stays Devanagari, English stays English). NEVER place visual descriptions, camera/shot instructions, B-Roll cues, timestamps, "Visual:", "Scene:", "B-Roll:", "Camera:", "On screen:", EXT./INT., NARRATOR (V.O.), FADE TO BLACK, bracketed [...], parenthetical stage cues, or markdown symbols inside "narration" or "subtitleText" — ONLY pure spoken voiceover words belong there.
2. "subtitleText" MUST match "narration" word-for-word identically.
3. ${mixGuidance}
4. SCENE-TO-VISUAL RELEVANCE IS #1: Set "visualFocus" to:
   - "person" for a specific real person -> set "celebrityName" to their canonical full name. Never invent names.
   - "place-or-object" for a real landmark, stadium, factory, city, tech, or historical artifact -> prefer "cinematic", "ai-art", or "motion-story" with a concrete English subject.
   - "concept-or-data" for statistics, quotes, big numbers, lessons, or turning points -> prefer "stat-card" or "motion-story" (growth-curve, versus-clash, timeline-reel, kinetic-beats).
5. WIKIMEDIA COMMONS B-ROLL DISCIPLINE: Set "brollQuery" to a concrete 2-4 word English Wikimedia entity directly tied to THAT scene (never abstract emotions like "sad man" or "business concept"), plus a simpler 2-word "fallbackBrollQuery" AND an "aiPrompt" (visual scene illustration prompt under the chosen style theme with STRICT instruction: zero text, zero words, zero letters, no watermarks).
6. Set "photoCaption" to a concise editorial nameplate matching what is shown.
7. Pick a fitting "cinematicMood" ("golden-epic", "teal-amber", "noir-drama", "vintage-doc", "neon-tech", or "crimson-tension") and varied "transition" ("crossfade", "zoom-cut", "whip-pan", "film-dissolve", "wipe-reveal").
8. Populate "calloutStat" for numbers, years, quotes, or stat-card scenes (e.g. "1996 · JAMNAGAR", "400M+ USERS", "3X FASTER", or "" when unnecessary). STRICT NUMBER RULE: Every digit, percentage, currency value, or year placed in "calloutStat", "storyMotion.headline", "storyMotion.metricStart", "storyMotion.metricEnd", or "storyMotion.beats" MUST appear verbatim (or as an exact abbreviation like "20.6 billion" -> "$20.6B") in THAT SAME scene's "narration". Never pull numbers from other scenes, never round differently, and never invent figures from memory. If the scene's narration has no number, leave "calloutStat", "metricStart", and "metricEnd" empty ("").
9. Populate "storyMotion" thoughtfully for EVERY scene (setting: stadium, industrial, network, space, ocean, or cityscape; 2-5 word headline; 3 short progressive beats). For "versus-clash" or "growth-curve" templates, "metricStart" and "metricEnd" MUST be two distinct values present in that scene's "narration" — never repeat the same label on both sides.
10. Always fill out the "stickman" object thoughtfully.
11. Pick smooth cameraMotion ("ken-burns", "zoom-in", "zoom-out", "pan-left", "pan-right") — vary directions across scenes — and estimatedDuration (${aspectRatio === '9:16' ? 'words / 2.8, minimum 2.2s' : 'words / 2.6, minimum 2.8s'}).
12. Choose the best overall "suggestedMusicMood" and "suggestedVoiceStyle" for this script.`;

      const storyboardSchema = {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Concise editorial video title (3 to 7 words).',
          },
          suggestedMusicMood: {
            type: Type.STRING,
            enum: [
              'desi-beat',
              'viral-hype',
              'cinematic',
              'lofi',
              'upbeat',
              'documentary',
              'suspense',
              'comedy',
              'ambient',
            ],
          },
          suggestedVoiceStyle: {
            type: Type.STRING,
            description: 'Short TTS vocal style instruction, e.g. "Engaging documentary storyteller with crisp pacing".',
          },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                narration: { type: Type.STRING },
                subtitleText: { type: Type.STRING },
                visualType: {
                  type: Type.STRING,
                  enum: ['motion-story', 'cinematic', 'celebrity', 'stickman', 'split', 'stat-card', 'ai-art'],
                },
                visualFocus: {
                  type: Type.STRING,
                  enum: ['person', 'place-or-object', 'concept-or-data'],
                },
                celebrityName: { type: Type.STRING },
                brollQuery: { type: Type.STRING },
                fallbackBrollQuery: { type: Type.STRING },
                aiPrompt: { type: Type.STRING },
                photoCaption: { type: Type.STRING },
                cameraMotion: {
                  type: Type.STRING,
                  enum: ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'ken-burns', 'static'],
                },
                bgTheme: {
                  type: Type.STRING,
                  enum: ['cinema-noir', 'studio-dark', 'paper-sketch', 'chalkboard', 'editorial-warm', 'blueprint'],
                },
                cinematicMood: {
                  type: Type.STRING,
                  enum: ['golden-epic', 'noir-drama', 'teal-amber', 'vintage-doc', 'neon-tech', 'crimson-tension'],
                },
                calloutStat: { type: Type.STRING },
                transition: {
                  type: Type.STRING,
                  enum: ['crossfade', 'zoom-cut', 'whip-pan', 'film-dissolve', 'wipe-reveal'],
                },
                estimatedDuration: { type: Type.NUMBER },
                storyMotion: {
                  type: Type.OBJECT,
                  properties: {
                    template: {
                      type: Type.STRING,
                      enum: [
                        'parallax-diorama',
                        'journey-map',
                        'growth-curve',
                        'timeline-reel',
                        'kinetic-beats',
                        'versus-clash',
                        'photo-collage-drift',
                        'spotlight-reveal',
                      ],
                    },
                    setting: {
                      type: Type.STRING,
                      enum: ['cityscape', 'industrial', 'stadium', 'space', 'network', 'ocean'],
                    },
                    headline: { type: Type.STRING },
                    beats: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    metricStart: { type: Type.STRING },
                    metricEnd: { type: Type.STRING },
                    routeFrom: { type: Type.STRING },
                    routeTo: { type: Type.STRING },
                    intensity: {
                      type: Type.STRING,
                      enum: ['subtle', 'dynamic', 'epic'],
                    },
                  },
                  required: ['template', 'headline', 'beats', 'intensity'],
                },
                stickman: {
                  type: Type.OBJECT,
                  properties: {
                    action: {
                      type: Type.STRING,
                      enum: [
                        'explaining',
                        'walking',
                        'running',
                        'celebrating',
                        'thinking',
                        'pointing',
                        'shocked',
                        'working',
                        'presenting',
                        'duel',
                      ],
                    },
                    prop: {
                      type: Type.STRING,
                      enum: [
                        'none',
                        'lightbulb',
                        'chart',
                        'trophy',
                        'megaphone',
                        'laptop',
                        'money',
                        'rocket',
                        'heart',
                        'question',
                      ],
                    },
                    speechBubble: { type: Type.STRING },
                    secondCharacter: { type: Type.BOOLEAN },
                    mood: {
                      type: Type.STRING,
                      enum: ['happy', 'serious', 'excited', 'confused', 'determined'],
                    },
                    label: { type: Type.STRING },
                  },
                  required: ['action', 'prop', 'speechBubble', 'secondCharacter', 'mood', 'label'],
                },
              },
              required: [
                'narration',
                'subtitleText',
                'visualType',
                'celebrityName',
                'brollQuery',
                'photoCaption',
                'cameraMotion',
                'bgTheme',
                'cinematicMood',
                'calloutStat',
                'transition',
                'estimatedDuration',
                'storyMotion',
                'stickman',
              ],
            },
          },
        },
        required: ['title', 'suggestedMusicMood', 'suggestedVoiceStyle', 'scenes'],
      };

      type ParsedChapter = {
        title: string;
        suggestedMusicMood: string;
        suggestedVoiceStyle: string;
        scenes: Array<{
          narration: string;
          subtitleText: string;
          visualType: 'motion-story' | 'cinematic' | 'celebrity' | 'stickman' | 'split' | 'stat-card' | 'ai-art';
          visualFocus?: 'person' | 'place-or-object' | 'concept-or-data';
          celebrityName: string;
          brollQuery: string;
          fallbackBrollQuery?: string;
          aiPrompt?: string;
          photoCaption: string;
          cameraMotion: string;
          bgTheme: string;
          cinematicMood: string;
          calloutStat: string;
          transition: string;
          estimatedDuration: number;
          storyMotion?: {
            template: string;
            setting: string;
            headline: string;
            beats: string[];
            metricStart: string;
            metricEnd: string;
            routeFrom: string;
            routeTo: string;
            intensity: string;
          };
          stickman: {
            action: string;
            prop: string;
            speechBubble: string;
            secondCharacter: boolean;
            mood: string;
            label: string;
          };
        }>;
      };

      const generateChapterStoryboard = async (
        chapterText: string,
        chapterIdx: number,
        totalChapters: number,
        allowSplitFallback = true,
      ): Promise<ParsedChapter> => {
        const chapterHeader =
          totalChapters > 1
            ? `Part ${chapterIdx + 1} of ${totalChapters} (cover EVERY line in this section without skipping):\n`
            : '';
        const promptContents = `Aspect Ratio: ${aspectRatio}\nVisual Preference: ${visualMix}\n\n${chapterHeader}Script:\n${chapterText}`;

        // For long multi-chapter scripts (4+ parts), prioritize high-throughput gemini-3.5-flash-lite
        // to stay comfortably inside free-tier RPM limits, falling back to gemini-4-hydrogen.
        // For shorter scripts (1-3 parts), start with gemini-4-hydrogen and fail over immediately on 429/503.
        const preferredOrder: Array<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'> =
          totalChapters >= 4
            ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
            : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

        let parsedChapter: ParsedChapter | null = null;
        let lastStoryboardErr: unknown = null;
        let lastErrWasJson = false;
        let lastErrWasOverload = false;

        const tryModelOnce = async (
          model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite',
        ): Promise<ParsedChapter | null> => {
          try {
            const response = await getAi().models.generateContent({
              model,
              contents: promptContents,
              config: {
                systemInstruction,
                ...(model === 'gemini-4-hydrogen'
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: 'application/json',
                responseSchema: storyboardSchema,
              },
            });
            const rawText = (response.text ?? '').trim();
            if (!rawText) {
              throw new SyntaxError('Empty storyboard JSON response.');
            }
            const parsed = parseStoryboardJson<ParsedChapter>(rawText);
            if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
              throw new SyntaxError('Storyboard JSON contained no scenes.');
            }
            storyboardModelCooldownUntil.delete(model);
            return parsed;
          } catch (err) {
            lastStoryboardErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            const isQuota429 = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
            const isOverloaded503 =
              msg.includes('503') ||
              msg.includes('500') ||
              msg.includes('UNAVAILABLE') ||
              msg.toLowerCase().includes('high demand') ||
              msg.toLowerCase().includes('overloaded');
            const isJsonErr =
              err instanceof SyntaxError ||
              msg.toLowerCase().includes('json') ||
              msg.toLowerCase().includes('unexpected token') ||
              msg.toLowerCase().includes('unexpected end');
            lastErrWasJson = isJsonErr;
            lastErrWasOverload = isOverloaded503;

            if (isQuota429) {
              const retrySec = parseRetryDelaySeconds(msg);
              const isDaily =
                msg.includes('PerDay') ||
                msg.toLowerCase().includes('per day') ||
                (retrySec !== undefined && retrySec > 300);
              const cooldownMs = isDaily
                ? 5 * 60 * 1000
                : Math.min(Math.max((retrySec ?? 35) * 1000, 20_000), 90_000);
              storyboardModelCooldownUntil.set(model, {
                until: Date.now() + cooldownMs,
                reason: 'quota',
              });
              console.log(
                `Storyboard model ${model} rate-limited on part ${chapterIdx + 1}/${totalChapters}; cooling down ${Math.round(cooldownMs / 1000)}s and switching model.`,
              );
              return null;
            }

            if (isOverloaded503) {
              // Brief 4s preference cooldown so we immediately try the other model without locking out fast recovery
              storyboardModelCooldownUntil.set(model, {
                until: Date.now() + 4_000,
                reason: 'overload',
              });
              console.log(
                `Storyboard model ${model} experiencing temporary 503 spike on part ${chapterIdx + 1}/${totalChapters}; switching model.`,
              );
              return null;
            }

            if (isJsonErr) {
              console.log(
                `Storyboard model ${model} returned malformed JSON on part ${chapterIdx + 1}/${totalChapters}; retrying.`,
              );
              return null;
            }

            throw err;
          }
        };

        const isQuotaLocked = (model: string, at: number): boolean => {
          const entry = storyboardModelCooldownUntil.get(model);
          return Boolean(entry && entry.reason === 'quota' && entry.until > at);
        };

        const isAnyCooldown = (model: string, at: number): boolean => {
          const entry = storyboardModelCooldownUntil.get(model);
          return Boolean(entry && entry.until > at);
        };

        // Pass 1: try any model not currently in cooldown
        const now = Date.now();
        const readyModels = preferredOrder.filter((m) => !isAnyCooldown(m, now));
        // If all models only had brief 503 overload flags (not 429 quota), still try flash-lite first
        const initialModels =
          readyModels.length > 0
            ? readyModels
            : preferredOrder.filter((m) => !isQuotaLocked(m, now));

        for (const model of initialModels) {
          parsedChapter = await tryModelOnce(model);
          if (parsedChapter) break;
          if (lastErrWasJson) {
            await new Promise((r) => setTimeout(r, 400));
            parsedChapter = await tryModelOnce(model);
            if (parsedChapter) break;
          }
        }

        // Pass 2: multi-round exponential backoff for transient 503 high-demand spikes across ALL non-quota-locked models
        if (!parsedChapter && !lastErrWasJson) {
          const overloadBackoffsMs = [1800, 3500, 6000];
          const recoveryOrder: Array<'gemini-3.5-flash-lite' | 'gemini-4-hydrogen'> = [
            'gemini-3.5-flash-lite',
            'gemini-4-hydrogen',
          ];

          for (const waitMs of overloadBackoffsMs) {
            const checkNow = Date.now();
            const nonQuotaModels = recoveryOrder.filter((m) => !isQuotaLocked(m, checkNow));
            if (nonQuotaModels.length === 0) break;

            console.log(
              `Transient Gemini demand spike on part ${chapterIdx + 1}/${totalChapters}; backing off ${(waitMs / 1000).toFixed(1)}s before retrying...`,
            );
            await new Promise((r) => setTimeout(r, waitMs));

            for (const model of nonQuotaModels) {
              if (isQuotaLocked(model, Date.now())) continue;
              parsedChapter = await tryModelOnce(model);
              if (parsedChapter) break;
            }
            if (parsedChapter) break;
          }
        }

        // Pass 3: if all models were in short minute-level 429 quota cooldown (<= 30s), wait once and recover
        if (!parsedChapter && !lastErrWasJson && !lastErrWasOverload) {
          const sortedByCooldown = [...preferredOrder].sort(
            (a, b) =>
              (storyboardModelCooldownUntil.get(a)?.until ?? 0) -
              (storyboardModelCooldownUntil.get(b)?.until ?? 0),
          );
          const soonestModel = sortedByCooldown[0];
          const remainingMs = Math.max(
            0,
            (storyboardModelCooldownUntil.get(soonestModel)?.until ?? 0) - Date.now(),
          );
          if (remainingMs <= 30_000) {
            const waitMs = Math.min(Math.max(remainingMs, 2500), 15_000);
            console.log(
              `Waiting ${Math.round(waitMs / 1000)}s before retrying storyboard part ${chapterIdx + 1}/${totalChapters} on ${soonestModel}...`,
            );
            await new Promise((r) => setTimeout(r, waitMs));
            parsedChapter = await tryModelOnce(soonestModel);
          }
        }

        if (parsedChapter) {
          return parsedChapter;
        }

        // Only split a large chapter in half if the failure was malformed/truncated JSON — NEVER on 429/503 quota errors!
        const chapterWordCount = chapterText.trim().split(/\s+/).filter(Boolean).length;
        if (allowSplitFallback && lastErrWasJson && chapterWordCount >= 120) {
          const subChapters = splitScriptIntoChapters(
            chapterText,
            Math.max(80, Math.ceil(chapterWordCount / 2)),
          );
          if (subChapters.length > 1) {
            console.log(
              `Splitting chapter ${chapterIdx + 1}/${totalChapters} into ${subChapters.length} smaller chunks after JSON parse retry.`,
            );
            const subResults: ParsedChapter[] = [];
            for (let s = 0; s < subChapters.length; s++) {
              subResults.push(
                await generateChapterStoryboard(subChapters[s], s, subChapters.length, false),
              );
            }
            return {
              title: subResults[0]?.title || 'Untitled Video',
              suggestedMusicMood: subResults[0]?.suggestedMusicMood || 'desi-beat',
              suggestedVoiceStyle:
                subResults[0]?.suggestedVoiceStyle || 'Clear, engaging documentary storyteller',
              scenes: subResults.flatMap((r) => r.scenes ?? []),
            };
          }
        }

        if (lastStoryboardErr) throw lastStoryboardErr;
        throw new Error('Gemini returned an empty storyboard response.');
      };

      // Use ~440-word chapters if a caller sends an unchunked long script; client waves send ~320-word chapters
      // so each HTTP call finishes well inside proxy timeouts.
      const chapters = splitScriptIntoChapters(effectiveScript, 440);
      const effectiveTotalChapters =
        chapters.length === 1 &&
        typeof requestedTotalChapters === 'number' &&
        requestedTotalChapters > 1
          ? requestedTotalChapters
          : chapters.length;
      const baseChapterOffset =
        chapters.length === 1 && typeof chapterIndex === 'number' && chapterIndex >= 0
          ? chapterIndex
          : 0;
      const chapterResults: ParsedChapter[] = new Array(chapters.length);

      // Process chapters sequentially with a short breather between multi-chapter calls to avoid RPM 429 bursts
      for (let i = 0; i < chapters.length; i++) {
        if (i > 0) {
          await new Promise((r) => setTimeout(r, 650));
        }
        chapterResults[i] = await generateChapterStoryboard(
          chapters[i],
          baseChapterOffset + i,
          effectiveTotalChapters,
        );
      }

      const firstChapter = chapterResults[0];
      const rawMergedScenes = chapterResults.flatMap((ch) => ch.scenes ?? []);
      const mergedScenes = rawMergedScenes
        .map((sc) => {
          const cleanNarr = sanitizeSpokenLine(sc.narration || '');
          const cleanSub = sanitizeSpokenLine(sc.subtitleText || '');
          const finalSpoken = cleanNarr || cleanSub;
          if (!finalSpoken) return null;
          // Force subtitleText word-for-word equal to spoken narration so captions never diverge from TTS audio
          return {
            ...sc,
            narration: finalSpoken,
            subtitleText: finalSpoken,
          };
        })
        .filter((sc): sc is NonNullable<typeof sc> => Boolean(sc));

      if (mergedScenes.length === 0) {
        return res.status(400).json({
          error: 'Only visual stage directions were found — please add spoken narration lines.',
        });
      }

      // Fetch real Wikimedia celebrity portraits AND relevance-verified documentary B-roll photos
      const uniqueCelebs = Array.from(
        new Set(
          mergedScenes
            .map((s) => (s.celebrityName || '').trim())
            .filter((name) => name.length > 1),
        ),
      );

      // Entity Co-Reference Resolver: resolve pronouns ("he", "the company") in brollQuery back to the active named entity
      let runningEntity = '';
      for (const s of mergedScenes) {
        if (s.celebrityName && s.celebrityName.trim().length > 1) {
          runningEntity = s.celebrityName.trim();
        }
        const resolved = resolveEntityCoreferenceInQuery(s.brollQuery || '', s.narration || '', runningEntity);
        if (resolved.resolvedQuery) {
          s.brollQuery = resolved.resolvedQuery;
        }
        runningEntity = resolved.nextEntity || runningEntity;
      }

      // Automatic B-Roll Query Expansion: 2-3 ranked fallback queries (specific -> broad -> metaphorical)
      const brollPairMap = new Map<string, { primary: string; queries: string[] }>();
      for (const s of mergedScenes) {
        const primary = (s.brollQuery || '').trim();
        const fallback = (s.fallbackBrollQuery || '').trim();
        if (primary.length > 2 && !brollPairMap.has(primary.toLowerCase())) {
          const expanded = expandBrollQueries(primary, fallback, s.narration || '');
          brollPairMap.set(primary.toLowerCase(), { primary, queries: expanded });
        }
      }
      const uniqueBrollPairs = Array.from(brollPairMap.values());

      const celebPhotoMap = new Map<string, PhotoCandidate[]>();
      const brollPhotoMap = new Map<string, PhotoCandidate[]>();

      // Fetch portraits in gentle batches of 3 to avoid Wikimedia CirrusSearch busy errors
      for (let i = 0; i < uniqueCelebs.length; i += 3) {
        if (i > 0) await new Promise((r) => setTimeout(r, 150));
        const celebSlice = uniqueCelebs.slice(i, i + 3);
        await Promise.all(
          celebSlice.map(async (name) => {
            const photos = await fetchWikimediaPhotos(name, 8, 'portrait');
            celebPhotoMap.set(name.toLowerCase(), photos);
          }),
        );
      }

      // Fetch cinematic documentary B-roll photography in gentle batches of 3 with smart fallback chaining
      for (let i = 0; i < uniqueBrollPairs.length; i += 3) {
        if (i > 0) await new Promise((r) => setTimeout(r, 150));
        const brollSlice = uniqueBrollPairs.slice(i, i + 3);
        await Promise.all(
          brollSlice.map(async ({ primary, queries }) => {
            let photos = await fetchWikimediaPhotos(primary, 6, 'broll');
            const seen = new Set(photos.map((p) => p.url));

            // Chain through expanded fallback queries (broad -> metaphorical) if < 2 matches
            for (const q of queries.slice(1)) {
              if (photos.length >= 2) break;
              const fbPhotos = await fetchWikimediaPhotos(q, 6, 'broll');
              for (const p of fbPhotos) {
                if (!seen.has(p.url)) {
                  seen.add(p.url);
                  photos.push(p);
                }
              }
            }

            brollPhotoMap.set(primary.toLowerCase(), photos.slice(0, 6));
          }),
        );
      }

      // Assign distinct high-relevance photo variants (preferring never-before-used URLs across chapters)
      const pickDistinct = createDistinctPicker<PhotoCandidate>(
        Array.isArray(excludePhotoUrls)
          ? excludePhotoUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
          : [],
      );

      const mergeUniquePhotos = (
        first: PhotoCandidate[],
        second: PhotoCandidate[],
        maxTotal = 6,
      ): PhotoCandidate[] => {
        const out: PhotoCandidate[] = [];
        const seen = new Set<string>();
        for (const p of [...first, ...second]) {
          if (!seen.has(p.url)) {
            seen.add(p.url);
            out.push(p);
            if (out.length >= maxTotal) break;
          }
        }
        return out;
      };

      const isLandscape = (p: PhotoCandidate) => p.width / Math.max(1, p.height) >= 1.3;
      const landscapeOnly = (list: PhotoCandidate[]) => list.filter(isLandscape);

      const extractNumericTokens = (text: string): Set<string> => {
        const matches = (text || '').match(/\d[\d,]*(?:\.\d+)?/g) || [];
        return new Set(matches.map((m) => m.replace(/,/g, '')));
      };

      const numbersMatchNarration = (displayText: string, narrationNums: Set<string>): boolean => {
        const displayNums = extractNumericTokens(displayText);
        if (displayNums.size === 0) return true;
        for (const n of displayNums) {
          if (!narrationNums.has(n)) return false;
        }
        return true;
      };

      const enrichedScenes = mergedScenes.map((scene) => {
        const celebKey = (scene.celebrityName || '').trim().toLowerCase();
        const brollKey = (scene.brollQuery || '').trim().toLowerCase();
        const celebCandidates = celebKey ? celebPhotoMap.get(celebKey) ?? [] : [];
        const landscapeCelebs = landscapeOnly(celebCandidates);
        const brollCandidates = brollKey ? brollPhotoMap.get(brollKey) ?? [] : [];
        const focus = scene.visualFocus;
        const motionTemplate = scene.storyMotion?.template;

        let resolvedVisualType = scene.visualType;
        let resolvedCaption = scene.photoCaption || '';
        let candidates: PhotoCandidate[] = [];
        let chosen: PhotoCandidate | undefined;

        if (resolvedVisualType === 'stat-card') {
          candidates = mergeUniquePhotos(brollCandidates, landscapeCelebs, 6);
          chosen = candidates[0];
        } else if (resolvedVisualType === 'ai-art') {
          candidates = mergeUniquePhotos(brollCandidates, celebCandidates, 6);
          chosen = pickDistinct(`ai-fb::${brollKey || celebKey}`, candidates);
        } else if (resolvedVisualType === 'motion-story') {
          if (
            (focus === 'person' || motionTemplate === 'spotlight-reveal') &&
            celebCandidates.length > 0
          ) {
            // Spotlight or person-focused motion stories anchor on the real person, backed by contextual B-roll
            candidates = mergeUniquePhotos(celebCandidates, brollCandidates, 6);
            chosen = pickDistinct(`motion-person::${celebKey}`, celebCandidates);
          } else if (motionTemplate === 'photo-collage-drift' && celebCandidates.length > 0 && brollCandidates.length > 0) {
            // Documentary collage mixes the real setting + real person seamlessly
            candidates = mergeUniquePhotos(
              [brollCandidates[0], celebCandidates[0], ...brollCandidates.slice(1)],
              celebCandidates.slice(1),
              6,
            );
            chosen = pickDistinct(`motion-collage::${brollKey || celebKey}`, candidates);
          } else {
            candidates = mergeUniquePhotos(brollCandidates, landscapeCelebs, 6);
            chosen = pickDistinct(`motion::${brollKey || celebKey}`, candidates);
          }
        } else if (resolvedVisualType === 'cinematic') {
          if (brollCandidates.length > 0) {
            candidates = mergeUniquePhotos(brollCandidates, landscapeCelebs, 6);
            chosen = pickDistinct(`broll::${brollKey}`, brollCandidates);
          } else if (focus === 'person' && celebCandidates.length > 0) {
            resolvedVisualType = 'celebrity';
            candidates = celebCandidates;
            chosen = pickDistinct(`celeb::${celebKey}`, celebCandidates);
          } else {
            // Avoid blank or off-topic cinematic frames when no verified Wikimedia B-roll exists:
            // upgrade cleanly to animated Moving Story using the scene's headline, beats, and domain diorama!
            resolvedVisualType = 'motion-story';
            candidates = celebCandidates;
            chosen = celebCandidates[0];
          }
        } else if (resolvedVisualType === 'celebrity' || resolvedVisualType === 'split') {
          if (celebCandidates.length > 0) {
            candidates = mergeUniquePhotos(celebCandidates, brollCandidates, 6);
            chosen = pickDistinct(`celeb::${celebKey}`, celebCandidates);
          } else if (brollCandidates.length > 0) {
            // Upgrade to verified cinematic B-roll instead of dropping to plain stickman
            candidates = brollCandidates;
            chosen = pickDistinct(`broll::${brollKey}`, brollCandidates);
            if (resolvedVisualType === 'celebrity') {
              resolvedVisualType = 'cinematic';
              if (
                resolvedCaption.trim().toLowerCase() === celebKey &&
                scene.brollQuery
              ) {
                resolvedCaption = scene.brollQuery;
              }
            }
          } else {
            resolvedVisualType = 'motion-story';
          }
        } else {
          // Even for stickman scenes, attach verified candidates so user can 1-click flip to Cinematic or Moving Story
          candidates = mergeUniquePhotos(brollCandidates, celebCandidates, 6);
          chosen = candidates[0];
        }

        const words = (scene.narration || '').trim().split(/\s+/).filter(Boolean).length;
        const minSceneSec = aspectRatio === '9:16' ? 2.1 : 2.5;
        const defaultWps = aspectRatio === '9:16' ? 2.85 : 2.6;
        const safeDuration = Math.max(minSceneSec, Math.min(25, Number(scene.estimatedDuration) || words / defaultWps));
        const narrationNums = extractNumericTokens(scene.narration || '');
        const sceneWarnings: string[] = [];

        const safeCalloutStat = numbersMatchNarration(scene.calloutStat || '', narrationNums)
          ? (scene.calloutStat || '')
          : '';
        if (scene.calloutStat && !safeCalloutStat) {
          sceneWarnings.push('Mismatched on-screen number stripped from callout');
        }

        let safeMetricStart = numbersMatchNarration(scene.storyMotion?.metricStart || '', narrationNums)
          ? (scene.storyMotion?.metricStart || '')
          : '';
        let safeMetricEnd = numbersMatchNarration(scene.storyMotion?.metricEnd || '', narrationNums)
          ? (scene.storyMotion?.metricEnd || '')
          : '';
        if ((scene.storyMotion?.metricStart && !safeMetricStart) || (scene.storyMotion?.metricEnd && !safeMetricEnd)) {
          sceneWarnings.push('Mismatched chart metric stripped');
        }

        if (
          safeMetricStart &&
          safeMetricEnd &&
          safeMetricStart.trim().toLowerCase() === safeMetricEnd.trim().toLowerCase()
        ) {
          safeMetricEnd = '';
          sceneWarnings.push('Duplicate comparison metric cleared');
        }
        if (!chosen?.proxyUrl && (scene.visualType === 'cinematic' || scene.visualType === 'celebrity')) {
          sceneWarnings.push('No verified photo found — using motion fallback');
        }

        const rawHeadline = scene.storyMotion?.headline || resolvedCaption || safeCalloutStat || '';
        const safeHeadline = numbersMatchNarration(rawHeadline, narrationNums)
          ? rawHeadline
          : resolvedCaption || '';

        const safeBeats = Array.isArray(scene.storyMotion?.beats)
          ? scene.storyMotion.beats
              .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
              .filter((b) => numbersMatchNarration(b, narrationNums))
              .slice(0, 4)
          : [];

        const normalizedStoryMotion = scene.storyMotion
          ? {
              template:
                scene.storyMotion.template === 'versus-clash' && (!safeMetricStart || !safeMetricEnd)
                  ? 'kinetic-beats'
                  : scene.storyMotion.template || 'parallax-diorama',
              setting: scene.storyMotion.setting || 'cityscape',
              headline: safeHeadline,
              beats: safeBeats,
              metricStart: safeMetricStart,
              metricEnd: safeMetricEnd,
              routeFrom: scene.storyMotion.routeFrom ?? '',
              routeTo: scene.storyMotion.routeTo ?? '',
              intensity: scene.storyMotion.intensity || 'dynamic',
            }
          : undefined;

        return {
          ...scene,
          calloutStat: safeCalloutStat,
          warnings: sceneWarnings.length > 0 ? sceneWarnings : undefined,
          photoCaption: resolvedCaption,
          visualType: resolvedVisualType,
          estimatedDuration: Number(safeDuration.toFixed(1)),
          storyMotion: normalizedStoryMotion,
          selectedPhotoUrl: chosen?.proxyUrl ?? '',
          imageSource: chosen?.proxyUrl ? 'wikimedia' : undefined,
          photoCandidates: candidates,
        };
      });

      const maxSecondsForVisualType = (vt: string): number => {
        if (vt === 'stat-card') return 6.5;
        if (vt === 'motion-story') return 12;
        return 9;
      };

      const pacedScenes: typeof enrichedScenes = [];
      let elapsedSec = 0;
      for (const rawScene of enrichedScenes) {
        const inHookWindow = elapsedSec < 45;
        // Hook Mode: avoid plain stat-card boxes in the first 45 seconds
        const scene =
          inHookWindow && rawScene.visualType === 'stat-card'
            ? { ...rawScene, visualType: rawScene.selectedPhotoUrl ? ('cinematic' as const) : ('stickman' as const) }
            : rawScene;
        const limitSec = inHookWindow ? 4.5 : maxSecondsForVisualType(scene.visualType);
        const sentences = splitSentences(scene.narration || '');
        if (scene.estimatedDuration > limitSec && sentences.length >= 2) {
          const totalWords = sentences.reduce((s, sent) => s + sent.split(/\s+/).filter(Boolean).length, 0);
          let accWords = 0;
          let splitIdx = 1;
          for (let si = 0; si < sentences.length - 1; si++) {
            accWords += sentences[si].split(/\s+/).filter(Boolean).length;
            splitIdx = si + 1;
            if (accWords >= totalWords / 2) break;
          }
          const firstText = sentences.slice(0, splitIdx).join(' ').trim();
          const secondText = sentences.slice(splitIdx).join(' ').trim();
          if (firstText && secondText) {
            const w1 = firstText.split(/\s+/).filter(Boolean).length;
            const w2 = secondText.split(/\s+/).filter(Boolean).length;
            const wps = aspectRatio === '9:16' ? 2.85 : 2.6;
            const d1 = Number(Math.max(2.5, w1 / wps).toFixed(1));
            const d2 = Number(Math.max(2.5, w2 / wps).toFixed(1));
            const altVisualType =
              scene.visualType === 'stat-card' || scene.visualType === 'motion-story'
                ? scene.selectedPhotoUrl
                  ? 'cinematic'
                  : 'stickman'
                : 'motion-story';

            pacedScenes.push({
              ...scene,
              narration: firstText,
              subtitleText: firstText,
              estimatedDuration: d1,
            });
            pacedScenes.push({
              ...scene,
              narration: secondText,
              subtitleText: secondText,
              visualType: altVisualType,
              estimatedDuration: d2,
            });
            elapsedSec += d1 + d2;
            continue;
          }
        }
        pacedScenes.push(scene);
        elapsedSec += scene.estimatedDuration;
      }

      const diversifiedScenes = pacedScenes.map((scene, i, arr) => {
        if (i < 2) return scene;
        const keyOf = (s: typeof scene) => `${s.visualType}:${s.storyMotion?.template ?? ''}`;
        const currentKey = keyOf(scene);
        const prev1 = keyOf(arr[i - 1]);
        const prev2 = keyOf(arr[i - 2]);

        if (currentKey === prev1 && currentKey === prev2) {
          if (scene.visualType === 'stat-card' || scene.visualType === 'motion-story') {
            return {
              ...scene,
              visualType: scene.selectedPhotoUrl ? 'cinematic' : 'stickman',
            };
          }
          if (scene.visualType === 'cinematic') {
            return {
              ...scene,
              visualType: 'motion-story',
              storyMotion: {
                template: 'photo-collage-drift',
                setting: scene.storyMotion?.setting || 'cityscape',
                headline: scene.storyMotion?.headline || scene.photoCaption || '',
                beats: scene.storyMotion?.beats || [],
                metricStart: scene.storyMotion?.metricStart ?? '',
                metricEnd: scene.storyMotion?.metricEnd ?? '',
                routeFrom: scene.storyMotion?.routeFrom ?? '',
                routeTo: scene.storyMotion?.routeTo ?? '',
                intensity: 'dynamic',
              },
            };
          }
        }
        return scene;
      });

      res.json({
        title: firstChapter?.title || 'Untitled Video',
        suggestedMusicMood: firstChapter?.suggestedMusicMood || 'desi-beat',
        suggestedVoiceStyle:
          firstChapter?.suggestedVoiceStyle || 'Clear, engaging documentary storyteller',
        scenes: diversifiedScenes,
        chaptersProcessed: chapters.length,
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'storyboard');
      if (formatted.status === 503 || formatted.status === 429) {
        console.log(`Storyboard transient status ${formatted.status}:`, formatted.message);
      } else {
        console.error('Storyboard generation error:', formatted.message);
      }
      res.status(formatted.status).json({
        error: formatted.message,
        retryAfterSeconds: formatted.retryAfterSeconds,
        quotaType: formatted.quotaType,
      });
    }
  });

  // 4. Gemini 3.8 TTS Voiceover Generation (single scene)
  app.post('/api/tts', async (req, res) => {
    recordApiCall('gemini', 1);
    try {
      const {
        text,
        voiceName = 'Kore',
        style = 'Clear, engaging documentary storyteller with crisp pacing',
        trimDeadAir = true,
      } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
        trimDeadAir?: boolean;
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'Narration text is required for voiceover generation.' });
      }

      const cleanSpoken = normalizeTextForTts(sanitizeSpokenLine(text) || text.trim());
      let result = await synthesizeSpeechWav({ text: cleanSpoken, voiceName, style, trimDeadAir });
      if (isDurationSuspicious(cleanSpoken, result.durationSec)) {
        console.warn(`Suspicious TTS duration (${result.durationSec}s) for single scene; retrying once.`);
        try {
          const retry = await synthesizeSpeechWav({
            text: cleanSpoken,
            voiceName,
            style,
            trimDeadAir,
            bypassCache: true,
          });
          if (!isDurationSuspicious(cleanSpoken, retry.durationSec)) {
            result = retry;
          }
        } catch (retryErr) {
          console.warn('Single-scene TTS glitch retry failed, keeping original:', retryErr);
        }
      }
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (formatted.status === 429) {
        console.warn('TTS quota limit:', formatted.message);
      } else {
        console.error('TTS generation error:', err);
      }
      // Opt-in local voice (Kokoro / Piper / macOS say) when the cloud voice is unavailable.
      if ((req.body as { allowOfflineTts?: boolean })?.allowOfflineTts === true && isOfflineFallbackStatus(formatted.status) && offlineTtsAvailable()) {
        try {
          const body = req.body as { text?: string };
          const clip = await synthesizeOfflineClip({ text: normalizeTextForTts(sanitizeSpokenLine(body.text || '') || (body.text || '').trim()) });
          console.warn(`Cloud TTS unavailable (${formatted.status}); used local engine ${clip.engine}.`);
          return res.json({ ...clip, offlineEngine: clip.engine });
        } catch (offlineErr) {
          console.warn('Offline TTS fallback failed:', offlineErr instanceof Error ? offlineErr.message : offlineErr);
        }
      }
      res.status(formatted.status).json({
        error: formatted.message,
        retryAfterSeconds: formatted.retryAfterSeconds,
        quotaType: formatted.quotaType,
      });
    }
  });

  // 5. Per-scene synchronized voiceover batch generation (exact scene boundaries -> zero subtitle drift)
  app.post('/api/tts/batch', async (req, res) => {
    recordApiCall('gemini', 1);
    try {
      const {
        segments,
        voiceName = 'Puck',
        style = 'Clear, engaging documentary storyteller with crisp pacing',
        trimDeadAir = true,
      } = req.body as {
        segments?: string[];
        voiceName?: string;
        style?: string;
        trimDeadAir?: boolean;
      };

      if (!Array.isArray(segments) || segments.length === 0) {
        return res.status(400).json({ error: 'At least one scene narration segment is required.' });
      }

      const cleaned = segments.map((s) => (typeof s === 'string' ? s.trim() : ''));
      const sanitizedSegments = cleaned.map((seg) => normalizeTextForTts(sanitizeSpokenLine(seg) || seg));
      if (sanitizedSegments.every((s) => !s)) {
        return res.status(400).json({ error: 'Narration segments cannot be empty.' });
      }

      // Primary path: single-session multi-turn per-scene synthesis via gemini-4-live
      // Gives 100% exact per-scene WAV clips (zero inter-scene slicing drift) + authentic en-IN voices!
      const liveCooldown = modelCooldownUntil.get('gemini-4-live');
      if (!liveCooldown || liveCooldown.until <= Date.now()) {
        try {
          const sceneClips = await synthesizeScenesIndividuallyViaLiveApi({
            segments: sanitizedSegments,
            voiceName,
            style,
            trimDeadAir,
          });
          for (let ci = 0; ci < sceneClips.length; ci++) {
            const clip = sceneClips[ci];
            const segText = sanitizedSegments[clip.sceneIndex] || '';
            if (isDurationSuspicious(segText, clip.durationSec)) {
              console.warn(
                `Suspicious batch TTS duration (${clip.durationSec}s) on scene ${clip.sceneIndex}; retrying once.`,
              );
              try {
                const retry = await synthesizeSpeechWav({
                  text: segText,
                  voiceName,
                  style,
                  trimDeadAir,
                  bypassCache: true,
                });
                if (!isDurationSuspicious(segText, retry.durationSec)) {
                  sceneClips[ci] = {
                    ...clip,
                    audioBase64: retry.audioBase64,
                    mimeType: retry.mimeType,
                    durationSec: retry.durationSec,
                    transcriptChunks: retry.transcriptChunks,
                  };
                }
              } catch (retryErr) {
                console.warn(`Batch TTS retry failed for scene ${clip.sceneIndex}:`, retryErr);
              }
            }
          }
          const totalDurationSec = Number(
            sceneClips.reduce((sum, c) => sum + c.durationSec, 0).toFixed(2),
          );
          return res.json({
            sceneClips,
            totalDurationSec,
            mimeType: 'audio/wav',
          });
        } catch (liveErr) {
          const liveMsg = liveErr instanceof Error ? liveErr.message : String(liveErr);
          console.warn('Per-scene gemini-4-live batch failed, falling back to per-scene standard TTS:', liveMsg);
          if (liveMsg.includes('429') || liveMsg.includes('RESOURCE_EXHAUSTED')) {
            modelCooldownUntil.set('gemini-4-live', {
              until: Date.now() + 60 * 1000,
              lastErr: liveErr,
            });
          }
        }
      }

      // Fallback path: synthesize EVERY scene individually with standard TTS so scene boundaries
      // and subtitle timings stay 100% locked (zero heuristic multi-scene audio slicing drift).
      const fallbackClips: Array<{
        sceneIndex: number;
        audioBase64: string;
        mimeType: string;
        durationSec: number;
        transcriptChunks?: TranscriptChunkServer[];
      }> = [];

      const nonEmptyIndices = sanitizedSegments
        .map((seg, idx) => (seg.trim().length > 0 ? idx : -1))
        .filter((idx) => idx >= 0);

      for (let i = 0; i < nonEmptyIndices.length; i += 2) {
        const pair = nonEmptyIndices.slice(i, i + 2);
        const pairResults = await Promise.all(
          pair.map(async (sceneIdx) => {
            const wav = await synthesizeSpeechWav({
              text: sanitizedSegments[sceneIdx],
              voiceName,
              style,
              trimDeadAir,
            });
            return {
              sceneIndex: sceneIdx,
              audioBase64: wav.audioBase64,
              mimeType: wav.mimeType,
              durationSec: wav.durationSec,
              transcriptChunks: wav.transcriptChunks,
            };
          }),
        );
        fallbackClips.push(...pairResults);
      }

      fallbackClips.sort((a, b) => a.sceneIndex - b.sceneIndex);
      const totalDurationSec = Number(
        fallbackClips.reduce((sum, c) => sum + c.durationSec, 0).toFixed(2),
      );

      res.json({
        sceneClips: fallbackClips,
        totalDurationSec,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (formatted.status === 429) {
        console.warn('Batch TTS quota limit:', formatted.message);
      } else {
        console.error('Batch TTS generation error:', err);
      }
      if ((req.body as { allowOfflineTts?: boolean })?.allowOfflineTts === true && isOfflineFallbackStatus(formatted.status) && offlineTtsAvailable()) {
        try {
          const segs = ((req.body as { segments?: unknown }).segments as unknown[]) || [];
          const offlineClips: Array<{ sceneIndex: number; audioBase64: string; mimeType: string; durationSec: number }> = [];
          let engine = '';
          for (let i = 0; i < segs.length; i++) {
            const raw = typeof segs[i] === 'string' ? (segs[i] as string).trim() : '';
            const text = normalizeTextForTts(sanitizeSpokenLine(raw) || raw);
            if (!text) continue;
            const clip = await synthesizeOfflineClip({ text });
            engine = clip.engine;
            offlineClips.push({ sceneIndex: i, audioBase64: clip.audioBase64, mimeType: clip.mimeType, durationSec: clip.durationSec });
          }
          if (offlineClips.length > 0) {
            console.warn(`Cloud batch TTS unavailable (${formatted.status}); used local engine ${engine} for ${offlineClips.length} scenes.`);
            return res.json({
              sceneClips: offlineClips,
              totalDurationSec: Number(offlineClips.reduce((a, c) => a + c.durationSec, 0).toFixed(2)),
              mimeType: 'audio/wav',
              offlineEngine: engine,
            });
          }
        } catch (offlineErr) {
          console.warn('Offline batch TTS fallback failed:', offlineErr instanceof Error ? offlineErr.message : offlineErr);
        }
      }
      res.status(formatted.status).json({
        error: formatted.message,
        retryAfterSeconds: formatted.retryAfterSeconds,
        quotaType: formatted.quotaType,
      });
    }
  });

  app.get('/api/tts/offline-engines', (_req, res) => {
    res.json({ engines: detectOfflineTtsEngines() });
  });

  // 6. Server API & FFmpeg Health Tester (zero UI key inputs)
  app.get('/api/diagnostics/test-key', async (_req, res) => {
    const started = Date.now();
    const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const ffmpeg = await checkFfmpegStatus();

    if (!hasKey) {
      return res.status(200).json({
        ok: false,
        keyConfigured: false,
        textModelOk: false,
        latencyMs: Date.now() - started,
        ffmpegAvailable: ffmpeg.available,
        ffmpegVersion: ffmpeg.version,
        message: 'Server API key is not configured in environment secrets.',
      });
    }

    try {
      const ping = await getAi().interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: 'Reply with OK',
        store: false,
      });
      const latencyMs = Date.now() - started;
      const textOut = (ping.output_text || '').trim();
      return res.json({
        ok: true,
        keyConfigured: true,
        textModelOk: Boolean(textOut || ping.status === 'completed'),
        latencyMs,
        ffmpegAvailable: ffmpeg.available,
        ffmpegVersion: ffmpeg.version,
        message: `Connected cleanly (${latencyMs}ms) · FFmpeg ${ffmpeg.available ? 'ready' : 'unavailable'}.`,
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'storyboard');
      return res.status(200).json({
        ok: false,
        keyConfigured: true,
        textModelOk: false,
        latencyMs: Date.now() - started,
        ffmpegAvailable: ffmpeg.available,
        ffmpegVersion: ffmpeg.version,
        message: formatted.message,
      });
    }
  });

  // 7. Built-in AI Script Writer with immediate 3-second retention hook & multi-act support up to 30 min
  app.post('/api/script-writer', async (req, res) => {
    try {
      const {
        topic,
        tone = 'Documentary',
        targetDuration = '60s',
        language = 'English',
        format = 'narration',
        action = 'single',
        sectionTitle = '',
        sectionSummary = '',
        sectionIndex = 0,
        totalSections = 1,
        previousEnding = '',
        sectionWordTarget = 480,
      } = req.body as {
        topic?: string;
        tone?: string;
        targetDuration?: string;
        language?: string;
        format?: 'narration' | 'screenplay';
        action?: 'single' | 'outline' | 'section';
        sectionTitle?: string;
        sectionSummary?: string;
        sectionIndex?: number;
        totalSections?: number;
        previousEnding?: string;
        sectionWordTarget?: number;
      };

      if (!topic || typeof topic !== 'string' || topic.trim().length < 3) {
        return res.status(400).json({ error: 'Please enter a topic idea first.' });
      }

      const formatRule =
        format === 'screenplay'
          ? 'Format cleanly with short [VISUAL: concise visual/camera direction] lines on their own line followed by NARRATOR (V.O.): pure spoken lines on separate lines. NEVER write untagged visual/camera descriptions without [VISUAL: ...] brackets, and NEVER place visual cues inside spoken narration lines.'
          : 'Write clean spoken paragraphs with zero stage directions, zero visual/camera instructions, and one thought per line so every line flows smoothly when narrated.';

      const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

      if (action === 'outline') {
        const planConfig =
          targetDuration === '30min'
            ? { actCount: 9, wordsPerAct: 500, totalDesc: '30-minute (~4,500 words)' }
            : targetDuration === '20min'
              ? { actCount: 6, wordsPerAct: 500, totalDesc: '20-minute (~3,000 words)' }
              : { actCount: 4, wordsPerAct: 420, totalDesc: '10-minute (~1,600 words)' };

        const outlineSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            hookPreview: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ['title', 'summary'],
              },
            },
          },
          required: ['title', 'hookPreview', 'sections'],
        };

        const outlinePrompt = `Plan a captivating ${planConfig.totalDesc} YouTube video script outline on: "${topic.trim()}".
Tone: ${tone}
Language: ${language}
Return EXACTLY ${planConfig.actCount} distinct, non-repetitive story acts/chapters covering the subject in rich factual and narrative depth from opening hook to payoff.
Keep "hookPreview" as an explosive 8-12 word 3-second opening hook.`;

        let outlineResult: {
          title: string;
          hookPreview: string;
          sections: Array<{ title: string; summary: string }>;
        } | null = null;
        let lastErr: unknown = null;

        for (const model of models) {
          try {
            const interaction = await getAi().interactions.create({
              model,
              input: outlinePrompt,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: outlineSchema,
              },
              store: false,
            });
            const raw = (interaction.output_text || '').trim();
            if (raw) {
              outlineResult = parseStoryboardJson(raw);
              if (outlineResult?.sections?.length) break;
            }
          } catch (err) {
            lastErr = err;
          }
        }

        if (!outlineResult?.sections?.length) {
          throw lastErr || new Error('Could not plan long-form script outline.');
        }

        return res.json({
          title: outlineResult.title || topic.trim().slice(0, 60),
          hookPreview: outlineResult.hookPreview || '',
          sections: outlineResult.sections.slice(0, planConfig.actCount).map((s) => ({
            title: s.title,
            summary: s.summary,
            wordTarget: planConfig.wordsPerAct,
          })),
        });
      }

      if (action === 'section') {
        const isFirst = sectionIndex === 0;
        const isLast = sectionIndex >= totalSections - 1;
        const safeTarget = Math.max(250, Math.min(700, Number(sectionWordTarget) || 480));
        const sectionSchema = {
          type: Type.OBJECT,
          properties: {
            script: { type: Type.STRING },
          },
          required: ['script'],
        };

        const continuityNote = previousEnding.trim()
          ? `Continue seamlessly right after this closing thought (never repeat it or say "welcome back"): "${previousEnding.trim().slice(-260)}"`
          : '';

        const sectionPrompt = `Write Act ${sectionIndex + 1} of ${totalSections} for a long-form YouTube script on: "${topic.trim()}".
Act Focus: "${sectionTitle}" — ${sectionSummary}
Tone: ${tone}
Language: ${language}
Target length for this act: ${safeTarget - 40} to ${safeTarget + 60} spoken words.
${formatRule}
${continuityNote}

Rules:
- ${isFirst ? 'Start immediately with an explosive, scroll-stopping 3-second opening hook (first 8-12 words) — zero channel greetings.' : 'Open directly inside the action of this act with strong momentum (no meta-intros like "In this part" or "Next up").'}
- ${isLast ? 'Close with a powerful, memorable final payoff.' : 'End smoothly on a bridge into the next act without wrapping up the entire video.'}
- Include concrete details, vivid examples, and crisp spoken cadence.`;

        let sectionResult: { script: string } | null = null;
        let lastErr: unknown = null;

        for (const model of models) {
          try {
            const interaction = await getAi().interactions.create({
              model,
              input: sectionPrompt,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: sectionSchema,
              },
              store: false,
            });
            const raw = (interaction.output_text || '').trim();
            if (raw) {
              sectionResult = parseStoryboardJson<{ script: string }>(raw);
              if (sectionResult?.script?.trim()) break;
            }
          } catch (err) {
            lastErr = err;
          }
        }

        if (!sectionResult?.script?.trim()) {
          throw lastErr || new Error(`Could not draft script section ${sectionIndex + 1}.`);
        }

        return res.json({
          script: sectionResult.script.trim(),
        });
      }

      const targetWords =
        targetDuration === '30s'
          ? '75 to 95 words'
          : targetDuration === '60s'
            ? '145 to 175 words'
            : targetDuration === '2min'
              ? '280 to 330 words'
              : '700 to 850 words';

      const writerSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hookPreview: { type: Type.STRING },
          script: { type: Type.STRING },
        },
        required: ['title', 'hookPreview', 'script'],
      };

      const prompt = `Write a high-retention YouTube video script on the topic: "${topic.trim()}".
Tone: ${tone}
Language: ${language}
Target length: ${targetWords}
${formatRule}

Critical rule:
- The VERY FIRST SENTENCE (first ~8-12 words) MUST be an explosive, scroll-stopping 3-second opening hook that sparks curiosity or contrast immediately.
- Never write fluffy intros like "Hey guys welcome back to my channel" or "In today's video".
- Make every sentence concrete, vivid, and rhythmic for voiceover.`;

      let result: { title: string; hookPreview: string; script: string } | null = null;
      let lastErr: unknown = null;

      for (const model of models) {
        try {
          const interaction = await getAi().interactions.create({
            model,
            input: prompt,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: writerSchema,
            },
            store: false,
          });
          const raw = (interaction.output_text || '').trim();
          if (raw) {
            result = parseStoryboardJson<{ title: string; hookPreview: string; script: string }>(raw);
            if (result?.script?.trim()) break;
          }
        } catch (err) {
          lastErr = err;
        }
      }

      if (!result || !result.script?.trim()) {
        throw lastErr || new Error('Could not generate script from topic.');
      }

      res.json({
        title: result.title || topic.trim().slice(0, 60),
        hookPreview: result.hookPreview || result.script.split(/[.!?]/)[0] || '',
        script: result.script.trim(),
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'storyboard');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 8. Hybrid AI Scene Art Generator with automatic free Wikimedia Commons fallback
  app.post('/api/ai-art', async (req, res) => {
    try {
      const {
        prompt,
        visualStylePreset = 'auto',
        customStylePrompt = '',
        aspectRatio = '16:9',
        fallbackQuery = '',
        mode = 'broll',
      } = req.body as {
        prompt?: string;
        visualStylePreset?: string;
        customStylePrompt?: string;
        aspectRatio?: string;
        fallbackQuery?: string;
        mode?: 'portrait' | 'broll';
      };

      const cleanPrompt = (prompt || fallbackQuery || '').trim();
      if (!cleanPrompt) {
        return res.status(400).json({ error: 'Visual prompt or subject is required.' });
      }

      const styleSuffix =
        visualStylePreset === 'stickman-explainer'
          ? 'Minimalist clean editorial vector illustration on dark textured paper'
          : visualStylePreset === '3d-storybook'
            ? 'Stylized 3D Pixar-inspired miniature diorama lighting, warm cinematic depth'
            : visualStylePreset === 'documentary'
              ? 'Photorealistic 35mm documentary still photography, natural atmospheric light'
              : visualStylePreset === 'anime'
                ? 'High-detail cinematic anime key art, dramatic rim lighting'
                : visualStylePreset === 'noir-editorial'
                  ? 'High-contrast moody editorial noir photography, amber highlights'
                  : visualStylePreset === 'custom' && customStylePrompt.trim()
                    ? customStylePrompt.trim()
                    : 'Cinematic editorial film still, rich depth and dramatic lighting';

      const fullPrompt = `${cleanPrompt}. Style: ${styleSuffix}. STRICT NEGATIVE RULE: zero embedded text, no words, no letters, no numbers, no logos, no subtitles, no watermarks.`;
      const validRatio = aspectRatio === '9:16' ? '9:16' : aspectRatio === '1:1' ? '1:1' : '16:9';

      let aiImageUrl = '';
      let fallbackReason = '';

      try {
        const imgInteraction = await getAi().interactions.create({
          model: 'gemini-3.1-flash-lite-image',
          input: fullPrompt,
          response_format: {
            type: 'image',
            aspect_ratio: validRatio,
          },
          store: false,
        });
        const img = imgInteraction.output_image;
        if (img?.data) {
          aiImageUrl = `data:${img.mime_type || 'image/png'};base64,${img.data}`;
        } else {
          fallbackReason = 'AI image model returned empty image';
        }
      } catch (imgErr) {
        const msg = imgErr instanceof Error ? imgErr.message : String(imgErr);
        fallbackReason = /403|PERMISSION|billing|paid/i.test(msg)
          ? 'Paid image key not active — switched automatically to free verified photography'
          : /429|RESOURCE_EXHAUSTED|quota/i.test(msg)
            ? 'AI image rate limit hit — switched automatically to free verified photography'
            : 'AI image unavailable — using free verified photography';
      }

      if (aiImageUrl) {
        return res.json({
          imageUrl: aiImageUrl,
          source: 'ai',
          candidates: [],
        });
      }

      // Automatic free Wikimedia Commons fallback
      const searchQ = (fallbackQuery || cleanPrompt).trim();
      let photos = await fetchWikimediaPhotos(searchQ, 6, mode === 'portrait' ? 'portrait' : 'broll');
      if (photos.length === 0) {
        const shorter = extractCoreSearchTokens(searchQ).slice(0, 2).join(' ');
        if (shorter) {
          photos = await fetchWikimediaPhotos(shorter, 6, mode === 'portrait' ? 'portrait' : 'broll');
        }
      }

      return res.json({
        imageUrl: photos[0]?.proxyUrl || '',
        source: photos[0] ? 'wikimedia-fallback' : 'motion-fallback',
        fallbackReason,
        candidates: photos,
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'storyboard');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 9. Automated YouTube Upload Kit (3 titles, exact scene-synced chapters, SEO description, tags, 16:9 thumbnail prompt)
  app.post('/api/youtube-kit', async (req, res) => {
    try {
      const {
        title = 'Untitled Video',
        script = '',
        visualStylePreset = 'auto',
        scenes = [],
      } = req.body as {
        title?: string;
        script?: string;
        visualStylePreset?: string;
        scenes?: Array<{
          narration?: string;
          photoCaption?: string;
          headline?: string;
          duration?: number;
        }>;
      };

      // Build deterministic exact scene start timestamps synced to real rendered scene durations
      let cursorSec = 0;
      const formatChapterTs = (sec: number) => {
        const safe = Math.max(0, Math.floor(sec));
        const h = Math.floor(safe / 3600);
        const m = Math.floor((safe % 3600) / 60);
        const s = safe % 60;
        return h > 0
          ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
          : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      };

      const totalVideoDurSec = scenes.reduce(
        (sum, sc) => sum + Math.max(0.5, Number(sc.duration) || 3),
        0,
      );
      // Scale chapter pacing cleanly up to 30+ minute videos so timestamps stay scannable (~18-24 chapters max)
      const adaptiveMinGap =
        totalVideoDurSec > 1080
          ? 90
          : totalVideoDurSec > 480
            ? 55
            : totalVideoDurSec > 150
              ? 25
              : scenes.length > 10
                ? 10
                : 0;

      const chapterRows: Array<{ timestamp: string; defaultLabel: string; snippet: string }> = [];
      let lastChapterStart = -999;
      scenes.forEach((sc, idx) => {
        const dur = Math.max(0.5, Number(sc.duration) || 3);
        const rawLabel = (sc.headline || sc.photoCaption || '').trim();
        const words = (sc.narration || '').trim().split(/\s+/).filter(Boolean);
        const snippet = words.slice(0, 7).join(' ');
        if (idx === 0 || cursorSec - lastChapterStart >= adaptiveMinGap) {
          chapterRows.push({
            timestamp: formatChapterTs(cursorSec),
            defaultLabel: idx === 0 ? 'Hook & Introduction' : rawLabel || snippet || `Scene ${idx + 1}`,
            snippet,
          });
          lastChapterStart = cursorSec;
        }
        cursorSec += dur;
      });

      const kitSchema = {
        type: Type.OBJECT,
        properties: {
          titles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          chapterTitles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          summaryParagraph: { type: Type.STRING },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          thumbnailPrompt: { type: Type.STRING },
          thumbnailTexts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['titles', 'chapterTitles', 'summaryParagraph', 'tags', 'thumbnailPrompt'],
      };

      const scriptSample =
        script.length <= 2600
          ? script
          : `${script.slice(0, 1000)}\n...\n${script.slice(Math.floor(script.length * 0.45), Math.floor(script.length * 0.45) + 800)}\n...\n${script.slice(-800)}`;

      const prompt = `Create a complete high-CTR YouTube Upload Kit for this video.
Working Title: ${title}
Visual Style: ${visualStylePreset}
Script excerpt:
${scriptSample}

Chapters to name accurately (return exactly ${chapterRows.length} concise 2-5 word chapter titles in order):
${chapterRows.map((c, i) => `${i + 1}. [${c.timestamp}] ${c.defaultLabel} — "${c.snippet}"`).join('\n')}

Requirements:
- "titles": 3 distinct clickable YouTube titles (curiosity gap, bold claim, or story arc, under 68 characters each).
- "summaryParagraph": 2-3 SEO-rich sentences summarizing the video naturally with search keywords.
- "tags": 12-16 relevant YouTube SEO tags (single phrases).
- "thumbnailPrompt": A vivid 16:9 YouTube thumbnail visual prompt describing subject, facial expression/object focal point, lighting contrast, and composition (no text clutter). Rules: show the video's real core hook (never an invented claim); one clear focal subject; keep the bottom-right corner and bottom edge empty; no play-button icons, no graphic or violent imagery; it must stay readable when shrunk to a postage stamp.
- "thumbnailTexts": 3 thumbnail headline options of 1-4 words each, in the video's language mix (Hinglish is fine), each a genuinely different angle (a number, a question, a contrast). Every claim must be something the video actually says.`;

      let kitData: {
        titles: string[];
        chapterTitles: string[];
        summaryParagraph: string;
        tags: string[];
        thumbnailPrompt: string;
        thumbnailTexts?: string[];
      } | null = null;

      try {
        const interaction = await getAi().interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: kitSchema,
          },
          store: false,
        });
        const raw = (interaction.output_text || '').trim();
        if (raw) {
          kitData = parseStoryboardJson(raw);
        }
      } catch (err) {
        console.warn('YouTube kit model fallback:', err instanceof Error ? err.message : err);
      }

      const chapters = chapterRows.map((row, idx) => ({
        timestamp: row.timestamp,
        label: kitData?.chapterTitles?.[idx]?.trim() || row.defaultLabel,
      }));

      const chapterBlock = chapters.map((c) => `${c.timestamp} ${c.label}`).join('\n');
      const tagsList =
        kitData?.tags && kitData.tags.length > 0
          ? kitData.tags.slice(0, 18)
          : title
              .split(/\s+/)
              .filter((w) => w.length > 3)
              .slice(0, 8);
      const hashtags = tagsList
        .slice(0, 4)
        .map((t) => `#${t.replace(/[^a-zA-Z0-9]+/g, '')}`)
        .filter((h) => h.length > 2)
        .join(' ');

      const description = `${kitData?.summaryParagraph || `${title} — narrated documentary breakdown.`}\n\nChapters:\n${chapterBlock}\n\n${hashtags}`.trim();

      res.json({
        titles:
          kitData?.titles && kitData.titles.length >= 3
            ? kitData.titles.slice(0, 3)
            : [
                title,
                `The Untold Story Behind ${title}`,
                `How ${title} Changed Everything`,
              ],
        description,
        chapters,
        tags: tagsList,
        thumbnailPrompt:
          kitData?.thumbnailPrompt ||
          `Dramatic 16:9 high-contrast YouTube thumbnail for "${title}", moody rim lighting, clear central focal subject, rich depth of field`,
        thumbnailTexts: (kitData?.thumbnailTexts ?? [])
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 40))
          .slice(0, 3),
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'storyboard');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Guarantee /api/* routes never fall through to Vite/SPA index.html (prevents "Unexpected token '<', <!doctype")
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Express JSON error handler for malformed request bodies or uncaught API errors
  app.use(
    (
      err: Error & { status?: number; type?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (req.path.startsWith('/api')) {
        const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
        const hideDetails = status >= 500 && IS_PRODUCTION;
        return res.status(status).json({
          error:
            err.type === 'entity.too.large'
              ? 'Request payload is too large. Try splitting into smaller sections.'
              : hideDetails
                ? 'Internal server error.'
                : err.message || 'Internal server error.',
        });
      }
      return next(err);
    },
  );

  // Frontend Vite middleware in development, static dist in production
  // Initialize Vite asynchronously so Express binds port 3000 immediately on cold starts
  // without delaying platform readiness checks.
  let viteServer: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;
  if (!IS_PRODUCTION) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    // Loaded only in development so the packaged desktop app does not need Vite installed.
    const viteReadyPromise = import('vite').then(({ createServer: createViteServer }) => createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    })).then((server) => {
      viteServer = server;
      return server;
    });

    viteReadyPromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
      process.exit(1);
    });

    app.use((req, res, next) => {
      if (viteServer) {
        return viteServer.middlewares(req, res, next);
      }
      viteReadyPromise
        .then((server) => server.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    // FRAMESCRIPT_DIST lets the desktop app point at its bundled web build.
    const distDir = process.env.FRAMESCRIPT_DIST
      ? path.resolve(process.env.FRAMESCRIPT_DIST)
      : path.resolve(__dirname, 'dist');
    if (!fs.existsSync(distDir)) {
      console.warn('No dist/ folder found. Run "npm run build" before "npm start".');
    }
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`FrameScript Studio server listening on http://${HOST}:${PORT}`);
  });

  httpServer.on('error', (err) => {
    console.error(`Failed to bind FrameScript Studio server on ${HOST}:${PORT}:`, err);
    process.exit(1);
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

createApp().catch((err) => {
  console.error('Failed to start FrameScript Studio server:', err);
  process.exit(1);
});
