/**
 * Upgrade #1 (v32): OffscreenCanvas + Web Worker Frame Encoder
 * Offloads canvas-to-JPEG Blob encoding off the main UI thread using ImageBitmap +
 * OffscreenCanvas inside a dedicated Web Worker, keeping the React UI responsive
 * during 1080p / 4K exports. Automatically falls back to main-thread canvas.toBlob
 * when OffscreenCanvas or Worker is unavailable.
 */

export interface OffscreenWorkerCapabilities {
  supported: boolean;
  reason: string;
}

export function getOffscreenWorkerCapabilities(): OffscreenWorkerCapabilities {
  const hasWorker = typeof Worker !== 'undefined';
  const hasOffscreen = typeof OffscreenCanvas !== 'undefined';
  const hasBitmap = typeof createImageBitmap === 'function';
  if (hasWorker && hasOffscreen && hasBitmap) {
    return { supported: true, reason: 'OffscreenCanvas + Web Worker available' };
  }
  return {
    supported: false,
    reason: !hasOffscreen
      ? 'OffscreenCanvas not available in this environment'
      : !hasWorker
        ? 'Web Worker not available in this environment'
        : 'createImageBitmap not available',
  };
}

export interface EncodedFrameResult {
  frameIndex: number;
  bytes: Uint8Array;
  usedWorker: boolean;
}

const WORKER_SCRIPT = `
self.onmessage = async (ev) => {
  const { id, frameIndex, bitmap, width, height, quality } = ev.data;
  try {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to acquire OffscreenCanvas 2D context');
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (typeof bitmap.close === 'function') bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    const buf = await blob.arrayBuffer();
    self.postMessage({ id, frameIndex, ok: true, buffer: buf }, [buf]);
  } catch (err) {
    self.postMessage({ id, frameIndex, ok: false, error: String(err && err.message || err) });
  }
};
`;

export class OffscreenFrameEncoderPool {
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (res: EncodedFrameResult) => void; reject: (err: Error) => void }
  >();

  private readonly enableWorker: boolean;

  constructor(enableWorker = true) {
    this.enableWorker = enableWorker;
    if (this.enableWorker && getOffscreenWorkerCapabilities().supported) {
      try {
        const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
        this.workerUrl = URL.createObjectURL(blob);
        this.worker = new Worker(this.workerUrl);
        this.worker.onmessage = (ev: MessageEvent) => {
          const { id, frameIndex, ok, buffer, error } = ev.data as {
            id: number;
            frameIndex: number;
            ok: boolean;
            buffer?: ArrayBuffer;
            error?: string;
          };
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          if (ok && buffer) {
            entry.resolve({ frameIndex, bytes: new Uint8Array(buffer), usedWorker: true });
          } else {
            entry.reject(new Error(error || 'Offscreen worker encoding failed'));
          }
        };
        this.worker.onerror = (ev) => {
          const err = new Error(ev.message || 'Offscreen worker error');
          this.pending.forEach((p) => p.reject(err));
          this.pending.clear();
        };
      } catch {
        this.dispose();
      }
    }
  }

  public isWorkerActive(): boolean {
    return this.worker !== null;
  }

  public async encodeCanvasFrame(
    canvas: HTMLCanvasElement,
    frameIndex: number,
    quality = 0.88,
  ): Promise<EncodedFrameResult> {
    if (this.worker && typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(canvas);
      const id = ++this.reqId;
      return new Promise<EncodedFrameResult>((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.worker!.postMessage(
          { id, frameIndex, bitmap, width: canvas.width, height: canvas.height, quality },
          [bitmap],
        );
      });
    }

    // Main-thread fallback
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality),
    );
    if (!blob) {
      throw new Error('Main-thread canvas.toBlob returned null');
    }
    const buf = await blob.arrayBuffer();
    return { frameIndex, bytes: new Uint8Array(buf), usedWorker: false };
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    this.pending.clear();
  }
}
