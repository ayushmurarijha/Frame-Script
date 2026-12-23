import type { Express } from 'express';
import fs from 'fs';
import { logStructuredError } from '../opsTelemetry.ts';

export function registerPronunciationRoutes(
  app: Express,
  deps: {
    pronunciationFile: string;
    loadPronunciationDict: () => Record<string, string>;
    onUpdated: (next: Record<string, string>, mtimeMs: number) => void;
  },
): void {
  app.get('/api/pronunciation', (_req, res) => {
    res.json({ entries: deps.loadPronunciationDict() });
  });

  app.post('/api/pronunciation', (req, res) => {
    try {
      const { entries } = req.body as { entries?: Record<string, string> };
      if (!entries || typeof entries !== 'object') {
        return res.status(400).json({ error: 'Invalid pronunciation dictionary.' });
      }
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(entries)) {
        const key = String(k).trim();
        const val = String(v).trim();
        if (key && val) cleaned[key] = val;
      }
      fs.writeFileSync(deps.pronunciationFile, JSON.stringify(cleaned, null, 2), 'utf-8');
      deps.onUpdated(cleaned, fs.statSync(deps.pronunciationFile).mtimeMs);
      res.json({ ok: true, entries: cleaned });
    } catch (err) {
      logStructuredError('tts.pronunciation', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed saving pronunciation.json.' });
    }
  });
}
