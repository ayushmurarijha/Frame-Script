import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Lightweight, dependency-free protections for the FrameScript Studio API.
 *
 * Every /api route that calls Gemini or writes to disk was previously open to
 * unlimited traffic, so a single client could exhaust the Gemini quota or fill
 * the render directory. These helpers add per-client rate limits, a concurrency
 * cap for expensive routes and basic response hardening.
 */

export interface RateLimitOptions {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Maximum requests per client inside one window. */
  max: number;
  /** Message returned with HTTP 429. */
  message?: string;
  /** Override the clock (tests). */
  now?: () => number;
}

export function clientKey(req: Pick<Request, 'ip' | 'socket'>): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/** Fixed-window in-memory rate limiter keyed by client address. */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { windowMs, max, message = 'Too many requests. Please slow down and try again shortly.' } = options;
  const now = options.now ?? Date.now;
  const hits = new Map<string, { count: number; resetAt: number }>();

  const sweep = setInterval(() => {
    const t = now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= t) hits.delete(key);
    }
  }, Math.max(windowMs, 30_000));
  sweep.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = clientKey(req);
    const t = now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - t) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: message, retryAfterSeconds });
    }
    next();
  };
}

/**
 * Caps how many requests of an expensive kind (TTS, storyboard, image
 * generation, FFmpeg) may run at once across the whole server.
 */
export function createConcurrencyLimiter(maxInFlight: number, message?: string): RequestHandler {
  let inFlight = 0;
  return (_req: Request, res: Response, next: NextFunction) => {
    if (inFlight >= maxInFlight) {
      res.setHeader('Retry-After', '5');
      return res.status(503).json({
        error: message ?? 'The server is busy with other requests. Please retry in a few seconds.',
        retryAfterSeconds: 5,
      });
    }
    inFlight += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inFlight -= 1;
    };
    res.on('finish', release);
    res.on('close', release);
    next();
  };
}

/** Conservative response headers that do not interfere with iframe embedding. */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
  next();
};

/** Clamp an untrusted value to an integer range, falling back when invalid. */
export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Trim a string and cut it at maxLength; non-strings become ''. */
export function limitText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/**
 * Exact-host allowlist check that also rejects credentials and non-default
 * ports, so look-alike URLs cannot slip through a hostname comparison.
 */
export function isAllowedHttpsUrl(rawUrl: string, allowedHosts: readonly string[]): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      (parsed.port === '' || parsed.port === '443') &&
      allowedHosts.includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export interface SafeFetchResult {
  status: number;
  contentType: string;
  body: Buffer;
}

/**
 * Fetches an allowlisted image with a timeout, a byte cap and manual redirect
 * handling so every hop is re-validated against the allowlist.
 */
export async function fetchAllowlistedImage(
  url: string,
  options: {
    allowedHosts: readonly string[];
    headers?: Record<string, string>;
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<SafeFetchResult> {
  const {
    allowedHosts,
    headers,
    maxBytes = 12 * 1024 * 1024,
    timeoutMs = 15_000,
    maxRedirects = 3,
    fetchImpl = fetch,
  } = options;

  let current = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isAllowedHttpsUrl(current, allowedHosts)) {
      throw new HttpError(400, 'Invalid or disallowed image URL.');
    }
    const upstream = await fetchImpl(current, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location) throw new HttpError(502, 'Upstream redirect without a location.');
      current = new URL(location, current).toString();
      continue;
    }
    if (!upstream.ok) {
      throw new HttpError(upstream.status, 'Unable to fetch image from Wikimedia.');
    }

    const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(contentType)) {
      throw new HttpError(502, 'Upstream response was not an image.');
    }
    const declared = Number(upstream.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, 'Image is too large to proxy.');
    }

    const body = Buffer.from(await upstream.arrayBuffer());
    if (body.length > maxBytes) throw new HttpError(413, 'Image is too large to proxy.');
    return { status: upstream.status, contentType, body };
  }
  throw new HttpError(502, 'Too many redirects while fetching image.');
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

interface BodyRule {
  /** Max length for string fields. */
  strings?: Record<string, number>;
  /** Max item count for array fields. */
  arrays?: Record<string, number>;
  /** Max length of each string item inside array fields. */
  arrayItemChars?: Record<string, number>;
}

/** Size limits per route; keeps one request from carrying megabytes of prompt text. */
export const API_BODY_RULES: Record<string, BodyRule> = {
  '/api/storyboard': {
    strings: { script: 150_000, customStylePrompt: 1_500 },
    arrays: { excludePhotoUrls: 2_000, parsedCues: 600 },
  },
  '/api/tts': { strings: { text: 6_000, style: 600 } },
  '/api/tts/batch': {
    strings: { style: 600 },
    arrays: { segments: 300 },
    arrayItemChars: { segments: 3_000 },
  },
  '/api/script-writer': {
    strings: {
      topic: 2_000,
      sectionTitle: 600,
      sectionSummary: 3_000,
      previousEnding: 4_000,
      language: 60,
      tone: 60,
    },
  },
  '/api/ai-art': { strings: { prompt: 2_000, fallbackQuery: 400, customStylePrompt: 1_500 } },
  '/api/youtube-kit': { strings: { title: 300, script: 150_000 }, arrays: { scenes: 1_000 } },
};

/** Returns an error message when a request body breaks the rules, otherwise null. */
export function checkBodyRule(body: unknown, rule: BodyRule): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  for (const [field, max] of Object.entries(rule.strings ?? {})) {
    const v = record[field];
    if (typeof v === 'string' && v.length > max) {
      return `"${field}" is too long (max ${max.toLocaleString('en-US')} characters).`;
    }
  }
  for (const [field, max] of Object.entries(rule.arrays ?? {})) {
    const v = record[field];
    if (v !== undefined && !Array.isArray(v)) return `"${field}" must be a list.`;
    if (Array.isArray(v) && v.length > max) {
      return `"${field}" has too many items (max ${max.toLocaleString('en-US')}).`;
    }
  }
  for (const [field, max] of Object.entries(rule.arrayItemChars ?? {})) {
    const v = record[field];
    if (Array.isArray(v) && v.some((item) => typeof item === 'string' && item.length > max)) {
      return `An item in "${field}" is too long (max ${max.toLocaleString('en-US')} characters).`;
    }
  }
  return null;
}

/** Middleware applying API_BODY_RULES to POST bodies. */
export const apiInputGuard: RequestHandler = (req, res, next) => {
  if (req.method === 'POST') {
    const rule = API_BODY_RULES[req.path];
    if (rule) {
      const problem = checkBodyRule(req.body, rule);
      if (problem) return res.status(400).json({ error: problem });
    }
  }
  next();
};
