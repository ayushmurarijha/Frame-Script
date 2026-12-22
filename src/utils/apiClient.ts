export class ApiResponseError extends Error {
  status: number;
  isTransientGateway: boolean;
  /** Seconds the server asked us to wait (rate limit / busy responses). */
  retryAfterSeconds?: number;

  constructor(message: string, status: number, isTransientGateway = false, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
    this.isTransientGateway = isTransientGateway;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Safely parses a fetch Response as JSON, gracefully handling non-JSON / HTML
 * gateway responses (e.g., 502/504 proxy timeouts or dev server reloads)
 * instead of throwing raw `Unexpected token '<', "<!doctype "... is not valid JSON`.
 */
export async function parseJsonResponse<T>(resp: Response): Promise<T> {
  const rawText = await resp.text();
  const trimmed = rawText.trim();

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html/i.test(trimmed);

  if (!trimmed) {
    throw new ApiResponseError(
      resp.status >= 500
        ? 'The server returned an empty response while busy. Please try again.'
        : `Empty response from server (HTTP ${resp.status}).`,
      resp.status,
      resp.status === 502 || resp.status === 503 || resp.status === 504 || resp.status === 0,
    );
  }

  if (looksLikeHtml) {
    const isTimeoutOrGateway =
      resp.status === 504 ||
      resp.status === 502 ||
      resp.status === 503 ||
      resp.status === 408 ||
      /gateway|timeout|504|502|503/i.test(trimmed);
    throw new ApiResponseError(
      isTimeoutOrGateway
        ? 'The request took too long or the server was briefly restarting. Please try again.'
        : `Server returned an unexpected HTML page (HTTP ${resp.status}). Please refresh and try again.`,
      resp.status,
      true,
    );
  }

  // The server answers 429 (rate limit) and 503 (busy) with a wait time; surface it so callers retry.
  if (resp.status === 429 || resp.status === 503) {
    let wait: number | undefined;
    let message = 'The server is busy. Retrying shortly.';
    try {
      const body = JSON.parse(trimmed) as { error?: string; retryAfterSeconds?: number };
      if (typeof body.retryAfterSeconds === 'number') wait = body.retryAfterSeconds;
      if (body.error) message = body.error;
    } catch {
      /* keep defaults */
    }
    throw new ApiResponseError(message, resp.status, true, wait ?? (Number(resp.headers.get('retry-after')) || 5));
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new ApiResponseError(
      `Invalid response from server (HTTP ${resp.status}). Please try again.`,
      resp.status,
      resp.status >= 500,
    );
  }
}

/**
 * Splits a long script into ~320-word chapters along natural paragraph/sentence
 * boundaries so each `/api/storyboard` HTTP call completes well within proxy
 * timeouts and streams progressive scenes into the timeline.
 */
export function splitScriptIntoChapters(rawScript: string, maxWordsPerChapter = 320): string[] {
  const cleaned = rawScript.replace(/\r\n/g, '\n').trim();
  const totalWords = cleaned.split(/\s+/).filter(Boolean).length;
  if (totalWords <= maxWordsPerChapter + 60) {
    return [cleaned];
  }

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const units: string[] = [];
  for (const para of paragraphs) {
    const pWords = para.split(/\s+/).filter(Boolean).length;
    if (pWords <= maxWordsPerChapter) {
      units.push(para);
    } else {
      const sentences = para
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      let buf = '';
      let bufWords = 0;
      for (const s of sentences) {
        const sw = s.split(/\s+/).filter(Boolean).length;
        if (buf && bufWords + sw > maxWordsPerChapter) {
          units.push(buf);
          buf = s;
          bufWords = sw;
        } else {
          buf = buf ? `${buf} ${s}` : s;
          bufWords += sw;
        }
      }
      if (buf) units.push(buf);
    }
  }

  const chapters: string[] = [];
  let current: string[] = [];
  let currentWords = 0;
  for (const unit of units) {
    const w = unit.split(/\s+/).filter(Boolean).length;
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

  return chapters.length > 0 ? chapters : [cleaned];
}
