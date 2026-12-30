import { hexToRgb, hexToRgba } from "../styles/theme";
import type { AudioBands } from "../types/contracts";

// ==================== DROP DETECTION TUNING ====================
export const SHORT_TAU_SEC = 0.08;
export const BASE_TAU_SEC = 3.2;
export const WARMUP_SEC = 2.0;
export const BEAT_WINDOW_SEC = 0.22;
export const MIN_ENERGY = 0.48;
export const MIN_BASS = 0.46;
export const MIN_DELTA = 0.16;
export const MIN_RATIO = 1.42;
export const COOLDOWN_SEC = 7.0;
export const ATTACK_SEC = 0.04;
export const DECAY_TAU_SEC = 0.58;
export const STOP_EPSILON = 0.002;

export interface DropDetector {
  reset(): void;
  update(dtSec: number, bands: AudioBands, beatTriggered: boolean, isPlaying: boolean): number;
  getIntensity(): number;
  getCooldownSec(): number;
}

export interface DropBacklightRenderer {
  canvas: HTMLCanvasElement;
  render(
    width: number,
    height: number,
    colorHex: string,
    alpha: number,
    isOverlay: boolean
  ): boolean;
  drawFallback(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    colorHex: string,
    alpha: number,
    isOverlay: boolean
  ): void;
  destroy(): void;
}

export function createDropDetector(): DropDetector {
  let warmupSec = 0;
  let shortEnv = 0;
  let baseEnv = 0;
  let baselineSeeded = false;
  let beatWindowSec = 0;
  let cooldownSec = 0;
  let intensity = 0;
  let phase: "idle" | "attack" | "decay" = "idle";
  let attackElapsed = 0;
  let attackStart = 0;
  let peakTarget = 1;

  return {
    reset(): void {
      warmupSec = 0;
      shortEnv = 0;
      baseEnv = 0;
      baselineSeeded = false;
      beatWindowSec = 0;
      cooldownSec = 0;
      intensity = 0;
      phase = "idle";
      attackElapsed = 0;
      attackStart = 0;
      peakTarget = 1;
    },
    update(dtSec, bands, beatTriggered, isPlaying): number {
      const dt = Math.max(0, Math.min(0.1, dtSec));
      cooldownSec = Math.max(0, cooldownSec - dt);

      if (isPlaying) {
        warmupSec += dt;
        const energy = Math.min(1, Math.max(0, bands.rms * 0.42 + bands.bass * 0.58));

        if (!baselineSeeded && energy > 0.001) {
          baseEnv = energy;
          shortEnv = energy;
          baselineSeeded = true;
        } else {
          const shortK = 1 - Math.exp(-dt / SHORT_TAU_SEC);
          const baseK = 1 - Math.exp(-dt / BASE_TAU_SEC);
          shortEnv += (energy - shortEnv) * shortK;
          baseEnv += (energy - baseEnv) * baseK;
        }

        if (beatTriggered) {
          beatWindowSec = BEAT_WINDOW_SEC;
        } else {
          beatWindowSec = Math.max(0, beatWindowSec - dt);
        }

        const delta = shortEnv - baseEnv;
        const ratio = shortEnv / Math.max(0.06, baseEnv);

        if (
          warmupSec >= WARMUP_SEC &&
          cooldownSec <= 0 &&
          beatWindowSec > 0 &&
          shortEnv >= MIN_ENERGY &&
          bands.bass >= MIN_BASS &&
          delta >= MIN_DELTA &&
          ratio >= MIN_RATIO
        ) {
          cooldownSec = COOLDOWN_SEC;
          beatWindowSec = 0;
          phase = "attack";
          attackElapsed = 0;
          attackStart = intensity;
          peakTarget = Math.min(1.0, 0.85 + Math.min(0.15, (ratio - MIN_RATIO) * 0.25));
        }
      } else {
        beatWindowSec = 0;
      }

      if (phase === "attack") {
        attackElapsed += dt;
        const u = Math.min(1, attackElapsed / ATTACK_SEC);
        const eased = 1 - (1 - u) * (1 - u);
        intensity = attackStart + (peakTarget - attackStart) * eased;
        if (u >= 1) {
          intensity = peakTarget;
          phase = "decay";
        }
      } else if (phase === "decay") {
        intensity *= Math.exp(-dt / DECAY_TAU_SEC);
        if (intensity <= STOP_EPSILON) {
          intensity = 0;
          phase = "idle";
        }
      }

      return intensity;
    },
    getIntensity(): number {
      return intensity;
    },
    getCooldownSec(): number {
      return cooldownSec;
    },
  };
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform vec3 u_color;
uniform float u_alpha;
uniform float u_radius;

// Lightweight Interleaved Gradient Noise (IGN) for band-free 8-bit dithering
float ign(vec2 coord) {
  return fract(52.9829189 * fract(dot(coord, vec2(0.06711056, 0.00583715))));
}

void main() {
  // Elliptical centered wash framing horizontal lyrics cleanly
  vec2 d = (v_uv - vec2(0.5)) * vec2(1.0, 1.18);
  float normD = length(d) / max(0.1, u_radius);
  float win = smoothstep(1.0, 0.0, normD);
  float radial = exp(-normD * 2.15) * win * win;
  float finalA = clamp(radial * u_alpha, 0.0, 1.0);

  if (finalA <= 0.0004) {
    fragColor = vec4(0.0);
    return;
  }

  // Triangular-PDF IGN dithering on both straight RGB and alpha so slow fades never band
  float ditherA = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + vec2(47.0, 17.0)) - 1.0;
  vec3 ditherRgb = vec3(
    ign(gl_FragCoord.xy + vec2(11.3, 29.1)) + ign(gl_FragCoord.xy + vec2(71.7, 5.3)) - 1.0,
    ign(gl_FragCoord.xy + vec2(23.7, 61.9)) + ign(gl_FragCoord.xy + vec2(3.1, 41.7)) - 1.0,
    ign(gl_FragCoord.xy + vec2(53.9, 13.7)) + ign(gl_FragCoord.xy + vec2(37.3, 83.1)) - 1.0
  );

  float tailFactor = 1.0 - smoothstep(0.0, 0.25, finalA);
  float edgeFade = smoothstep(0.0, 0.015, finalA);
  float alphaAmp = mix(0.75, 1.90, tailFactor) * edgeFade / 255.0;
  float rgbAmp = mix(0.75, 1.35, tailFactor) / 255.0;

  float ditheredA = clamp(finalA + ditherA * alphaAmp, 0.0, 1.0);
  vec3 ditheredRgb = clamp(u_color + ditherRgb * rgbAmp, 0.0, 1.0);

  fragColor = vec4(ditheredRgb * ditheredA, ditheredA);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("[dropBacklight] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Lightweight WebGL2 dithered radial flashlight backlight renderer.
 * Gracefully falls back to a Canvas2D radial gradient when WebGL2 is unavailable.
 */
export function createDropBacklight(): DropBacklightRenderer {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;

  const drawFallback = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    colorHex: string,
    alpha: number,
    isOverlay: boolean
  ): void => {
    if (alpha <= 0.0005) return;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const radius = Math.max(width, height) * (isOverlay ? 0.55 : 0.72);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, radius));
    grad.addColorStop(0, hexToRgba(colorHex, alpha));
    grad.addColorStop(0.42, hexToRgba(colorHex, alpha * 0.36));
    grad.addColorStop(1, hexToRgba(colorHex, 0));
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  };

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    return {
      canvas,
      render: () => false,
      drawFallback,
      destroy: () => {},
    };
  }

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return {
      canvas,
      render: () => false,
      drawFallback,
      destroy: () => {},
    };
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return {
      canvas,
      render: () => false,
      drawFallback,
      destroy: () => {},
    };
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("[dropBacklight] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      canvas,
      render: () => false,
      drawFallback,
      destroy: () => {},
    };
  }

  const vao = gl.createVertexArray();
  gl.useProgram(program);

  const locResolution = gl.getUniformLocation(program, "u_resolution");
  const locColor = gl.getUniformLocation(program, "u_color");
  const locAlpha = gl.getUniformLocation(program, "u_alpha");
  const locRadius = gl.getUniformLocation(program, "u_radius");

  let curW = 0;
  let curH = 0;

  return {
    canvas,
    render(width, height, colorHex, alpha, isOverlay): boolean {
      if (alpha <= 0.0005) return false;

      const targetW = Math.max(64, Math.floor(width * 0.5));
      const targetH = Math.max(64, Math.floor(height * 0.5));
      if (targetW !== curW || targetH !== curH) {
        curW = targetW;
        curH = targetH;
        canvas.width = targetW;
        canvas.height = targetH;
        gl.viewport(0, 0, targetW, targetH);
      }

      const [r, g, b] = hexToRgb(colorHex);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.uniform2f(locResolution, targetW, targetH);
      gl.uniform3f(locColor, r / 255, g / 255, b / 255);
      gl.uniform1f(locAlpha, Math.max(0, Math.min(1, alpha)));
      gl.uniform1f(locRadius, isOverlay ? 0.62 : 0.82);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    drawFallback,
    destroy(): void {
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
