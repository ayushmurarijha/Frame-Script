import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const LOGS_DIR = path.join(ROOT_DIR, '.cache', 'logs');

export type QuotaProvider = 'gemini' | 'pexels' | 'unsplash' | 'pixabay' | 'wikimedia';

export interface DailyQuotaSnapshot {
  date: string;
  counts: Record<QuotaProvider, number>;
  limits: Record<QuotaProvider, number>;
}

const DEFAULT_DAILY_LIMITS: Record<QuotaProvider, number> = {
  gemini: 1500,
  pexels: 200,
  unsplash: 50,
  pixabay: 500,
  wikimedia: 2000,
};

let quotaDate = new Date().toISOString().slice(0, 10);
const quotaCounts: Record<QuotaProvider, number> = {
  gemini: 0,
  pexels: 0,
  unsplash: 0,
  pixabay: 0,
  wikimedia: 0,
};

function resetIfNewDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== quotaDate) {
    quotaDate = today;
    (Object.keys(quotaCounts) as QuotaProvider[]).forEach((k) => {
      quotaCounts[k] = 0;
    });
  }
}

export function recordApiCall(provider: QuotaProvider, count = 1): void {
  resetIfNewDay();
  quotaCounts[provider] = (quotaCounts[provider] || 0) + count;
}

export function getDailyQuotaSnapshot(): DailyQuotaSnapshot {
  resetIfNewDay();
  return {
    date: quotaDate,
    counts: { ...quotaCounts },
    limits: { ...DEFAULT_DAILY_LIMITS },
  };
}

/**
 * 5. Structured JSON Error Logging:
 * Appends timestamped JSONL error records to .cache/logs/errors-YYYY-MM-DD.jsonl.
 */
export function logStructuredError(
  stage: string,
  err: unknown,
  meta: Record<string, unknown> = {},
  logsDir = LOGS_DIR,
): string {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const entry = {
    timestamp: now.toISOString(),
    level: 'error',
    stage,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack?.split('\n').slice(0, 4).join(' | ') : undefined,
    ...meta,
  };
  const filePath = path.join(logsDir, `errors-${dateStr}.jsonl`);
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf-8');
  } catch {
    // ignore disk log errors
  }
  return filePath;
}

/**
 * 6. Environment Health Check:
 * Summarizes configured API keys and runtime readiness.
 */
export function getEnvHealthSummary(env: NodeJS.ProcessEnv = process.env) {
  return {
    geminiKeyConfigured: Boolean((env.GEMINI_API_KEY || '').trim()),
    pexelsKeyConfigured: Boolean((env.PEXELS_API_KEY || '').trim()),
    unsplashKeyConfigured: Boolean((env.UNSPLASH_ACCESS_KEY || '').trim()),
    pixabayKeyConfigured: Boolean((env.PIXABAY_API_KEY || '').trim()),
    nodeVersion: process.version,
    platform: process.platform,
  };
}
