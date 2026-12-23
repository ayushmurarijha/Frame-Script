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
}
