/**
 * Upgrade #6 (v37): Local Offline TTS Fallback Engine (Kokoro / Piper / macOS `say`)
 * Provides zero-quota, completely offline voiceover synthesis when cloud TTS
 * quotas are exhausted or the machine is offline. Automatically detects installed
 * local engines in priority order: Kokoro CLI -> Piper TTS -> macOS native `say`.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type OfflineTtsEngineId = 'kokoro' | 'piper' | 'macos-say';

export interface OfflineTtsEngineInfo {
  id: OfflineTtsEngineId;
  available: boolean;
  binaryPath: string | null;
  note: string;
}

export interface OfflineTtsRequest {
  text: string;
  voice?: string;
  rateWpm?: number; // 110..240 WPM (default 165)
  preferredEngine?: OfflineTtsEngineId;
  piperModelPath?: string;
}

export interface OfflineTtsCommandPlan {
  engine: OfflineTtsEngineId;
  binary: string;
  args: string[];
  stdinText?: string;
  outputPath: string;
  outputFormat: 'wav' | 'aiff';
}

const DEFAULT_CANDIDATE_PATHS: Record<OfflineTtsEngineId, string[]> = {
  kokoro: ['/opt/homebrew/bin/kokoro-tts', '/usr/local/bin/kokoro-tts'],
  piper: ['/opt/homebrew/bin/piper', '/usr/local/bin/piper'],
  'macos-say': ['/usr/bin/say'],
};

export function sanitizeOfflineTtsText(rawText: string): string {
  return (rawText || '')
    .replace(/\[(?:sfx|pause|beat|chapter)[^\]]*\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);
}

export function detectOfflineTtsEngines(
  existsFn: (p: string) => boolean = fs.existsSync,
  platform: NodeJS.Platform = process.platform,
): OfflineTtsEngineInfo[] {
  const results: OfflineTtsEngineInfo[] = [];

  for (const id of ['kokoro', 'piper', 'macos-say'] as OfflineTtsEngineId[]) {
    if (id === 'macos-say' && platform !== 'darwin') {
      results.push({ id, available: false, binaryPath: null, note: 'macOS only' });
      continue;
    }
    const found = DEFAULT_CANDIDATE_PATHS[id].find((p) => existsFn(p)) || null;
    results.push({
      id,
      available: Boolean(found),
      binaryPath: found,
      note: found ? `Detected at ${found}` : 'Not installed',
    });
  }

  return results;
}

export function buildOfflineTtsCommand(
  req: OfflineTtsRequest,
  outputPath: string,
  engines: OfflineTtsEngineInfo[],
): OfflineTtsCommandPlan | null {
  const cleanText = sanitizeOfflineTtsText(req.text);
  if (!cleanText) return null;

  const available = engines.filter((e) => e.available && e.binaryPath);
  if (available.length === 0) return null;

  const chosen =
    (req.preferredEngine ? available.find((e) => e.id === req.preferredEngine) : undefined) ||
    available[0];

  const rate = Math.max(110, Math.min(240, Math.round(req.rateWpm || 165)));

  if (chosen.id === 'kokoro') {
    const voice = (req.voice || 'af_heart').trim();
    const speed = Number((rate / 165).toFixed(2));
    return {
      engine: 'kokoro',
      binary: chosen.binaryPath!,
      args: ['--text', cleanText, '--voice', voice, '--speed', String(speed), '--output', outputPath],
      outputPath,
      outputFormat: 'wav',
    };
  }

  if (chosen.id === 'piper') {
    const model = (req.piperModelPath || process.env.PIPER_MODEL_PATH || 'en_US-lessac-medium.onnx').trim();
    const lengthScale = Number((165 / rate).toFixed(2));
    return {
      engine: 'piper',
      binary: chosen.binaryPath!,
      args: ['--model', model, '--length_scale', String(lengthScale), '--output_file', outputPath],
      stdinText: cleanText,
      outputPath,
      outputFormat: 'wav',
    };
  }

  // macOS native `say` (outputs WAV via --data-format=LEI16@24000)
  const macVoice = (req.voice || 'Samantha').trim();
  return {
    engine: 'macos-say',
    binary: chosen.binaryPath!,
    args: ['-v', macVoice, '-r', String(rate), '--data-format=LEI16@24000', '-o', outputPath, cleanText],
    outputPath,
    outputFormat: 'wav',
  };
}

export async function synthesizeOfflineTtsWavBase64(req: OfflineTtsRequest): Promise<{
  engine: OfflineTtsEngineId;
  audioBase64: string;
  mimeType: string;
}> {
  const engines = detectOfflineTtsEngines();
  const tmpFile = path.join(os.tmpdir(), `fs-offline-tts-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);
  const plan = buildOfflineTtsCommand(req, tmpFile, engines);
  if (!plan) {
    throw new Error('No local offline TTS engine (kokoro-tts, piper, or macOS say) is available.');
  }

  try {
    await execFileAsync(plan.binary, plan.args, { timeout: 45_000 });
    const wavBytes = fs.readFileSync(tmpFile);
    return {
      engine: plan.engine,
      audioBase64: wavBytes.toString('base64'),
      mimeType: 'audio/wav',
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup errors
    }
  }
}

/** Duration of a PCM WAV file from its header. Returns 0 when the header cannot be read. */
export function wavDurationSec(wav: Buffer): number {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return 0;
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ' && offset + 20 <= wav.length) {
      byteRate = wav.readUInt32LE(offset + 16);
    } else if (id === 'data') {
      const dataBytes = Math.min(size, wav.length - offset - 8);
      return byteRate > 0 ? Number((dataBytes / byteRate).toFixed(3)) : 0;
    }
    offset += 8 + size + (size % 2);
  }
  return 0;
}

/** True when at least one local engine (Kokoro, Piper, macOS say) is installed. */
export function offlineTtsAvailable(engines: OfflineTtsEngineInfo[] = detectOfflineTtsEngines()): boolean {
  return engines.some((e) => e.available);
}

/** Cloud errors where a local voice is a sensible fallback (quota, outage, missing key). */
export function isOfflineFallbackStatus(status: number): boolean {
  return status === 429 || status === 503 || status === 502 || status === 504 || status === 401 || status === 500;
}

export interface OfflineClip {
  engine: OfflineTtsEngineId;
  audioBase64: string;
  mimeType: string;
  durationSec: number;
}

/** Synthesizes one narration line locally and reports its real duration. */
export async function synthesizeOfflineClip(req: OfflineTtsRequest): Promise<OfflineClip> {
  const out = await synthesizeOfflineTtsWavBase64(req);
  const durationSec = wavDurationSec(Buffer.from(out.audioBase64, 'base64'));
  if (!(durationSec > 0)) {
    throw new Error(`Local TTS engine "${out.engine}" produced an unreadable WAV file.`);
  }
  return { engine: out.engine, audioBase64: out.audioBase64, mimeType: out.mimeType, durationSec };
}
