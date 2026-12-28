/**
 * Extra photo sources next to Wikimedia: Openverse and NASA (no key needed) and the free
 * stock APIs Pexels, Pixabay and Unsplash (enabled when their key is set in the environment).
 * Every provider is normalised to one shape so the server can rank all candidates together.
 * Network failures in one provider never break the others.
 */
export type PhotoProvider = 'openverse' | 'nasa' | 'pexels' | 'pixabay' | 'unsplash';

export interface ExternalPhoto {
  provider: PhotoProvider;
  /** Direct https image URL (must be on an allowlisted host). */
  url: string;
  title: string;
  credit: string;
  width: number;
  height: number;
  /** Free text used for relevance matching: description, alt text, tags. */
  description: string;
  year?: number | null;
}

/** Hosts the image proxy may fetch from, in addition to Wikimedia. */
export const EXTERNAL_IMAGE_HOSTS = [
  // Stock APIs
  'images.pexels.com',
  'images.unsplash.com',
  'cdn.pixabay.com',
  'pixabay.com',
  // Openverse proxy plus the large open-license sources it indexes
  'api.openverse.org',
  'live.staticflickr.com',
  'images.metmuseum.org',
  'ids.si.edu',
  'tile.loc.gov',
  'www.loc.gov',
  'iiif.wellcomecollection.org',
  'images.rawpixel.com',
  'media.rawpixel.com',
  'cdn.stocksnap.io',
  // NASA
  'images-assets.nasa.gov',
  'apod.nasa.gov',
  'www.nasa.gov',
] as const;

// Openverse results are kept when their image host is on the proxy allowlist above, so adding a
// trusted host there widens both the search results and what the image proxy may fetch.
const OPENVERSE_ORIGIN_HOSTS: ReadonlySet<string> = new Set(EXTERNAL_IMAGE_HOSTS);
const SPACE_QUERY =
  /\b(nasa|isro|space|spacex|rocket|satellite|moon|lunar|mars|orbit|astronaut|galaxy|launch|telescope|planet|chandrayaan|mangalyaan|aerospace|aviation|aircraft|shuttle|earth from space|climate|hurricane|cyclone|volcano|science|laboratory)\b/i;

type Json = Record<string, unknown>;
const asArray = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};
const year = (raw: string): number | null => {
  const m = /\b(19\d\d|20\d\d)\b/.exec(raw);
  return m ? Number(m[1]) : null;
};

export function normalizeOpenverse(json: unknown): ExternalPhoto[] {
  const out: ExternalPhoto[] = [];
  for (const r of asArray((json as Json)?.results)) {
    const url = str(r.url);
    const width = num(r.width);
    const height = num(r.height);
    if (!url || !width || !height) continue;
    if (!OPENVERSE_ORIGIN_HOSTS.has(hostOf(url))) continue;
    const license = [str(r.license).toUpperCase(), str(r.license_version)].filter(Boolean).join(' ');
    const creator = str(r.creator);
    const tags = asArray(r.tags).map((t) => str(t.name)).filter(Boolean).join(' ');
    out.push({
      provider: 'openverse',
      url,
      title: str(r.title),
      credit: ['Openverse', license && `CC ${license}`, creator].filter(Boolean).join(' · ').slice(0, 80),
      width,
      height,
      description: tags,
    });
  }
  return out;
}

export function normalizeNasa(json: unknown): ExternalPhoto[] {
  const out: ExternalPhoto[] = [];
  const items = asArray(((json as Json)?.collection as Json | undefined)?.items);
  for (const item of items) {
    const data = asArray(item.data)[0] ?? {};
    const href = str(asArray(item.links)[0]?.href);
    if (!href || hostOf(href) !== 'images-assets.nasa.gov') continue;
    // Search results link a small thumbnail; the same asset exists as a ~1024px "large" JPEG.
    const url = href.replace(/~(thumb|small|medium)\.jpg$/i, '~large.jpg');
    out.push({
      provider: 'nasa',
      url,
      title: str(data.title),
      credit: 'NASA',
      // The API does not report size. Large renditions are about 1024px wide.
      width: 1024,
      height: 683,
      description: str(data.description).slice(0, 400),
      year: year(str(data.date_created)),
    });
  }
  return out;
}

export function normalizePexels(json: unknown): ExternalPhoto[] {
  const out: ExternalPhoto[] = [];
  for (const p of asArray((json as Json)?.photos)) {
    const src = (p.src ?? {}) as Json;
    const url = str(src.large2x) || str(src.large);
    const w = num(p.width);
    const h = num(p.height);
    if (!url || !w || !h) continue;
    const deliveredW = str(src.large2x) ? 1880 : 940;
    out.push({
      provider: 'pexels',
      url,
      title: str(p.alt),
      credit: `Pexels · ${str(p.photographer)}`.trim(),
      width: Math.min(w, deliveredW),
      height: Math.round((Math.min(w, deliveredW) * h) / w),
      description: str(p.alt),
    });
  }
  return out;
}

export function normalizePixabay(json: unknown): ExternalPhoto[] {
  const out: ExternalPhoto[] = [];
  for (const p of asArray((json as Json)?.hits)) {
    const url = str(p.largeImageURL);
    const w = num(p.imageWidth);
    const h = num(p.imageHeight);
    if (!url || !w || !h) continue;
    const deliveredW = Math.min(w, 1280);
    out.push({
      provider: 'pixabay',
      url,
      title: str(p.tags),
      credit: `Pixabay · ${str(p.user)}`.trim(),
      width: deliveredW,
      height: Math.round((deliveredW * h) / w),
      description: str(p.tags),
    });
  }
  return out;
}

export function normalizeUnsplash(json: unknown): ExternalPhoto[] {
  const out: ExternalPhoto[] = [];
  for (const p of asArray((json as Json)?.results)) {
    const urls = (p.urls ?? {}) as Json;
    const raw = str(urls.raw);
    const w = num(p.width);
    const h = num(p.height);
    if (!raw || !w || !h) continue;
    const deliveredW = Math.min(w, 1920);
    const sep = raw.includes('?') ? '&' : '?';
    const user = (p.user ?? {}) as Json;
    out.push({
      provider: 'unsplash',
      url: `${raw}${sep}w=${deliveredW}&q=80&fm=jpg&fit=max`,
      title: str(p.alt_description) || str(p.description),
      credit: `Unsplash · ${str(user.name)}`.trim(),
      width: deliveredW,
      height: Math.round((deliveredW * h) / w),
      description: `${str(p.description)} ${str(p.alt_description)}`.trim(),
      year: year(str(p.created_at)),
    });
  }
  return out;
}

export interface ProviderEnv {
  PEXELS_API_KEY?: string;
  PIXABAY_API_KEY?: string;
  UNSPLASH_ACCESS_KEY?: string;
  /** Set to "0" to turn off every extra source and use Wikimedia only. */
  EXTRA_PHOTO_SOURCES?: string;
}

export function activeProviders(env: ProviderEnv, query = ''): PhotoProvider[] {
  if (env.EXTRA_PHOTO_SOURCES === '0') return [];
  const list: PhotoProvider[] = [];
  if (env.PEXELS_API_KEY) list.push('pexels');
  if (env.PIXABAY_API_KEY) list.push('pixabay');
  if (env.UNSPLASH_ACCESS_KEY) list.push('unsplash');
  // Openverse needs no key and returns editorial/documentary photos that stock sites lack,
  // so it always runs next to the stock providers (results are ranked together later).
  list.push('openverse');
  if (SPACE_QUERY.test(query)) list.push('nasa');
  return list;
}

const UA = 'FrameScriptStudio/1.0 (educational video generator)';

export async function fetchExternalPhotos(
  query: string,
  env: ProviderEnv,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<ExternalPhoto[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 6000;
  const q = query.trim();
  if (!q) return [];

  const getJson = async (url: string, headers: Record<string, string> = {}): Promise<unknown> => {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const jobs: Array<{ name: PhotoProvider; run: () => Promise<ExternalPhoto[]> }> = [];
  for (const name of activeProviders(env, q)) {
    if (name === 'openverse') {
      jobs.push({
        name,
        run: async () => {
          const u = new URL('https://api.openverse.org/v1/images/');
          u.searchParams.set('q', q);
          u.searchParams.set('page_size', '20');
          u.searchParams.set('license_type', 'commercial,modification');
          u.searchParams.set('size', 'large');
          u.searchParams.set('aspect_ratio', 'wide');
          u.searchParams.set('mature', 'false');
          u.searchParams.set('excluded_source', 'wikimedia,wikimedia_audio,thingiverse,sketchfab');
          return normalizeOpenverse(await getJson(u.toString()));
        },
      });
    } else if (name === 'nasa') {
      jobs.push({
        name,
        run: async () => {
          const u = new URL('https://images-api.nasa.gov/search');
          u.searchParams.set('q', q);
          u.searchParams.set('media_type', 'image');
          return normalizeNasa(await getJson(u.toString())).slice(0, 12);
        },
      });
    } else if (name === 'pexels') {
      jobs.push({
        name,
        run: async () => {
          const u = new URL('https://api.pexels.com/v1/search');
          u.searchParams.set('query', q);
          u.searchParams.set('per_page', '15');
          u.searchParams.set('orientation', 'landscape');
          u.searchParams.set('size', 'large');
          return normalizePexels(await getJson(u.toString(), { Authorization: env.PEXELS_API_KEY! }));
        },
      });
    } else if (name === 'pixabay') {
      jobs.push({
        name,
        run: async () => {
          const u = new URL('https://pixabay.com/api/');
          u.searchParams.set('key', env.PIXABAY_API_KEY!);
          u.searchParams.set('q', q);
          u.searchParams.set('image_type', 'photo');
          u.searchParams.set('orientation', 'horizontal');
          u.searchParams.set('min_width', '1280');
          u.searchParams.set('safesearch', 'true');
          u.searchParams.set('per_page', '15');
          return normalizePixabay(await getJson(u.toString()));
        },
      });
    } else if (name === 'unsplash') {
      jobs.push({
        name,
        run: async () => {
          const u = new URL('https://api.unsplash.com/search/photos');
          u.searchParams.set('query', q);
          u.searchParams.set('per_page', '15');
          u.searchParams.set('orientation', 'landscape');
          return normalizeUnsplash(
            await getJson(u.toString(), { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}` }),
          );
        },
      });
    }
  }

  const settled = await Promise.allSettled(jobs.map((j) => j.run()));
  const all: ExternalPhoto[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') all.push(...r.value);
    else console.warn(`Photo source ${jobs[i].name} failed:`, r.reason instanceof Error ? r.reason.message : r.reason);
  });
  return all;
}


export interface ExternalVideoClip {
  provider: 'pexels' | 'pixabay';
  videoUrl: string;
  posterUrl: string;
  durationSec: number;
  width: number;
  height: number;
  credit: string;
}

/**
 * Fetches 4-6s looping muted MP4 stock video B-roll from Pexels/Pixabay when API keys are set.
 */
export async function fetchExternalVideoBroll(
  query: string,
  env: ProviderEnv,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<ExternalVideoClip[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 6000;
  const q = query.trim();
  if (!q || env.EXTRA_PHOTO_SOURCES === '0') return [];

  const getJson = async (url: string, headers: Record<string, string> = {}): Promise<unknown> => {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const out: ExternalVideoClip[] = [];
  if (env.PEXELS_API_KEY) {
    try {
      const u = new URL('https://api.pexels.com/videos/search');
      u.searchParams.set('query', q);
      u.searchParams.set('per_page', '5');
      u.searchParams.set('orientation', 'landscape');
      const data = (await getJson(u.toString(), { Authorization: env.PEXELS_API_KEY })) as Json;
      for (const v of asArray(data?.videos)) {
        const files = asArray(v.video_files);
        const hd =
          files.find((f) => str(f.file_type) === 'video/mp4' && num(f.width) >= 1280 && num(f.width) <= 1920) ||
          files.find((f) => str(f.file_type) === 'video/mp4');
        const link = str(hd?.link);
        if (!link) continue;
        const userObj = (v.user ?? {}) as Json;
        out.push({
          provider: 'pexels',
          videoUrl: link,
          posterUrl: str(v.image),
          durationSec: Math.max(3, Math.min(12, num(v.duration) || 5)),
          width: num(hd?.width) || 1280,
          height: num(hd?.height) || 720,
          credit: `Pexels Video · ${str(userObj.name)}`.trim(),
        });
      }
    } catch {
      // ignore video fetch errors
    }
  }

  if (out.length === 0 && env.PIXABAY_API_KEY) {
    try {
      const u = new URL('https://pixabay.com/api/videos/');
      u.searchParams.set('key', env.PIXABAY_API_KEY);
      u.searchParams.set('q', q);
      u.searchParams.set('per_page', '5');
      const data = (await getJson(u.toString())) as Json;
      for (const h of asArray(data?.hits)) {
        const vids = (h.videos ?? {}) as Json;
        const med = (vids.medium ?? vids.small ?? {}) as Json;
        const link = str(med.url);
        if (!link) continue;
        out.push({
          provider: 'pixabay',
          videoUrl: link,
          posterUrl: '',
          durationSec: Math.max(3, Math.min(12, num(h.duration) || 5)),
          width: num(med.width) || 1280,
          height: num(med.height) || 720,
          credit: `Pixabay Video · ${str(h.user)}`.trim(),
        });
      }
    } catch {
      // ignore video fetch errors
    }
  }

  return out;
}
