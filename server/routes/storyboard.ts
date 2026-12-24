import type { Express } from 'express';
import { checkFfmpegStatus } from '../ffmpegPipeline.ts';
import { getDailyQuotaSnapshot, getEnvHealthSummary } from '../opsTelemetry.ts';

export function registerDiagnosticsRoutes(app: Express): void {
  app.get('/api/diagnostics/quota', (_req, res) => {
    res.json(getDailyQuotaSnapshot());
  });

  app.get('/api/diagnostics/env', async (_req, res) => {
    const ffmpeg = await checkFfmpegStatus();
    const env = getEnvHealthSummary(process.env);
    res.json({
      ...env,
      ffmpegAvailable: ffmpeg.available,
      ffmpegVersion: ffmpeg.version,
    });
  });

  app.get('/api/diagnostics/bundle', (_req, res) => {
    res.json({
      exportedAt: new Date().toISOString(),
      env: getEnvHealthSummary(),
      quota: getDailyQuotaSnapshot(),
      platform: process.platform,
      arch: process.arch,
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    });
  });
}
