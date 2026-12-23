import type { Express } from 'express';
import fs from 'fs';
import path from 'path';
import { fetchAllowlistedImage, HttpError } from '../security.ts';
import { EXTERNAL_IMAGE_HOSTS, fetchExternalVideoBroll } from '../photoSources.ts';
import { logStructuredError, recordApiCall } from '../opsTelemetry.ts';

export function registerMediaRoutes(
  app: Express,
  deps: {
    rootDir: string;
    wikiUserAgent: string;
    wikimediaHosts: readonly string[];
    fetchWikimediaPhotos: (q: string, limit: number, mode: 'portrait' | 'broll') => Promise<unknown[]>;
  },
): void {
  app.get('/api/local-music', (_req, res) => {
    try {
      const musicDir = path.join(deps.rootDir, 'public', 'assets', 'music');
      if (!fs.existsSync(musicDir)) return res.json({ tracks: [] });
      const files = fs
        .readdirSync(musicDir)
        .filter((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f))
        .map((name) => ({ name, url: `/assets/music/${encodeURIComponent(name)}` }));
      res.json({ tracks: files });
    } catch {
      res.json({ tracks: [] });
    }
  });

  app.get('/api/video-broll', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      if (!q) return res.status(400).json({ error: 'Search query "q" is required.' });
      recordApiCall('pexels', 1);
      const clips = await fetchExternalVideoBroll(q, process.env);
      res.json({ query: q, clips });
    } catch (err) {
      logStructuredError('media.video-broll', err);
      res.status(500).json({ error: 'Failed to search video B-roll.' });
    }
  });

  app.get('/api/celebrity-photos', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const mode = req.query.mode === 'broll' ? 'broll' : 'portrait';
      if (!q) {
        return res.status(400).json({ error: 'Search query "q" is required.' });
      }
      recordApiCall('wikimedia', 1);
      const photos = await deps.fetchWikimediaPhotos(q, 8, mode);
      res.json({ query: q, mode, photos });
    } catch (err) {
      logStructuredError('media.celebrity-photos', err);
      res.status(500).json({ error: 'Failed to search photos.' });
    }
  });

  app.get('/api/media/image-proxy', async (req, res) => {
    try {
      const targetUrl = String(req.query.url ?? '');
      const image = await fetchAllowlistedImage(targetUrl, {
        allowedHosts: [...deps.wikimediaHosts, ...EXTERNAL_IMAGE_HOSTS],
        headers: {
          'User-Agent': deps.wikiUserAgent,
          Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.8',
        },
      });
      res.setHeader('Content-Type', image.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(image.body);
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      logStructuredError('media.image-proxy', err);
      res.status(502).json({ error: 'Failed to proxy image.' });
    }
  });
}
