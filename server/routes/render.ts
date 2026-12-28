import express, { type Express } from 'express';
import {
  appendSceneFramesAuto,
  cleanupRenderJob,
  encodeSceneSegment,
  finalizeRenderJob,
  getJobResumeStatus,
  getRenderedMp4Path,
  initRenderJob,
  isValidJobId,
  saveJobMasterAudio,
} from '../ffmpegPipeline.ts';
import { clampInt } from '../security.ts';
import { logStructuredError } from '../opsTelemetry.ts';

export function registerRenderRoutes(app: Express): void {
  app.post('/api/render/init', (req, res) => {
    try {
      const { width = 1920, height = 1080, fps = 24, quality } = req.body as {
        width?: number;
        height?: number;
        fps?: number;
        quality?: string;
      };
      const meta = initRenderJob({
        width: clampInt(width, 360, 3840, 1920),
        height: clampInt(height, 360, 3840, 1080),
        fps: clampInt(fps, 12, 60, 24),
        quality,
      });
      res.json({
        jobId: meta.jobId,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        quality: meta.quality,
      });
    } catch (err) {
      logStructuredError('render.init', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to initialize FFmpeg render job.',
      });
    }
  });

  app.post('/api/render/scene-frames', async (req, res) => {
    try {
      const { jobId, sceneIndex, startFrameIndex = 0, frames } = req.body as {
        jobId?: string;
        sceneIndex?: number;
        startFrameIndex?: number;
        frames?: string[];
      };
      if (!jobId || typeof sceneIndex !== 'number' || !Array.isArray(frames)) {
        return res.status(400).json({ error: 'Missing jobId, sceneIndex, or frames.' });
      }
      const out = await appendSceneFramesAuto({
        jobId,
        sceneIndex,
        startFrameIndex,
        framesDataUrls: frames,
      });
      res.json(out);
    } catch (err) {
      logStructuredError('render.scene-frames', err);
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to store scene frames.',
      });
    }
  });

  app.post('/api/render/encode-scene', async (req, res) => {
    try {
      const { jobId, sceneIndex, sceneHash } = req.body as { jobId?: string; sceneIndex?: number; sceneHash?: string };
      if (!jobId || typeof sceneIndex !== 'number') {
        return res.status(400).json({ error: 'Missing jobId or sceneIndex.' });
      }
      const result = await encodeSceneSegment({
        jobId,
        sceneIndex,
        sceneHash: typeof sceneHash === 'string' ? sceneHash.slice(0, 64) : undefined,
      });
      res.json(result);
    } catch (err) {
      logStructuredError('render.encode-scene', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'FFmpeg failed while encoding scene segment.',
      });
    }
  });

  // Resume support: which scenes of an interrupted job can be reused for this project state.
  app.post('/api/render/resume-status', (req, res) => {
    const { jobId, sceneHashes } = req.body as { jobId?: string; sceneHashes?: unknown };
    if (!jobId || !Array.isArray(sceneHashes) || !sceneHashes.every((h) => typeof h === 'string')) {
      return res.status(400).json({ error: 'Missing jobId or sceneHashes.' });
    }
    res.json(getJobResumeStatus(jobId, sceneHashes as string[]));
  });

  app.post(
    '/api/render/audio/:jobId',
    express.raw({ type: 'application/octet-stream', limit: '100mb' }),
    (req, res) => {
      try {
        const jobId = String(req.params.jobId || '');
        if (!isValidJobId(jobId)) {
          return res.status(400).json({ error: 'Invalid render job ID.' });
        }
        const append = req.query.append === '1' || req.query.append === 'true';
        const rawOffset = req.query.offset;
        const offsetByte =
          typeof rawOffset === 'string' && /^\d+$/.test(rawOffset)
            ? Number(rawOffset)
            : undefined;
        const wavBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || []);
        const out = saveJobMasterAudio(jobId, wavBuffer, append, offsetByte);
        res.json(out);
      } catch (err) {
        logStructuredError('render.audio', err);
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to store master audio track.',
        });
      }
    },
  );

  app.post('/api/render/finalize', async (req, res) => {
    try {
      const { jobId, sceneCount, voiceEqPreset } = req.body as {
        jobId?: string;
        sceneCount?: number;
        voiceEqPreset?: 'none' | 'podcast-warmth' | 'crisp-documentary' | 'broadcast-punch';
      };
      if (!jobId || typeof sceneCount !== 'number') {
        return res.status(400).json({ error: 'Missing jobId or sceneCount.' });
      }
      const result = await finalizeRenderJob({ jobId, sceneCount, voiceEqPreset });
      res.json(result);
    } catch (err) {
      logStructuredError('render.finalize', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'FFmpeg failed while finalizing MP4.',
      });
    }
  });

  app.get('/api/render/file/:jobId', (req, res) => {
    const jobId = String(req.params.jobId || '');
    const filePath = getRenderedMp4Path(jobId);
    if (!filePath) {
      return res.status(404).json({ error: 'Rendered MP4 file not found or expired.' });
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(filePath);
  });

  app.delete('/api/render/:jobId', (req, res) => {
    cleanupRenderJob(String(req.params.jobId || ''));
    res.json({ ok: true });
  });

  // 51. Binary Blob Frame Upload (ArrayBuffer) — avoids base64 JSON bloat
  app.post(
    '/api/render/binary-frames',
    express.raw({ type: 'application/octet-stream', limit: '64mb' }),
    async (req, res) => {
      try {
        const jobId = String(req.headers['x-render-job-id'] || '');
        const sceneIndex = clampInt(Number(req.headers['x-scene-index']), 0, 5000, 0);
        const startFrame = clampInt(Number(req.headers['x-start-frame']), 0, 500000, 0);
        if (!isValidJobId(jobId)) {
          res.status(400).json({ error: 'Invalid jobId header' });
          return;
        }
        const raw = req.body as Buffer;
        if (!Buffer.isBuffer(raw) || raw.byteLength < 4) {
          res.status(400).json({ error: 'Empty binary frame payload' });
          return;
        }
        const count = raw.readUInt32LE(0);
        const framesBase64: string[] = [];
        let offset = 4;
        for (let i = 0; i < count && offset + 4 <= raw.byteLength; i++) {
          const len = raw.readUInt32LE(offset);
          offset += 4;
          if (offset + len > raw.byteLength) break;
          framesBase64.push(raw.subarray(offset, offset + len).toString('base64'));
          offset += len;
        }
        const out = await appendSceneFramesAuto({ jobId, sceneIndex, startFrameIndex: startFrame, framesDataUrls: framesBase64 });
        res.json({ ok: true, written: out.written, mode: out.mode === 'pipe' ? 'binary-pipe' : 'binary' });
      } catch (err: unknown) {
        logStructuredError('render-binary-frames', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Binary frame upload failed' });
      }
    },
  );

}
