/**
 * Upgrade #11 (v42): WebGL / GPU Shader Color Grading & Film Effects Pipeline
 * Provides a GPU-accelerated GLSL fragment shader for real-time color grading
 * (exposure, contrast, saturation, temperature, tint, vignette, film grain),
 * plus Canvas 2D fallback filters and matching FFmpeg export filter chains.
 */

export type ColorGradePresetId =
  | 'none'
  | 'cinematic-teal-orange'
  | 'documentary-crisp'
  | 'vintage-35mm'
  | 'noir-high-contrast'
  | 'warm-finance'
  | 'cyber-neon';

export interface ColorGradeParams {
  exposure: number; // -1.0..+1.0 (default 0)
  contrast: number; // 0.5..2.0 (default 1)
  saturation: number; // 0.0..2.0 (default 1)
  temperature: number; // -1.0 (cool) .. +1.0 (warm)
  tint: number; // -1.0 (green) .. +1.0 (magenta)
  vignette: number; // 0.0..1.0
  grain: number; // 0.0..0.35
}

export const DEFAULT_COLOR_GRADE: ColorGradeParams = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  vignette: 0,
  grain: 0,
};

export const COLOR_GRADE_PRESETS: Record<ColorGradePresetId, ColorGradeParams> = {
  none: { ...DEFAULT_COLOR_GRADE },
  'cinematic-teal-orange': {
    exposure: 0.05,
    contrast: 1.18,
    saturation: 1.12,
    temperature: 0.18,
    tint: -0.05,
    vignette: 0.32,
    grain: 0.06,
  },
  'documentary-crisp': {
    exposure: 0.04,
    contrast: 1.12,
    saturation: 0.94,
    temperature: -0.06,
    tint: 0.0,
    vignette: 0.18,
    grain: 0.03,
  },
  'vintage-35mm': {
    exposure: 0.02,
    contrast: 1.08,
    saturation: 0.85,
    temperature: 0.25,
    tint: 0.08,
    vignette: 0.42,
    grain: 0.14,
  },
  'noir-high-contrast': {
    exposure: -0.05,
    contrast: 1.45,
    saturation: 0.0,
    temperature: 0.0,
    tint: 0.0,
    vignette: 0.5,
    grain: 0.12,
  },
  'warm-finance': {
    exposure: 0.06,
    contrast: 1.1,
    saturation: 1.05,
    temperature: 0.14,
    tint: 0.02,
    vignette: 0.22,
    grain: 0.04,
  },
  'cyber-neon': {
    exposure: 0.0,
    contrast: 1.28,
    saturation: 1.38,
    temperature: -0.22,
    tint: 0.2,
    vignette: 0.36,
    grain: 0.05,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function clampColorGradeParams(input: Partial<ColorGradeParams>): ColorGradeParams {
  return {
    exposure: Number(clamp(input.exposure ?? 0, -1, 1).toFixed(3)),
    contrast: Number(clamp(input.contrast ?? 1, 0.5, 2).toFixed(3)),
    saturation: Number(clamp(input.saturation ?? 1, 0, 2).toFixed(3)),
    temperature: Number(clamp(input.temperature ?? 0, -1, 1).toFixed(3)),
    tint: Number(clamp(input.tint ?? 0, -1, 1).toFixed(3)),
    vignette: Number(clamp(input.vignette ?? 0, 0, 1).toFixed(3)),
    grain: Number(clamp(input.grain ?? 0, 0, 0.35).toFixed(3)),
  };
}

export function getColorGradePreset(preset: ColorGradePresetId): ColorGradeParams {
  return { ...(COLOR_GRADE_PRESETS[preset] || DEFAULT_COLOR_GRADE) };
}

export const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
attribute vec2 a_texCoord;
varying vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`.trim();

export function buildFragmentShaderSource(): string {
  return `
precision mediump float;
uniform sampler2D u_image;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_tint;
uniform float u_vignette;
uniform float u_grain;
uniform float u_time;
varying vec2 v_texCoord;

float rand(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec4 tex = texture2D(u_image, v_texCoord);
  vec3 col = tex.rgb;

  // Exposure
  col *= pow(2.0, u_exposure);

  // Temperature & Tint
  col.r += u_temperature * 0.12;
  col.b -= u_temperature * 0.12;
  col.g -= u_tint * 0.08;

  // Contrast
  col = (col - 0.5) * u_contrast + 0.5;

  // Saturation
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, u_saturation);

  // Vignette
  if (u_vignette > 0.001) {
    float dist = distance(v_texCoord, vec2(0.5, 0.5));
    float vig = smoothstep(0.85, 0.25, dist * (1.0 + u_vignette * 0.65));
    col *= mix(1.0, vig, u_vignette);
  }

  // Procedural 35mm Film Grain
  if (u_grain > 0.001) {
    float n = (rand(v_texCoord * 512.0 + vec2(u_time, u_time * 0.7)) - 0.5) * u_grain;
    col += vec3(n);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
}
`.trim();
}

/**
 * Generates a Canvas 2D `ctx.filter` fallback string when WebGL is unavailable.
 */
export function buildCanvas2dFallbackFilter(params: Partial<ColorGradeParams>): string {
  const p = clampColorGradeParams(params);
  const brightness = Number(Math.pow(2, p.exposure).toFixed(3));
  const sepia = p.temperature > 0.05 ? Number((p.temperature * 0.35).toFixed(3)) : 0;
  const parts = [
    `brightness(${brightness})`,
    `contrast(${p.contrast})`,
    `saturate(${p.saturation})`,
  ];
  if (sepia > 0) {
    parts.push(`sepia(${sepia})`);
  }
  return parts.join(' ');
}

/**
 * Builds an FFmpeg video filter chain matching the WebGL color grade parameters.
 */
export function buildFfmpegColorGradeFilter(params: Partial<ColorGradeParams>): string {
  const p = clampColorGradeParams(params);
  const filters: string[] = [];

  if (p.exposure !== 0 || p.contrast !== 1 || p.saturation !== 1) {
    const brightness = Number(clamp(p.exposure * 0.35, -0.5, 0.5).toFixed(3));
    filters.push(`eq=brightness=${brightness}:contrast=${p.contrast}:saturation=${p.saturation}`);
  }
  if (Math.abs(p.temperature) > 0.01 || Math.abs(p.tint) > 0.01) {
    const rs = Number(clamp(p.temperature * 0.25, -0.5, 0.5).toFixed(3));
    const bs = Number(clamp(-p.temperature * 0.25, -0.5, 0.5).toFixed(3));
    const gs = Number(clamp(-p.tint * 0.2, -0.5, 0.5).toFixed(3));
    filters.push(`colorbalance=rm=${rs}:gm=${gs}:bm=${bs}`);
  }
  if (p.vignette > 0.01) {
    const angle = Number((Math.PI / 5 + p.vignette * 0.55).toFixed(3));
    filters.push(`vignette=angle=${angle}`);
  }
  if (p.grain > 0.01) {
    const strength = Math.max(1, Math.min(35, Math.round(p.grain * 100)));
    filters.push(`noise=alls=${strength}:allf=t+u`);
  }

  return filters.length > 0 ? filters.join(',') : 'null';
}

export class WebGLColorGrader {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;

  constructor(canvas?: HTMLCanvasElement | OffscreenCanvas | null) {
    if (!canvas) return;
    try {
      const ctx = canvas.getContext('webgl') as WebGLRenderingContext | null;
      if (!ctx) return;
      this.gl = ctx;
      this.program = this.compileProgram(ctx);
    } catch {
      this.gl = null;
      this.program = null;
    }
  }

  private compileProgram(gl: WebGLRenderingContext): WebGLProgram | null {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) return null;

    gl.shaderSource(vs, VERTEX_SHADER_SOURCE);
    gl.compileShader(vs);
    gl.shaderSource(fs, buildFragmentShaderSource());
    gl.compileShader(fs);

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    return prog;
  }

  public isAvailable(): boolean {
    return this.gl !== null && this.program !== null;
  }

  public dispose(): void {
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
    this.program = null;
    this.gl = null;
  }
}
