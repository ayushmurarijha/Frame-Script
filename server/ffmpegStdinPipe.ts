/**
 * Upgrade #3 (v34): Direct FFmpeg Stdin Pipe (Zero-Disk Raw/MJPEG Frame Streaming)
 * Streams encoded JPEG or raw RGBA frame buffers directly into `ffmpeg` stdin via
 * `image2pipe` or `rawvideo`, eliminating thousands of temporary JPEG files on disk.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

export type StdinPipeFormat = 'mjpeg' | 'rgba';

export interface StdinPipeConfig {
  ffmpegBin: string;
  width: number;
  height: number;
  fps: number;
  outputPath: string;
  inputFormat?: StdinPipeFormat;
  videoCodec?: 'h264_videotoolbox' | 'libx264';
  crf?: number;
  bitrateKbps?: number;
  audioInputPath?: string;
  /**
   * Full output-side argument list (filters, encoder, pixel format, ...). When set it replaces the
   * built-in codec section and the caller keeps full control over scaling and colour flags, so a
   * piped scene is encoded exactly like a scene read from JPEG files on disk.
   */
  customOutputArgs?: string[];
}

export function buildStdinPipeFfmpegArgs(config: StdinPipeConfig): string[] {
  const inputFormat: StdinPipeFormat = config.inputFormat || 'mjpeg';
  const fps = Math.max(12, Math.min(60, Math.round(config.fps || 30)));
  const width = Math.max(320, Math.min(3840, Math.round(config.width || 1920)));
  const height = Math.max(320, Math.min(3840, Math.round(config.height || 1080)));
  const codec = config.videoCodec || 'libx264';

  const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];

  if (config.customOutputArgs) {
    // `-framerate` is the demuxer option for image sequences; it matches the on-disk encode path.
    args.push('-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0');
    args.push(...config.customOutputArgs, config.outputPath);
    return args;
  }

  if (inputFormat === 'rgba') {
    args.push(
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${width}x${height}`,
      '-r', String(fps),
      '-i', 'pipe:0',
    );
  } else {
    args.push(
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(fps),
      '-i', 'pipe:0',
    );
  }

  if (config.audioInputPath) {
    args.push('-i', config.audioInputPath, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-shortest');
  }

  args.push('-c:v', codec, '-pix_fmt', 'yuv420p');
  if (codec === 'h264_videotoolbox') {
    const kbps = Math.max(1500, Math.min(35000, Math.round(config.bitrateKbps || 8000)));
    args.push('-b:v', `${kbps}k`, '-allow_sw', '1');
  } else {
    const crf = Math.max(14, Math.min(30, Math.round(config.crf ?? 20)));
    args.push('-preset', 'veryfast', '-crf', String(crf));
  }

  args.push('-movflags', '+faststart', config.outputPath);
  return args;
}

export interface StdinPipeStats {
  framesWritten: number;
  bytesWritten: number;
  elapsedMs: number;
  closed: boolean;
}

export class FfmpegStdinPipeSession {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private framesWritten = 0;
  private bytesWritten = 0;
  private startedAt = 0;
  private closed = false;
  private stderrChunks: string[] = [];
  private exitPromise: Promise<void> | null = null;
  private readonly config: StdinPipeConfig;

  constructor(config: StdinPipeConfig) {
    this.config = config;
  }

  public start(): void {
    if (this.proc) return;
    this.startedAt = Date.now();
    this.closed = false;
    const args = buildStdinPipeFfmpegArgs(this.config);
    this.proc = spawn(this.config.ffmpegBin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stderr.on('data', (chunk: Buffer) => {
      this.stderrChunks.push(chunk.toString('utf8'));
    });
    this.exitPromise = new Promise<void>((resolve, reject) => {
      this.proc!.on('error', (err) => reject(err));
      this.proc!.on('close', (code) => {
        this.closed = true;
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg stdin pipe exited with code ${code}: ${this.stderrChunks.join('').trim()}`));
      });
    });
    // An aborted or cancelled session is never awaited. Without this no-op handler Node would
    // treat its rejection as unhandled and could take the whole server down.
    this.exitPromise.catch(() => undefined);
  }

  public async writeFrame(frameBuffer: Uint8Array | Buffer): Promise<void> {
    if (!this.proc || this.closed) {
      throw new Error('FFmpeg stdin pipe session is not active.');
    }
    const buf = Buffer.isBuffer(frameBuffer) ? frameBuffer : Buffer.from(frameBuffer);
    const ok = this.proc.stdin.write(buf);
    this.framesWritten += 1;
    this.bytesWritten += buf.byteLength;
    if (!ok) {
      await new Promise<void>((resolve) => this.proc!.stdin.once('drain', () => resolve()));
    }
  }

  public async finalize(): Promise<StdinPipeStats> {
    if (!this.proc || !this.exitPromise) {
      return this.getStats();
    }
    this.proc.stdin.end();
    await this.exitPromise;
    return this.getStats();
  }

  public abort(): void {
    if (this.proc && !this.closed) {
      try {
        this.proc.stdin.destroy();
        this.proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.closed = true;
    }
  }

  public getStats(): StdinPipeStats {
    return {
      framesWritten: this.framesWritten,
      bytesWritten: this.bytesWritten,
      elapsedMs: this.startedAt ? Date.now() - this.startedAt : 0,
      closed: this.closed,
    };
  }
}
